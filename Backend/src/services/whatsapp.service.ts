import { rm } from 'node:fs/promises';
import path from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  normalizeMessageContent,
  useMultiFileAuthState,
  type Contact as BaileysContact,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { HttpError } from '../lib/http.js';

type ManagedSession = {
  socket: WASocket;
  starting: boolean;
};

const logger = pino({ level: config.NODE_ENV === 'production' ? 'info' : 'silent' });

export class WhatsAppService {
  private sessions = new Map<string, ManagedSession>();
  private contactCache = new Map<string, Map<string, BaileysContact>>();
  private intentionallyStoppedSockets = new WeakSet<WASocket>();

  async start(sessionId: string, tenantId: string) {
    const existing = this.sessions.get(sessionId);
    if (existing?.starting || existing?.socket) return;

    const authDir = path.resolve(config.WA_AUTH_DIR, sessionId);
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const { version } = await fetchLatestBaileysVersion();
    const socket = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      browser: Browsers.appropriate('RelayWA'),
      logger,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    this.sessions.set(sessionId, { socket, starting: true });
    socket.ev.on('creds.update', saveCreds);
    socket.ev.on('messaging-history.set', ({ contacts, messages }) => {
      void this.importContacts(sessionId, tenantId, contacts);
      void this.captureIncomingMessages(sessionId, tenantId, messages);
    });
    socket.ev.on('contacts.upsert', (contacts) => {
      void this.importContacts(sessionId, tenantId, contacts);
    });
    socket.ev.on('contacts.update', (contacts) => {
      const cached = this.contactCache.get(sessionId) ?? new Map<string, BaileysContact>();
      const merged = contacts.map((contact) => {
        const id = contact.id;
        const next = { ...(id ? cached.get(id) : undefined), ...contact } as BaileysContact;
        if (id) cached.set(id, next);
        return next;
      });
      this.contactCache.set(sessionId, cached);
      void this.importContacts(sessionId, tenantId, merged);
    });
    socket.ev.on('messages.upsert', ({ messages }) => {
      void this.captureIncomingMessages(sessionId, tenantId, messages);
    });
    socket.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        await query(
          `update whatsapp_sessions
           set qr_code = $1, qr_expires_at = now() + interval '60 seconds', status = 'qr_required', updated_at = now()
           where id = $2 and tenant_id = $3`,
          [qr, sessionId, tenantId],
        );
      }
      if (connection === 'open') {
        const phoneNumber = socket.user?.id?.split(':')[0]?.split('@')[0] ?? null;
        await query(
          `update whatsapp_sessions
           set status = 'connected', phone_number = coalesce($1, phone_number), qr_code = null, qr_expires_at = null,
               last_connected_at = now(), updated_at = now()
           where id = $2 and tenant_id = $3`,
          [phoneNumber, sessionId, tenantId],
        );
        this.sessions.set(sessionId, { socket, starting: false });
      }
      if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        const intentionallyStopped = this.intentionallyStoppedSockets.has(socket);
        await query(
          `update whatsapp_sessions
           set status = $1, last_disconnected_at = now(), updated_at = now()
           where id = $2 and tenant_id = $3`,
          [loggedOut || intentionallyStopped ? 'disconnected' : 'connecting', sessionId, tenantId],
        );
        if (this.sessions.get(sessionId)?.socket === socket) this.sessions.delete(sessionId);
        if (!loggedOut && !intentionallyStopped) {
          setTimeout(() => void this.start(sessionId, tenantId), 2_000);
        }
      }
    });
  }

  async stop(sessionId: string) {
    const managed = this.sessions.get(sessionId);
    if (!managed) return;
    this.intentionallyStoppedSockets.add(managed.socket);
    managed.socket.end(undefined);
    if (this.sessions.get(sessionId)?.socket === managed.socket) this.sessions.delete(sessionId);
  }

  async removeLocalData(sessionId: string) {
    const authRoot = path.resolve(config.WA_AUTH_DIR);
    const authDir = path.resolve(authRoot, sessionId);
    if (path.dirname(authDir) !== authRoot) throw new Error('invalid_session_auth_path');
    this.contactCache.delete(sessionId);
    await rm(authDir, { recursive: true, force: true });
  }

  isStarted(sessionId: string) {
    return this.sessions.has(sessionId);
  }

  async restoreActiveSessions() {
    const result = await query<{ id: string; tenant_id: string }>(
      `select id, tenant_id
       from whatsapp_sessions
       where status in ('connected', 'connecting', 'qr_required')`,
    );

    await Promise.all(result.rows.map((session) => this.start(session.id, session.tenant_id)));
    return result.rowCount;
  }

  async syncContacts(sessionId: string, tenantId: string) {
    if (!(await this.isContactSyncEnabled(tenantId))) {
      throw new HttpError(403, 'contact_sync_disabled');
    }
    const session = await query<{ id: string; status: string; api_access: boolean }>(
      `select id, status, api_access
       from whatsapp_sessions
       where id = $1 and tenant_id = $2`,
      [sessionId, tenantId],
    );
    const row = session.rows[0];
    if (!row) throw new HttpError(404, 'session_not_found');
    if (!row.api_access) throw new HttpError(403, 'session_api_access_disabled');
    if (row.status !== 'connected') throw new HttpError(409, 'session_not_connected');
    if (!this.isStarted(sessionId)) {
      await this.start(sessionId, tenantId);
      throw new HttpError(409, 'session_reconnecting');
    }

    const contacts = [...(this.contactCache.get(sessionId)?.values() ?? [])];
    const imported = await this.importContacts(sessionId, tenantId, contacts);
    return { imported, cached: contacts.length };
  }

  private async importContacts(sessionId: string, tenantId: string, contacts: BaileysContact[]) {
    const cached = this.contactCache.get(sessionId) ?? new Map<string, BaileysContact>();
    for (const contact of contacts) {
      if (contact.id) cached.set(contact.id, contact);
    }
    this.contactCache.set(sessionId, cached);

    if (!(await this.isContactSyncEnabled(tenantId))) return 0;

    let imported = 0;

    for (const contact of contacts) {
      const phoneNumber = this.contactPhone(contact);
      if (!phoneNumber) continue;
      const name = contact.name || contact.notify || contact.verifiedName || contact.username || phoneNumber;

      await query(
        `insert into contacts(tenant_id, session_id, name, phone_number, tags, custom_fields, status)
         values($1, $2, $3, $4, $5, $6, 'active')
         on conflict (tenant_id, phone_number)
         do update set
           session_id = coalesce(contacts.session_id, excluded.session_id),
           name = case
             when contacts.name = contacts.phone_number then excluded.name
             else contacts.name
           end,
           updated_at = now()
         returning id`,
        [tenantId, sessionId, name, phoneNumber, ['whatsapp'], { source: 'baileys' }],
      );
      imported += 1;
    }
    return imported;
  }

  private async isContactSyncEnabled(tenantId: string) {
    const result = await query<{ sync_contacts_enabled: boolean }>(
      `select sync_contacts_enabled from tenants where id = $1`,
      [tenantId],
    );
    return result.rows[0]?.sync_contacts_enabled === true;
  }

  private async captureIncomingMessages(sessionId: string, tenantId: string, messages: WAMessage[]) {
    for (const message of messages) {
      try {
        await this.captureIncomingMessage(sessionId, tenantId, message);
      } catch (error) {
        logger.error({ error, sessionId, providerMessageId: message.key.id }, 'Could not capture incoming WhatsApp message');
      }
    }
  }

  private async captureIncomingMessage(sessionId: string, tenantId: string, message: WAMessage) {
    const remoteJid = message.key.remoteJid;
    const providerMessageId = message.key.id;
    if (!remoteJid || !providerMessageId || message.key.fromMe || message.broadcast || !message.message) return;
    if (this.isIgnoredMessageJid(remoteJid)) return;

    const parsed = this.incomingMessageContent(message);
    if (!parsed) return;

    const senderJid = this.senderJid(message);
    const phoneNumber = this.phoneFromJid(senderJid);
    const senderName = message.pushName?.trim() || this.cachedContactName(sessionId, senderJid);
    const contactId = phoneNumber
      ? await this.findOrCreateIncomingContact(sessionId, tenantId, phoneNumber, senderName ?? undefined)
      : null;
    const sentAt = this.messageDate(message);
    const inserted = await query(
      `insert into messages(
         tenant_id, session_id, contact_id, direction, recipient_phone, recipient_jid,
         type, content, provider_message_id, sender_name, status, sent_at, created_at
       )
       values($1, $2, $3, 'incoming', $4, $5, $6, $7, $8, $9, 'received', $10, $10)
       on conflict (session_id, provider_message_id) where provider_message_id is not null
       do update set
         contact_id = coalesce(messages.contact_id, excluded.contact_id),
         sender_name = coalesce(messages.sender_name, excluded.sender_name)
       returning id`,
      [tenantId, sessionId, contactId, phoneNumber, senderJid, parsed.type, parsed.content, providerMessageId, senderName, sentAt.toISOString()],
    );

    if (inserted.rowCount && contactId) {
      await query(
        `update contacts set last_contacted_at = $1, updated_at = now()
         where id = $2 and tenant_id = $3`,
        [sentAt.toISOString(), contactId, tenantId],
      );
    }
  }

  private async findOrCreateIncomingContact(sessionId: string, tenantId: string, phoneNumber: string, pushName?: string) {
    const existing = await query<{ id: string }>(
      `select id from contacts where tenant_id = $1 and phone_number = $2`,
      [tenantId, phoneNumber],
    );
    if (existing.rows[0]) return existing.rows[0].id;
    if (!(await this.isContactSyncEnabled(tenantId))) return null;

    const created = await query<{ id: string }>(
      `insert into contacts(tenant_id, session_id, name, phone_number, tags, custom_fields, status)
       values($1, $2, $3, $4, $5, $6, 'active')
       on conflict (tenant_id, phone_number)
       do update set session_id = coalesce(contacts.session_id, excluded.session_id), updated_at = now()
       returning id`,
      [tenantId, sessionId, pushName?.trim() || phoneNumber, phoneNumber, ['whatsapp'], { source: 'incoming_message' }],
    );
    return created.rows[0]?.id ?? null;
  }

  private incomingMessageContent(message: WAMessage): { type: string; content: string } | null {
    const content = normalizeMessageContent(message.message);
    if (!content) return null;
    if (content.conversation?.trim()) return { type: 'text', content: content.conversation.trim() };
    if (content.extendedTextMessage?.text?.trim()) return { type: 'text', content: content.extendedTextMessage.text.trim() };
    if (content.imageMessage) return { type: 'image', content: content.imageMessage.caption?.trim() || 'Image received' };
    if (content.videoMessage) return { type: 'video', content: content.videoMessage.caption?.trim() || 'Video received' };
    if (content.documentMessage) return { type: 'document', content: content.documentMessage.fileName?.trim() || content.documentMessage.caption?.trim() || 'Document received' };
    if (content.audioMessage) return { type: 'audio', content: 'Audio message received' };
    if (content.stickerMessage) return { type: 'sticker', content: 'Sticker received' };
    if (content.contactMessage) return { type: 'contact', content: content.contactMessage.displayName?.trim() || 'Contact received' };
    if (content.contactsArrayMessage) return { type: 'contact', content: content.contactsArrayMessage.displayName?.trim() || 'Contacts received' };
    if (content.locationMessage) {
      const latitude = content.locationMessage.degreesLatitude;
      const longitude = content.locationMessage.degreesLongitude;
      const coordinates = latitude == null || longitude == null ? '' : `: ${latitude}, ${longitude}`;
      return { type: 'location', content: `${content.locationMessage.name?.trim() || 'Location received'}${coordinates}` };
    }
    if (content.buttonsResponseMessage) return { type: 'text', content: content.buttonsResponseMessage.selectedDisplayText?.trim() || content.buttonsResponseMessage.selectedButtonId?.trim() || 'Button response received' };
    if (content.listResponseMessage) return { type: 'text', content: content.listResponseMessage.title?.trim() || content.listResponseMessage.singleSelectReply?.selectedRowId?.trim() || 'List response received' };
    if (content.templateButtonReplyMessage) return { type: 'text', content: content.templateButtonReplyMessage.selectedDisplayText?.trim() || content.templateButtonReplyMessage.selectedId?.trim() || 'Template response received' };
    if (content.reactionMessage?.text) return { type: 'reaction', content: `Reaction: ${content.reactionMessage.text}` };
    return { type: 'unknown', content: 'Unsupported WhatsApp message received' };
  }

  private senderJid(message: WAMessage) {
    const key = message.key;
    if (key.remoteJid?.endsWith('@lid') && key.remoteJidAlt?.endsWith('@s.whatsapp.net')) return key.remoteJidAlt;
    return key.remoteJid ?? '';
  }

  private cachedContactName(sessionId: string, jid: string) {
    const contact = this.contactCache.get(sessionId)?.get(jid);
    return contact?.name?.trim() || contact?.notify?.trim() || contact?.verifiedName?.trim() || contact?.username?.trim() || null;
  }

  private phoneFromJid(jid: string) {
    if (!jid.endsWith('@s.whatsapp.net')) return null;
    const digits = jid.slice(0, jid.indexOf('@')).replace(/\D/g, '');
    return digits.length >= 8 ? `+${digits}` : null;
  }

  private isIgnoredMessageJid(jid: string) {
    return jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter') || jid === 'status@broadcast';
  }

  private messageDate(message: WAMessage) {
    const seconds = typeof message.messageTimestamp === 'number'
      ? message.messageTimestamp
      : Number(message.messageTimestamp?.toString() ?? 0);
    return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1_000) : new Date();
  }

  private contactPhone(contact: BaileysContact) {
    const raw = contact.phoneNumber || contact.id;
    if (!raw || raw.includes('@g.us') || raw.includes('status@broadcast') || raw.includes('@broadcast')) return null;
    const digits = raw.replace(/@s\.whatsapp\.net|@lid/gi, '').replace(/\D/g, '');
    if (digits.length < 8) return null;
    return `+${digits}`;
  }

  async sendText(sessionId: string, toPhone: string, text: string) {
    return this.sendTextToJid(sessionId, this.toJid(toPhone), text);
  }

  async sendTextToJid(sessionId: string, jid: string, text: string) {
    const managed = this.sessions.get(sessionId);
    if (!managed) throw new HttpError(409, 'session_not_started');
    if (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@lid')) throw new HttpError(400, 'invalid_recipient_jid');
    const result = await managed.socket.sendMessage(jid, { text });
    return { jid, providerMessageId: result?.key?.id ?? null };
  }

  async sendMedia(sessionId: string, toPhone: string, file: { buffer: Buffer; mimetype: string; originalname: string }, caption?: string) {
    const managed = this.sessions.get(sessionId);
    if (!managed) throw new HttpError(409, 'session_not_started');
    const jid = this.toJid(toPhone);
    const message =
      file.mimetype.startsWith('image/')
        ? { image: file.buffer, mimetype: file.mimetype, caption }
        : file.mimetype.startsWith('video/')
          ? { video: file.buffer, mimetype: file.mimetype, caption }
          : { document: file.buffer, mimetype: file.mimetype, fileName: file.originalname, caption };
    const result = await managed.socket.sendMessage(jid, message);
    return { jid, providerMessageId: result?.key?.id ?? null };
  }

  toJid(phone: string) {
    const digits = phone.replace(/\D/g, '');
    if (!digits) throw new HttpError(400, 'invalid_phone_number');
    return `${digits}@s.whatsapp.net`;
  }
}

export const whatsappService = new WhatsAppService();

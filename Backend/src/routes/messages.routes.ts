import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireAuth, requireScope } from '../middleware/auth.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { walletService, type WalletReservation } from '../services/wallet.service.js';

const router = Router();
router.use(requireAuth);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const variableValuesSchema = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}, z.record(z.string(), z.string().trim().max(500)).default({}));

const sendSchema = z.object({
  sessionId: z.uuid(),
  to: z.string().min(8),
  text: z.string().trim().max(4096).optional().default(''),
  templateId: z.uuid().optional(),
  scheduledAt: z.string().datetime().optional(),
  recurrence: z.enum(['once', 'daily', 'weekly', 'monthly']).default('once'),
  variableValues: variableValuesSchema,
});
const conversationParamsSchema = z.object({ sessionId: z.uuid() });
const conversationQuerySchema = z.object({ participant: z.string().min(3).max(255) });
const replySchema = z.object({
  sessionId: z.uuid(),
  participant: z.string().min(3).max(255),
  text: z.string().trim().min(1).max(4096),
});

function renderTemplate(body: string, values: Record<string, unknown>) {
  const missing = new Set<string>();
  const rendered = body.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_match, key: string) => {
    const value = values[key];
    if (value === undefined || value === null || String(value).trim() === '') {
      missing.add(key);
      return '';
    }
    return String(value);
  });
  if (missing.size) throw new HttpError(400, `missing_template_variables:${[...missing].join(',')}`);
  return rendered;
}

const mediaTypeFromMime = (mimeType: string) => {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'document';
};

router.get('/conversations', requireScope('messages.read'), asyncHandler(async (req, res) => {
  const allowedSessionIds = req.user?.authType === 'api_key' ? (req.user.allowedSessionIds ?? []) : null;
  const result = await query(
    `with ranked_messages as (
       select m.*,
              coalesce(m.recipient_phone, m.recipient_jid) as participant,
              row_number() over (
                partition by m.session_id, coalesce(m.recipient_phone, m.recipient_jid)
                order by coalesce(m.sent_at, m.created_at) desc, m.created_at desc
              ) as message_rank,
              count(*) filter (where m.direction = 'incoming' and m.status = 'received') over (
                partition by m.session_id, coalesce(m.recipient_phone, m.recipient_jid)
              ) as unread_count
       from messages m
       where m.tenant_id = $1
         and coalesce(m.recipient_phone, m.recipient_jid) is not null
         and ($2::uuid[] is null or m.session_id = any($2::uuid[]))
     )
     select r.session_id, s.name as session_name, r.participant, r.recipient_phone,
            r.recipient_jid, c.id as contact_id,
            coalesce(
              nullif(c.name, ''),
              (select nullif(m2.sender_name, '')
               from messages m2
               where m2.tenant_id = r.tenant_id and m2.session_id = r.session_id
                 and coalesce(m2.recipient_phone, m2.recipient_jid) = r.participant
                 and nullif(m2.sender_name, '') is not null
               order by coalesce(m2.sent_at, m2.created_at) desc
               limit 1),
              r.recipient_phone,
              r.recipient_jid
            ) as contact_name,
            c.email as contact_email, coalesce(c.tags, '{}') as contact_tags,
            coalesce(c.custom_fields, '{}') as custom_fields,
            coalesce((
              select string_agg(g.name, ', ' order by g.name)
              from contact_group_members gm
              join contact_groups g on g.id = gm.group_id
              where gm.contact_id = c.id
            ), '') as group_name,
            r.content as last_message, r.type as last_message_type, r.direction as last_direction,
            r.status as last_status, coalesce(r.sent_at, r.created_at) as last_message_at,
            r.unread_count
     from ranked_messages r
     join whatsapp_sessions s on s.id = r.session_id
     left join contacts c on c.tenant_id = r.tenant_id
       and (c.id = r.contact_id or (r.recipient_phone is not null and c.phone_number = r.recipient_phone))
     where r.message_rank = 1
     order by coalesce(r.sent_at, r.created_at) desc`,
    [req.user?.tenantId, allowedSessionIds],
  );
  return res.json({ conversations: result.rows });
}));

router.get('/conversations/:sessionId/messages', requireScope('messages.read', (req) => String(req.params.sessionId ?? '')), asyncHandler(async (req, res) => {
  const { sessionId } = conversationParamsSchema.parse(req.params);
  const { participant } = conversationQuerySchema.parse(req.query);
  const result = await query(
    `select m.id, m.session_id, s.name as session_name, c.name as contact_name,
            m.recipient_phone, m.recipient_jid, m.direction, m.type, m.content,
            m.status, m.error, m.scheduled_at, m.sent_at, m.created_at
     from messages m
     join whatsapp_sessions s on s.id = m.session_id
     left join contacts c on c.id = m.contact_id
     where m.tenant_id = $1 and m.session_id = $2
       and coalesce(m.recipient_phone, m.recipient_jid) = $3
     order by coalesce(m.sent_at, m.created_at) asc, m.created_at asc
     limit 250`,
    [req.user?.tenantId, sessionId, participant],
  );
  return res.json({ messages: result.rows });
}));

router.patch('/conversations/:sessionId/read', requireScope('messages.read', (req) => String(req.params.sessionId ?? '')), asyncHandler(async (req, res) => {
  const { sessionId } = conversationParamsSchema.parse(req.params);
  const { participant } = conversationQuerySchema.parse(req.query);
  const result = await query(
    `update messages
     set status = 'read'
     where tenant_id = $1 and session_id = $2
       and coalesce(recipient_phone, recipient_jid) = $3
       and direction = 'incoming' and status = 'received'`,
    [req.user?.tenantId, sessionId, participant],
  );
  return res.json({ updated: result.rowCount });
}));

router.delete('/conversations/:sessionId', requireScope('messages.send', (req) => String(req.params.sessionId ?? '')), asyncHandler(async (req, res) => {
  const { sessionId } = conversationParamsSchema.parse(req.params);
  const { participant } = conversationQuerySchema.parse(req.query);
  const result = await query(
    `delete from messages
     where tenant_id = $1 and session_id = $2
       and coalesce(recipient_phone, recipient_jid) = $3`,
    [req.user?.tenantId, sessionId, participant],
  );
  if (!result.rowCount) throw new HttpError(404, 'conversation_not_found');
  return res.json({ deleted: result.rowCount });
}));

router.post('/reply', requireScope('messages.send', (req) => req.body.sessionId), asyncHandler(async (req, res) => {
  const body = replySchema.parse(req.body);
  const conversationResult = await query<{
    contact_id: string | null;
    recipient_phone: string | null;
    recipient_jid: string | null;
  }>(
    `select contact_id, recipient_phone, recipient_jid
     from messages
     where tenant_id = $1 and session_id = $2
       and coalesce(recipient_phone, recipient_jid) = $3
     order by created_at desc
     limit 1`,
    [req.user?.tenantId, body.sessionId, body.participant],
  );
  const conversation = conversationResult.rows[0];
  if (!conversation) throw new HttpError(404, 'conversation_not_found');

  const sessionResult = await query<{ id: string; status: string; api_access: boolean }>(
    `select id, status, api_access from whatsapp_sessions where id = $1 and tenant_id = $2`,
    [body.sessionId, req.user?.tenantId],
  );
  const session = sessionResult.rows[0];
  if (!session) throw new HttpError(404, 'session_not_found');
  if (!session.api_access) throw new HttpError(403, 'session_api_access_disabled');
  if (session.status !== 'connected') throw new HttpError(409, 'session_not_connected');
  if (!whatsappService.isStarted(session.id)) {
    await whatsappService.start(session.id, req.user?.tenantId ?? '');
    throw new HttpError(409, 'session_reconnecting');
  }

  const targetJid = conversation.recipient_jid
    && (conversation.recipient_jid.endsWith('@s.whatsapp.net') || conversation.recipient_jid.endsWith('@lid'))
    ? conversation.recipient_jid
    : conversation.recipient_phone
      ? whatsappService.toJid(conversation.recipient_phone)
      : null;
  if (!targetJid) throw new HttpError(409, 'conversation_recipient_unavailable');

  const created = await query<{ id: string }>(
    `insert into messages(
       tenant_id, session_id, contact_id, direction, recipient_phone, recipient_jid, type, content, status, created_by
     ) values($1, $2, $3, 'outgoing', $4, $5, 'text', $6, 'queued', $7)
     returning id`,
    [req.user?.tenantId, body.sessionId, conversation.contact_id, conversation.recipient_phone, targetJid, body.text, req.user?.id],
  );
  const messageId = created.rows[0]?.id;
  if (!messageId) throw new HttpError(500, 'message_not_created');

  let reservation: WalletReservation | null = null;
  let sent: { jid: string; providerMessageId: string | null };
  try {
    reservation = await walletService.reserveMessageCharge(req.user?.tenantId ?? '', req.user?.id ?? null, messageId);
    sent = await whatsappService.sendTextToJid(body.sessionId, targetJid, body.text);
  } catch (error) {
    if (reservation) await walletService.refundMessageCharge(reservation);
    await query(
      `update messages set status = 'failed', error = $1 where id = $2`,
      [error instanceof Error ? error.message : 'send_failed', messageId],
    );
    throw error;
  }
  await query(
    `update messages
     set provider_message_id = $1, status = 'sent', sent_at = now()
     where id = $2`,
    [sent.providerMessageId, messageId],
  );
  return res.status(202).json({ messageId, status: 'sent' });
}));

router.get('/', requireScope('messages.read'), asyncHandler(async (req, res) => {
  const allowedSessionIds = req.user?.authType === 'api_key' ? (req.user.allowedSessionIds ?? []) : null;
  const result = await query(
    `select m.id, m.session_id, s.name as session_name, c.name as contact_name, m.recipient_phone,
            m.recipient_jid, m.direction, m.type, m.content, m.status, m.error,
            m.scheduled_at, m.recurrence, m.recurrence_started_at, m.sent_at, m.created_at
     from messages m
     join whatsapp_sessions s on s.id = m.session_id
     left join contacts c on c.id = m.contact_id
     where m.tenant_id = $1
       and ($2::uuid[] is null or m.session_id = any($2::uuid[]))
     order by m.created_at desc
     limit 100`,
    [req.user?.tenantId, allowedSessionIds],
  );
  return res.json({ messages: result.rows });
}));

router.get('/scheduled', requireScope('messages.read'), asyncHandler(async (req, res) => {
  const allowedSessionIds = req.user?.authType === 'api_key' ? (req.user.allowedSessionIds ?? []) : null;
  const result = await query(
    `select m.id, m.session_id, s.name as session_name, c.name as contact_name, m.recipient_phone,
            m.recipient_jid, m.direction, m.type, m.content, m.status, m.error,
            m.scheduled_at, m.recurrence, m.recurrence_started_at, m.sent_at, m.created_at
     from messages m
     join whatsapp_sessions s on s.id = m.session_id
     left join contacts c on c.id = m.contact_id
     where m.tenant_id = $1 and m.scheduled_at is not null
       and ($2::uuid[] is null or m.session_id = any($2::uuid[]))
     order by m.scheduled_at desc
     limit 100`,
    [req.user?.tenantId, allowedSessionIds],
  );
  return res.json({ messages: result.rows });
}));

router.post('/scheduled/:id/cancel', requireScope('messages.send'), asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const result = await query(
    `update messages set status = 'cancelled', error = null
     where id = $1 and tenant_id = $2 and status = 'scheduled'
     returning id`,
    [id, req.user?.tenantId],
  );
  if (!result.rowCount) throw new HttpError(404, 'scheduled_message_not_found');
  return res.json({ status: 'cancelled' });
}));

router.post('/send', upload.single('attachment'), requireScope('messages.send', (req) => String(req.body.sessionId ?? '')), asyncHandler(async (req, res) => {
  const body = sendSchema.parse(req.body);
  const attachment = req.file;
  const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
  let text = body.text;
  let contactId: string | null = null;

  if (scheduledAt && scheduledAt.getTime() <= Date.now()) throw new HttpError(400, 'scheduled_at_must_be_future');
  if (!scheduledAt && body.recurrence !== 'once') throw new HttpError(400, 'recurrence_requires_schedule');
  if (scheduledAt && attachment) throw new HttpError(400, 'scheduled_attachments_not_supported');

  if (body.templateId) {
    const templateResult = await query<{ body: string; status: string }>(
      `select body, status from message_templates where id = $1 and tenant_id = $2`,
      [body.templateId, req.user?.tenantId],
    );
    const template = templateResult.rows[0];
    if (!template) throw new HttpError(404, 'template_not_found');
    if (template.status !== 'active') throw new HttpError(409, 'template_not_active');

    const contactResult = await query<{
      id: string;
      name: string;
      phone_number: string;
      email: string | null;
      custom_fields: Record<string, unknown> | null;
    }>(
      `select id, name, phone_number, email, custom_fields
       from contacts where tenant_id = $1 and phone_number = $2`,
      [req.user?.tenantId, body.to],
    );
    const contact = contactResult.rows[0];
    if (!contact) throw new HttpError(404, 'contact_not_found');
    contactId = contact.id;
    const definitions = await query<{ key: string; field_type: string; default_value: string | null }>(
      `select key, field_type, default_value from contact_field_definitions where tenant_id = $1`,
      [req.user?.tenantId],
    );
    const values: Record<string, unknown> = {
      ...Object.fromEntries(definitions.rows.filter((field) => field.default_value).map((field) => [field.key, field.default_value])),
      ...(contact.custom_fields ?? {}),
      name: contact.name,
      phone: contact.phone_number,
      email: contact.email ?? '',
    };
    for (const [key, value] of Object.entries(body.variableValues)) {
      if (values[key] === undefined || values[key] === null || String(values[key]).trim() === '') values[key] = value;
    }
    for (const field of definitions.rows) {
      if (field.field_type !== 'boolean') continue;
      if (values[field.key] === true || values[field.key] === 'true') values[field.key] = 'Yes';
      if (values[field.key] === false || values[field.key] === 'false') values[field.key] = 'No';
    }
    text = renderTemplate(template.body, values);
  }

  if (!text && !attachment) throw new HttpError(400, 'message_content_required');
  const sessionResult = await query<{ id: string; status: string; api_access: boolean }>(
    `select id, status, api_access from whatsapp_sessions where id = $1 and tenant_id = $2`,
    [body.sessionId, req.user?.tenantId],
  );
  const session = sessionResult.rows[0];
  if (!session) throw new HttpError(404, 'session_not_found');
  if (!session.api_access) throw new HttpError(403, 'session_api_access_disabled');
  if (scheduledAt) {
    const created = await query<{ id: string }>(
      `insert into messages(tenant_id, session_id, contact_id, direction, recipient_phone, type, content, status, scheduled_at, recurrence, recurrence_started_at, created_by)
       values($1, $2, $3, 'outgoing', $4, $5, $6, 'scheduled', $7, $8, $7, $9)
       returning id`,
      [req.user?.tenantId, body.sessionId, contactId, body.to, 'text', text, scheduledAt.toISOString(), body.recurrence, req.user?.id],
    );
    const messageId = created.rows[0]?.id;
    if (!messageId) throw new HttpError(500, 'message_not_created');
    if (body.templateId) await query(`update message_templates set usage_count = usage_count + 1 where id = $1`, [body.templateId]);
    return res.status(202).json({ messageId, status: 'scheduled', recipientJid: null, providerMessageId: null });
  }

  if (session.status !== 'connected') throw new HttpError(409, 'session_not_connected');
  if (!whatsappService.isStarted(session.id)) {
    await whatsappService.start(session.id, req.user?.tenantId ?? '');
    throw new HttpError(409, 'session_reconnecting');
  }

  const created = await query<{ id: string }>(
    `insert into messages(tenant_id, session_id, contact_id, direction, recipient_phone, type, content, status, created_by)
     values($1, $2, $3, 'outgoing', $4, $5, $6, 'queued', $7)
     returning id`,
    [req.user?.tenantId, body.sessionId, contactId, body.to, attachment ? mediaTypeFromMime(attachment.mimetype) : 'text', text || attachment?.originalname || 'Attachment', req.user?.id],
  );
  const messageId = created.rows[0]?.id;
  if (!messageId) throw new HttpError(500, 'message_not_created');

  let reservation: WalletReservation | null = null;
  let sent: { jid: string; providerMessageId: string | null };
  try {
    reservation = await walletService.reserveMessageCharge(req.user?.tenantId ?? '', req.user?.id ?? null, messageId);
    sent = attachment
      ? await whatsappService.sendMedia(body.sessionId, body.to, attachment, text || undefined)
      : await whatsappService.sendText(body.sessionId, body.to, text);
  } catch (error) {
    if (reservation) await walletService.refundMessageCharge(reservation);
    await query(`update messages set status = 'failed', error = $1 where id = $2`, [error instanceof Error ? error.message : 'send_failed', messageId]);
    throw error;
  }
  await query(
    `update messages
     set recipient_jid = $1, provider_message_id = $2, status = 'sent', sent_at = now()
     where id = $3`,
    [sent.jid, sent.providerMessageId, messageId],
  );
  if (body.templateId) await query(`update message_templates set usage_count = usage_count + 1 where id = $1`, [body.templateId]);
  return res.status(202).json({ messageId, status: 'sent', recipientJid: sent.jid, providerMessageId: sent.providerMessageId });
}));

export default router;

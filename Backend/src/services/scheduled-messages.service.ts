import { pool, query } from '../db/pool.js';
import { nextRecurringOccurrence, type MessageRecurrence } from '../lib/recurrence.js';
import { whatsappService } from './whatsapp.service.js';
import { walletService, type WalletReservation } from './wallet.service.js';

type DueMessage = {
  id: string;
  tenant_id: string;
  session_id: string;
  contact_id: string | null;
  recipient_phone: string;
  type: string;
  content: string;
  scheduled_at: string;
  recurrence: MessageRecurrence;
  recurrence_started_at: string | null;
  created_by: string | null;
  session_status: string;
  api_access: boolean;
};

export class ScheduledMessagesService {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.processDueMessages();
    }, 30_000);
    void this.processDueMessages();
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  async processDueMessages() {
    if (this.running) return;
    this.running = true;
    try {
      const due = await query<DueMessage>(
        `select m.id, m.tenant_id, m.session_id, m.contact_id, m.recipient_phone, m.type, m.content,
                m.scheduled_at, m.recurrence, m.recurrence_started_at, m.created_by,
                s.status as session_status, s.api_access
         from messages m
         join whatsapp_sessions s on s.id = m.session_id
         where m.status = 'scheduled' and m.scheduled_at <= now()
         order by m.scheduled_at asc
         limit 20`,
      );

      for (const message of due.rows) {
        await this.processOne(message);
      }
    } finally {
      this.running = false;
    }
  }

  private async processOne(message: DueMessage) {
    const claimed = await query<{ id: string }>(
      `update messages
       set status = 'processing'
       where id = $1 and status = 'scheduled'
       returning id`,
      [message.id],
    );
    if (!claimed.rowCount) return;

    try {
      if (!message.api_access) throw new Error('session_api_access_disabled');
      if (message.session_status !== 'connected') throw new Error('session_not_connected');
      if (!whatsappService.isStarted(message.session_id)) {
        await whatsappService.start(message.session_id, message.tenant_id);
        await query(
          `update messages
           set status = 'scheduled', error = 'session_reconnecting'
           where id = $1`,
          [message.id],
        );
        return;
      }
    } catch (error) {
      await this.recordFailure(message, error instanceof Error ? error.message : 'scheduled_send_failed');
      return;
    }

    let reservation: WalletReservation | null = null;
    let sent: { jid: string; providerMessageId: string | null };
    try {
      reservation = await walletService.reserveMessageCharge(message.tenant_id, message.created_by, message.id);
      sent = await whatsappService.sendText(message.session_id, message.recipient_phone, message.content);
    } catch (error) {
      if (reservation) await walletService.refundMessageCharge(reservation);
      await this.recordFailure(message, error instanceof Error ? error.message : 'scheduled_send_failed');
      return;
    }

    if (message.recurrence === 'once') {
      await query(
        `update messages
         set recipient_jid = $1, provider_message_id = $2, status = 'sent', sent_at = now(), error = null
         where id = $3`,
        [sent.jid, sent.providerMessageId, message.id],
      );
    } else {
      await this.recordRecurringAttempt(message, 'sent', null, sent.jid, sent.providerMessageId);
    }
  }

  private async recordFailure(message: DueMessage, reason: string) {
    if (message.recurrence === 'once') {
      await query(
        `update messages set status = 'failed', error = $1 where id = $2`,
        [reason, message.id],
      );
    } else {
      await this.recordRecurringAttempt(message, 'failed', reason);
    }
  }

  private async recordRecurringAttempt(
    message: DueMessage,
    status: 'sent' | 'failed',
    error: string | null,
    recipientJid: string | null = null,
    providerMessageId: string | null = null,
  ) {
    const current = new Date(message.scheduled_at);
    const anchor = new Date(message.recurrence_started_at ?? message.scheduled_at);
    const nextAt = nextRecurringOccurrence(current, message.recurrence, anchor);
    if (!nextAt) throw new Error('recurrence_next_run_unavailable');

    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `insert into messages(
           tenant_id, session_id, contact_id, direction, recipient_phone, recipient_jid,
           type, content, provider_message_id, status, error, sent_at, recurrence, created_by
         ) values($1, $2, $3, 'outgoing', $4, $5, $6, $7, $8, $9, $10, $11, 'once', $12)`,
        [
          message.tenant_id,
          message.session_id,
          message.contact_id,
          message.recipient_phone,
          recipientJid,
          message.type,
          message.content,
          providerMessageId,
          status,
          error,
          status === 'sent' ? new Date().toISOString() : null,
          message.created_by,
        ],
      );
      await client.query(
        `update messages
         set status = 'scheduled', scheduled_at = $1, error = $2
         where id = $3 and status = 'processing'`,
        [nextAt.toISOString(), error, message.id],
      );
      await client.query('commit');
    } catch (transactionError) {
      await client.query('rollback');
      throw transactionError;
    } finally {
      client.release();
    }
  }
}

export const scheduledMessagesService = new ScheduledMessagesService();

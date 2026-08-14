import { Router } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { pool, query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireAuth, requireScope } from '../middleware/auth.js';
import { whatsappService } from '../services/whatsapp.service.js';

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().min(2),
  apiAccess: z.boolean().default(true),
});

router.get('/', requireScope('sessions.read'), asyncHandler(async (req, res) => {
  const allowedSessionIds = req.user?.authType === 'api_key' ? (req.user.allowedSessionIds ?? []) : null;
  const result = await query(
    `select id, name, phone_number, status, api_access, qr_expires_at, last_connected_at, created_at, updated_at
     from whatsapp_sessions
     where tenant_id = $1
       and ($2::uuid[] is null or id = any($2::uuid[]))
     order by created_at desc`,
    [req.user?.tenantId, allowedSessionIds],
  );
  return res.json({ sessions: result.rows });
}));

router.post('/', requireScope('sessions.manage'), asyncHandler(async (req, res) => {
  const body = createSchema.parse(req.body);
  const result = await query<{ id: string; name: string; status: string; api_access: boolean }>(
    `insert into whatsapp_sessions(tenant_id, name, api_access, created_by, status)
     values($1, $2, $3, $4, 'qr_required')
     returning id, name, status, api_access`,
    [req.user?.tenantId, body.name, body.apiAccess, req.user?.id],
  );
  const session = result.rows[0];
  if (!session || !req.user) throw new HttpError(500, 'session_not_created');
  await whatsappService.start(session.id, req.user.tenantId);
  return res.status(201).json({ session });
}));

router.get('/:sessionId', requireScope('sessions.read', (req) => String(req.params.sessionId)), asyncHandler(async (req, res) => {
  const result = await query(
    `select id, name, phone_number, status, api_access, qr_expires_at, last_connected_at, created_at, updated_at
     from whatsapp_sessions
     where id = $1 and tenant_id = $2`,
    [req.params.sessionId, req.user?.tenantId],
  );
  const session = result.rows[0];
  if (!session) throw new HttpError(404, 'session_not_found');
  return res.json({ session });
}));

router.get('/:sessionId/qr', requireScope('sessions.manage', (req) => String(req.params.sessionId)), asyncHandler(async (req, res) => {
  const result = await query<{ qr_code: string | null; qr_expires_at: string | null; status: string }>(
    `select qr_code, qr_expires_at, status
     from whatsapp_sessions
     where id = $1 and tenant_id = $2`,
    [req.params.sessionId, req.user?.tenantId],
  );
  const record = result.rows[0];
  if (!record) throw new HttpError(404, 'session_not_found');
  const qrImage = record.qr_code ? await QRCode.toDataURL(record.qr_code) : null;
  return res.json({ status: record.status, qr: record.qr_code, qrImage, expiresAt: record.qr_expires_at });
}));

router.post('/:sessionId/reconnect', requireScope('sessions.manage', (req) => String(req.params.sessionId)), asyncHandler(async (req, res) => {
  if (!req.user) throw new HttpError(401, 'missing_user');
  const { sessionId } = z.object({ sessionId: z.uuid() }).parse(req.params);
  const existing = await query(
    `select id from whatsapp_sessions where id = $1 and tenant_id = $2`,
    [sessionId, req.user.tenantId],
  );
  if (!existing.rowCount) throw new HttpError(404, 'session_not_found');
  await whatsappService.stop(sessionId);
  await query(
    `update whatsapp_sessions set status = 'connecting', updated_at = now()
     where id = $1 and tenant_id = $2`,
    [sessionId, req.user.tenantId],
  );
  await whatsappService.start(sessionId, req.user.tenantId);
  return res.status(202).json({ status: 'starting' });
}));

router.post('/:sessionId/disconnect', requireScope('sessions.manage', (req) => String(req.params.sessionId)), asyncHandler(async (req, res) => {
  const sessionId = String(req.params.sessionId);
  await whatsappService.stop(sessionId);
  await query(
    `update whatsapp_sessions set status = 'disconnected', updated_at = now(), last_disconnected_at = now()
     where id = $1 and tenant_id = $2`,
    [sessionId, req.user?.tenantId],
  );
  return res.json({ status: 'disconnected' });
}));

router.delete('/:sessionId', requireScope('sessions.manage', (req) => String(req.params.sessionId)), asyncHandler(async (req, res) => {
  const { sessionId } = z.object({ sessionId: z.uuid() }).parse(req.params);
  const tenantId = req.user?.tenantId;
  const existing = await query(
    `select id from whatsapp_sessions where id = $1 and tenant_id = $2`,
    [sessionId, tenantId],
  );
  if (!existing.rowCount) throw new HttpError(404, 'session_not_found');

  await whatsappService.stop(sessionId);
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `update api_keys
       set allowed_session_ids = array_remove(allowed_session_ids, $1::uuid)
       where tenant_id = $2 and $1::uuid = any(allowed_session_ids)`,
      [sessionId, tenantId],
    );
    const deleted = await client.query(
      `delete from whatsapp_sessions where id = $1 and tenant_id = $2 returning id`,
      [sessionId, tenantId],
    );
    if (!deleted.rowCount) throw new HttpError(404, 'session_not_found');
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }

  await whatsappService.removeLocalData(sessionId);
  return res.status(204).send();
}));

export default router;

import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireJwtAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireJwtAuth);

const permissions = ['messages.send', 'messages.read', 'contacts.read', 'contacts.write', 'sessions.read', 'sessions.manage', 'webhooks.read', 'webhooks.manage'] as const;

const apiKeySchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(200).optional(),
  allowedSessionIds: z.array(z.uuid()).min(1),
  permissions: z.array(z.enum(permissions)).min(1),
  expiresAt: z.string().datetime().optional(),
  ipRestrictions: z.array(z.string().trim().min(1).max(80)).default([]),
});

const selectApiKey = `
  k.id, k.tenant_id, k.name, k.prefix, k.description, k.allowed_session_ids,
  k.scopes, k.created_at, k.last_used_at, k.expires_at, k.ip_restrictions,
  case
    when k.status = 'active' and k.expires_at is not null and k.expires_at < now() then 'expired'
    else k.status
  end as status,
  coalesce(u.name, 'System') as created_by
`;

function hashSecret(secret: string) {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function makeSecret() {
  const body = crypto.randomBytes(24).toString('hex');
  return `rwa_live_${body}`;
}

router.get('/', asyncHandler(async (req, res) => {
  const result = await query(
    `select ${selectApiKey}
     from api_keys k
     left join users u on u.id = k.created_by
     where k.tenant_id = $1
     order by k.created_at desc`,
    [req.user?.tenantId],
  );
  return res.json({ apiKeys: result.rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const body = apiKeySchema.parse(req.body);
  const sessions = await query<{ id: string }>(
    `select id from whatsapp_sessions where tenant_id = $1 and id = any($2::uuid[])`,
    [req.user?.tenantId, body.allowedSessionIds],
  );
  if (sessions.rowCount !== body.allowedSessionIds.length) throw new HttpError(400, 'invalid_allowed_sessions');

  const secret = makeSecret();
  const prefix = secret.slice(0, 17);
  const result = await query(
    `with inserted as (
       insert into api_keys(tenant_id, name, description, key_hash, prefix, scopes, allowed_session_ids, created_by, expires_at, ip_restrictions)
       values($1, $2, $3, $4, $5, $6, $7::uuid[], $8, $9, $10)
       returning *
     )
     select ${selectApiKey}
     from inserted k
     left join users u on u.id = k.created_by`,
    [
      req.user?.tenantId,
      body.name,
      body.description ?? null,
      hashSecret(secret),
      prefix,
      body.permissions,
      body.allowedSessionIds,
      req.user?.id,
      body.expiresAt ?? null,
      body.ipRestrictions,
    ],
  );
  return res.status(201).json({ apiKey: result.rows[0], secret });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const result = await query(
    `update api_keys
     set status = 'inactive'
     where id = $1 and tenant_id = $2 and status <> 'inactive'
     returning id`,
    [id, req.user?.tenantId],
  );
  if (!result.rowCount) throw new HttpError(404, 'api_key_not_found');
  return res.status(204).send();
}));

export default router;

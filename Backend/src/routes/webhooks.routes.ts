import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireAuth, requireScope } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const webhookEvents = [
  'message.received',
  'message.sent',
  'message.delivered',
  'message.read',
  'message.failed',
  'session.connected',
  'session.disconnected',
  'session.qr_updated',
] as const;

const webhookSchema = z.object({
  name: z.string().trim().min(3).max(120),
  endpointUrl: z.url().refine((value) => value.startsWith('https://') || value.startsWith('http://localhost') || value.startsWith('http://127.0.0.1'), 'endpoint_url_must_be_https'),
  events: z.array(z.enum(webhookEvents)).min(1),
  status: z.enum(['active', 'inactive']).default('active'),
});

const updateWebhookSchema = webhookSchema.partial();

const selectWebhook = `
  id, tenant_id, name, endpoint_url, signing_secret, events, status,
  last_status_code, last_response_time_ms, last_retry_count, last_delivered_at,
  created_at, updated_at
`;

function makeSigningSecret() {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

function signPayload(secret: string, payload: string) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

router.get('/', requireScope('webhooks.read'), asyncHandler(async (req, res) => {
  const result = await query(
    `select ${selectWebhook}
     from webhooks
     where tenant_id = $1
     order by created_at desc`,
    [req.user?.tenantId],
  );
  return res.json({ webhooks: result.rows });
}));

router.post('/', requireScope('webhooks.manage'), asyncHandler(async (req, res) => {
  const body = webhookSchema.parse(req.body);
  const result = await query(
    `insert into webhooks(tenant_id, name, endpoint_url, signing_secret, events, status)
     values($1, $2, $3, $4, $5, $6)
     returning ${selectWebhook}`,
    [req.user?.tenantId, body.name, body.endpointUrl, makeSigningSecret(), body.events, body.status],
  );
  return res.status(201).json({ webhook: result.rows[0] });
}));

router.patch('/:id', requireScope('webhooks.manage'), asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const body = updateWebhookSchema.parse(req.body);
  const current = await query(`select ${selectWebhook} from webhooks where id = $1 and tenant_id = $2`, [id, req.user?.tenantId]);
  const existing = current.rows[0];
  if (!existing) throw new HttpError(404, 'webhook_not_found');

  const result = await query(
    `update webhooks
     set name = $3, endpoint_url = $4, events = $5, status = $6, updated_at = now()
     where id = $1 and tenant_id = $2
     returning ${selectWebhook}`,
    [
      id,
      req.user?.tenantId,
      body.name ?? existing.name,
      body.endpointUrl ?? existing.endpoint_url,
      body.events ?? existing.events,
      body.status ?? existing.status,
    ],
  );
  return res.json({ webhook: result.rows[0] });
}));

router.post('/:id/rotate-secret', requireScope('webhooks.manage'), asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const result = await query(
    `update webhooks
     set signing_secret = $3, updated_at = now()
     where id = $1 and tenant_id = $2
     returning ${selectWebhook}`,
    [id, req.user?.tenantId, makeSigningSecret()],
  );
  if (!result.rowCount) throw new HttpError(404, 'webhook_not_found');
  return res.json({ webhook: result.rows[0] });
}));

router.post('/:id/test', requireScope('webhooks.manage'), asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const result = await query<{ id: string; endpoint_url: string; signing_secret: string }>(
    `select id, endpoint_url, signing_secret
     from webhooks
     where id = $1 and tenant_id = $2`,
    [id, req.user?.tenantId],
  );
  const webhook = result.rows[0];
  if (!webhook) throw new HttpError(404, 'webhook_not_found');

  const payload = JSON.stringify({
    id: crypto.randomUUID(),
    event: 'webhook.test',
    createdAt: new Date().toISOString(),
    data: { webhookId: webhook.id, ok: true },
  });
  const started = Date.now();
  let statusCode = 0;
  try {
    const response = await fetch(webhook.endpoint_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RelayWA-Event': 'webhook.test',
        'X-RelayWA-Signature': `sha256=${signPayload(webhook.signing_secret, payload)}`,
      },
      body: payload,
      signal: AbortSignal.timeout(7000),
    });
    statusCode = response.status;
  } catch {
    statusCode = 0;
  }
  const responseTimeMs = Date.now() - started;
  await query(
    `update webhooks
     set last_status_code = $3, last_response_time_ms = $4, last_retry_count = 0, last_delivered_at = now(), updated_at = now()
     where id = $1 and tenant_id = $2`,
    [id, req.user?.tenantId, statusCode, responseTimeMs],
  );
  return res.status(statusCode >= 200 && statusCode < 300 ? 200 : 502).json({
    delivered: statusCode >= 200 && statusCode < 300,
    statusCode,
    responseTimeMs,
  });
}));

router.delete('/:id', requireScope('webhooks.manage'), asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const result = await query('delete from webhooks where id = $1 and tenant_id = $2', [id, req.user?.tenantId]);
  if (!result.rowCount) throw new HttpError(404, 'webhook_not_found');
  return res.status(204).send();
}));

export default router;

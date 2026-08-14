import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireAuth, requireScope } from '../middleware/auth.js';
import { whatsappService } from '../services/whatsapp.service.js';

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().min(2),
  phoneNumber: z.string().min(8),
  email: z.union([z.literal(''), z.email()]).optional(),
  sessionId: z.union([z.literal(''), z.uuid()]).optional(),
  tags: z.array(z.string().min(1)).default([]),
  customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});
const syncSchema = z.object({
  sessionId: z.uuid(),
});
const updateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.union([z.literal(''), z.email()]).optional(),
  sessionId: z.union([z.literal(''), z.uuid()]).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).optional(),
  customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  status: z.enum(['active', 'inactive']).optional(),
}).refine((body) => Object.keys(body).length > 0, 'contact_update_required');

router.get('/', requireScope('contacts.read'), asyncHandler(async (req, res) => {
  const allowedSessionIds = req.user?.authType === 'api_key' ? (req.user.allowedSessionIds ?? []) : null;
  const result = await query(
    `select c.id, c.tenant_id, c.session_id, c.name, c.phone_number, c.email, c.status,
            c.tags, c.custom_fields, c.last_contacted_at, c.created_at, c.updated_at,
            coalesce(array_remove(array_agg(g.id), null), '{}') as group_ids,
            string_agg(g.name, ', ' order by g.name) as group_name
     from contacts c
     left join contact_group_members gm on gm.contact_id = c.id
     left join contact_groups g on g.id = gm.group_id and g.tenant_id = c.tenant_id
     where c.tenant_id = $1
       and ($2::uuid[] is null or c.session_id = any($2::uuid[]))
     group by c.id
     order by c.created_at desc`,
    [req.user?.tenantId, allowedSessionIds],
  );
  return res.json({ contacts: result.rows });
}));

router.post('/', requireScope('contacts.write', (req) => req.body.sessionId || undefined), asyncHandler(async (req, res) => {
  const body = createSchema.parse(req.body);
  const sessionId = body.sessionId || null;

  if (sessionId) {
    const session = await query(
      `select id from whatsapp_sessions where id = $1 and tenant_id = $2`,
      [sessionId, req.user?.tenantId],
    );
    if (!session.rowCount) throw new HttpError(404, 'session_not_found');
  }

  try {
    const result = await query(
      `insert into contacts(tenant_id, session_id, name, phone_number, email, tags, custom_fields, status)
       values($1, $2, $3, $4, $5, $6, $7, 'active')
       returning id, tenant_id, session_id, name, phone_number, email, status,
                 tags, custom_fields, last_contacted_at, created_at, updated_at`,
      [req.user?.tenantId, sessionId, body.name, body.phoneNumber, body.email || null, body.tags, body.customFields],
    );
    return res.status(201).json({ contact: result.rows[0] });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
      throw new HttpError(409, 'contact_phone_already_exists');
    }
    throw error;
  }
}));

router.post('/sync-whatsapp', requireScope('contacts.write', (req) => req.body.sessionId), asyncHandler(async (req, res) => {
  const body = syncSchema.parse(req.body);
  const result = await whatsappService.syncContacts(body.sessionId, req.user?.tenantId ?? '');
  return res.json(result);
}));

router.patch('/:id', requireScope('contacts.write'), asyncHandler(async (req, res) => {
  const { id } = z.object({ id: z.uuid() }).parse(req.params);
  const body = updateSchema.parse(req.body);
  if (body.sessionId) {
    const session = await query(
      `select id from whatsapp_sessions where id = $1 and tenant_id = $2`,
      [body.sessionId, req.user?.tenantId],
    );
    if (!session.rowCount) throw new HttpError(404, 'session_not_found');
  }
  const result = await query(
    `update contacts
     set name = coalesce($1, name),
         email = case when $2::boolean then nullif($3, '')::citext else email end,
         session_id = case when $4::boolean then nullif($5, '')::uuid else session_id end,
         tags = case when $6::boolean then $7::text[] else tags end,
         custom_fields = case when $8::boolean then $9::jsonb else custom_fields end,
         status = coalesce($10, status),
         updated_at = now()
     where id = $11 and tenant_id = $12
     returning id, tenant_id, session_id, name, phone_number, email, status,
               tags, custom_fields, last_contacted_at, created_at, updated_at`,
    [
      body.name ?? null,
      body.email !== undefined,
      body.email ?? '',
      body.sessionId !== undefined,
      body.sessionId ?? '',
      body.tags !== undefined,
      body.tags ?? [],
      body.customFields !== undefined,
      JSON.stringify(body.customFields ?? {}),
      body.status ?? null,
      id,
      req.user?.tenantId,
    ],
  );
  if (!result.rowCount) throw new HttpError(404, 'contact_not_found');
  return res.json({ contact: result.rows[0] });
}));

router.delete('/:id', requireScope('contacts.write'), asyncHandler(async (req, res) => {
  const { id } = z.object({ id: z.uuid() }).parse(req.params);
  const result = await query(
    `delete from contacts
     where id = $1 and tenant_id = $2`,
    [id, req.user?.tenantId],
  );
  if (!result.rowCount) throw new HttpError(404, 'contact_not_found');
  return res.status(204).send();
}));

export default router;

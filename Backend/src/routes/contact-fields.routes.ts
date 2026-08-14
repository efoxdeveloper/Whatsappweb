import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireJwtAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireJwtAuth);

const fieldTypes = ['text', 'number', 'date', 'boolean'] as const;
const reservedKeys = new Set(['name', 'phone', 'email']);
const createFieldSchema = z.object({
  key: z.string().trim().min(2).max(60).regex(/^[a-z][a-z0-9_]*$/, 'invalid_field_key')
    .refine((key) => !reservedKeys.has(key), 'reserved_field_key'),
  label: z.string().trim().min(2).max(80),
  fieldType: z.enum(fieldTypes).default('text'),
  required: z.boolean().default(false),
  defaultValue: z.string().trim().max(500).optional().default(''),
});
const updateFieldSchema = createFieldSchema.omit({ key: true }).partial();
const selectFields = `id, tenant_id, key, label, field_type, required, default_value, created_at, updated_at`;

router.get('/', asyncHandler(async (req, res) => {
  const result = await query(
    `select ${selectFields}
     from contact_field_definitions
     where tenant_id = $1
     order by created_at, label`,
    [req.user?.tenantId],
  );
  return res.json({ fields: result.rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const body = createFieldSchema.parse(req.body);
  try {
    const result = await query(
      `insert into contact_field_definitions(tenant_id, key, label, field_type, required, default_value)
       values($1, $2, $3, $4, $5, nullif($6, ''))
       returning ${selectFields}`,
      [req.user?.tenantId, body.key, body.label, body.fieldType, body.required, body.defaultValue],
    );
    return res.status(201).json({ field: result.rows[0] });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
      throw new HttpError(409, 'contact_field_key_already_exists');
    }
    throw error;
  }
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const body = updateFieldSchema.parse(req.body);
  const result = await query(
    `update contact_field_definitions
     set label = coalesce($3, label),
         field_type = coalesce($4, field_type),
         required = coalesce($5, required),
         default_value = case when $6::boolean then nullif($7, '') else default_value end,
         updated_at = now()
     where id = $1 and tenant_id = $2
     returning ${selectFields}`,
    [
      id,
      req.user?.tenantId,
      body.label ?? null,
      body.fieldType ?? null,
      body.required ?? null,
      body.defaultValue !== undefined,
      body.defaultValue ?? '',
    ],
  );
  if (!result.rowCount) throw new HttpError(404, 'contact_field_not_found');
  return res.json({ field: result.rows[0] });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const tenantId = req.user?.tenantId;
  const current = await query<{ key: string }>(
    `select key from contact_field_definitions where id = $1 and tenant_id = $2`,
    [id, tenantId],
  );
  const field = current.rows[0];
  if (!field) throw new HttpError(404, 'contact_field_not_found');

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `update contacts set custom_fields = custom_fields - $1, updated_at = now() where tenant_id = $2`,
      [field.key, tenantId],
    );
    await client.query(
      `delete from contact_field_definitions where id = $1 and tenant_id = $2`,
      [id, tenantId],
    );
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
  return res.status(204).send();
}));

export default router;

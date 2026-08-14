import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireJwtAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireJwtAuth);

const categories = ['General', 'Marketing', 'Transactional', 'Reminder', 'Support'] as const;
const messageTypes = ['Text', 'Image', 'Document', 'Video'] as const;
const statuses = ['active', 'draft', 'archived'] as const;

const templateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(categories).default('General'),
  messageType: z.enum(messageTypes).default('Text'),
  language: z.string().trim().min(2).max(40).default('English'),
  body: z.string().trim().min(1).max(4096),
  variables: z.array(z.string().trim().min(1).max(60)).default([]),
  status: z.enum(statuses).default('active'),
});

const updateTemplateSchema = templateSchema.partial();

const selectTemplate = `
  id, tenant_id, name, category, message_type, language, body, variables,
  usage_count, status, created_at, updated_at
`;

router.get('/', asyncHandler(async (req, res) => {
  const result = await query(
    `select ${selectTemplate}
     from message_templates
     where tenant_id = $1
     order by updated_at desc`,
    [req.user?.tenantId],
  );
  return res.json({ templates: result.rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const body = templateSchema.parse(req.body);
  try {
    const result = await query(
      `insert into message_templates(tenant_id, name, category, message_type, language, body, variables, status)
       values($1, $2, $3, $4, $5, $6, $7, $8)
       returning ${selectTemplate}`,
      [req.user?.tenantId, body.name, body.category, body.messageType, body.language, body.body, body.variables, body.status],
    );
    return res.status(201).json({ template: result.rows[0] });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
      throw new HttpError(409, 'template_name_already_exists');
    }
    throw error;
  }
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const body = updateTemplateSchema.parse(req.body);
  const current = await query(`select ${selectTemplate} from message_templates where id = $1 and tenant_id = $2`, [id, req.user?.tenantId]);
  if (!current.rowCount) throw new HttpError(404, 'template_not_found');
  const existing = current.rows[0];

  try {
    const result = await query(
      `update message_templates
       set name = $3, category = $4, message_type = $5, language = $6, body = $7,
           variables = $8, status = $9, updated_at = now()
       where id = $1 and tenant_id = $2
       returning ${selectTemplate}`,
      [
        id,
        req.user?.tenantId,
        body.name ?? existing.name,
        body.category ?? existing.category,
        body.messageType ?? existing.message_type,
        body.language ?? existing.language,
        body.body ?? existing.body,
        body.variables ?? existing.variables,
        body.status ?? existing.status,
      ],
    );
    return res.json({ template: result.rows[0] });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
      throw new HttpError(409, 'template_name_already_exists');
    }
    throw error;
  }
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const result = await query('delete from message_templates where id = $1 and tenant_id = $2', [id, req.user?.tenantId]);
  if (!result.rowCount) throw new HttpError(404, 'template_not_found');
  return res.status(204).send();
}));

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireAuth, requireScope } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().trim().min(2),
  description: z.string().trim().optional().default(''),
  parentId: z.union([z.literal(''), z.uuid()]).optional(),
});
const addContactsSchema = z.object({
  contactIds: z.array(z.uuid()).min(1),
});

const selectGroup = `
  g.id, g.tenant_id, g.parent_id, g.name, g.description, g.created_at, g.updated_at,
  coalesce(array_remove(array_agg(m.contact_id), null), '{}') as contact_ids
`;

router.get('/', requireScope('contacts.read'), asyncHandler(async (req, res) => {
  const result = await query(
    `select ${selectGroup}
     from contact_groups g
     left join contact_group_members m on m.group_id = g.id
     where g.tenant_id = $1
     group by g.id
     order by g.created_at desc`,
    [req.user?.tenantId],
  );
  return res.json({ groups: result.rows });
}));

router.post('/', requireScope('contacts.write'), asyncHandler(async (req, res) => {
  const body = createSchema.parse(req.body);
  const parentId = body.parentId || null;

  if (parentId) {
    const parent = await query('select id from contact_groups where id = $1 and tenant_id = $2', [parentId, req.user?.tenantId]);
    if (!parent.rowCount) throw new HttpError(404, 'parent_group_not_found');
  }

  try {
    const result = await query(
      `insert into contact_groups(tenant_id, parent_id, name, description)
       values($1, $2, $3, $4)
       returning id, tenant_id, parent_id, name, description, created_at, updated_at, '{}'::uuid[] as contact_ids`,
      [req.user?.tenantId, parentId, body.name, body.description],
    );
    return res.status(201).json({ group: result.rows[0] });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
      throw new HttpError(409, 'group_name_already_exists');
    }
    throw error;
  }
}));

router.post('/:id/contacts', requireScope('contacts.write'), asyncHandler(async (req, res) => {
  const { id } = z.object({ id: z.uuid() }).parse(req.params);
  const body = addContactsSchema.parse(req.body);

  const group = await query('select id from contact_groups where id = $1 and tenant_id = $2', [id, req.user?.tenantId]);
  if (!group.rowCount) throw new HttpError(404, 'group_not_found');

  const contacts = await query<{ id: string }>(
    `select id from contacts
     where tenant_id = $1 and id = any($2::uuid[])`,
    [req.user?.tenantId, body.contactIds],
  );
  if (contacts.rowCount !== body.contactIds.length) throw new HttpError(400, 'invalid_contact_ids');

  await query(
    `insert into contact_group_members(group_id, contact_id)
     select $1, unnest($2::uuid[])
     on conflict do nothing`,
    [id, body.contactIds],
  );
  return res.json({ added: body.contactIds.length });
}));

router.delete('/:id/contacts/:contactId', requireScope('contacts.write'), asyncHandler(async (req, res) => {
  const { id, contactId } = z.object({ id: z.uuid(), contactId: z.uuid() }).parse(req.params);
  const result = await query(
    `delete from contact_group_members m
     using contact_groups g
     where m.group_id = g.id and g.id = $1 and g.tenant_id = $2 and m.contact_id = $3`,
    [id, req.user?.tenantId, contactId],
  );
  if (!result.rowCount) throw new HttpError(404, 'group_contact_not_found');
  return res.status(204).send();
}));

router.delete('/:id', requireScope('contacts.write'), asyncHandler(async (req, res) => {
  const { id } = z.object({ id: z.uuid() }).parse(req.params);
  const result = await query('delete from contact_groups where id = $1 and tenant_id = $2', [id, req.user?.tenantId]);
  if (!result.rowCount) throw new HttpError(404, 'group_not_found');
  return res.status(204).send();
}));

export default router;

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireJwtAuth, requirePlatformAdmin } from '../middleware/auth.js';
import { microUsdToUsd } from '../services/wallet.service.js';

const roles = ['owner', 'admin', 'manager', 'agent', 'viewer'] as const;

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.enum(roles),
  tenantId: z.uuid().optional(),
  workspaceName: z.string().trim().min(2).max(120).optional(),
}).refine((body) => Boolean(body.tenantId) !== Boolean(body.workspaceName), {
  message: 'Choose an existing workspace or create a new workspace',
  path: ['tenantId'],
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(roles).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  isPlatformAdmin: z.boolean().optional(),
}).refine((body) => Object.keys(body).length > 0, { message: 'No changes supplied' });

const resetPasswordSchema = z.object({ password: z.string().min(8).max(128) });

const router = Router();
router.use(requireJwtAuth, requirePlatformAdmin);

router.get('/', asyncHandler(async (_req, res) => {
  const [users, workspaces] = await Promise.all([
    query<{
      id: string;
      tenant_id: string;
      name: string;
      email: string;
      role: string;
      status: string;
      is_platform_admin: boolean;
      workspace_name: string;
      wallet_balance_microusd: string;
      session_count: string;
      message_count: string;
      created_at: string;
      last_login_at: string | null;
    }>(
      `select u.id, u.tenant_id, u.name, u.email, u.role, u.status, u.is_platform_admin,
              t.name as workspace_name, t.wallet_balance_microusd,
              (select count(*) from whatsapp_sessions s where s.tenant_id = u.tenant_id) as session_count,
              (select count(*) from messages m where m.tenant_id = u.tenant_id) as message_count,
              u.created_at, u.last_login_at
       from users u join tenants t on t.id = u.tenant_id
       order by u.created_at desc`,
    ),
    query<{ id: string; name: string; user_count: string }>(
      `select t.id, t.name, count(u.id) as user_count
       from tenants t left join users u on u.tenant_id = t.id
       group by t.id, t.name order by t.name`,
    ),
  ]);
  return res.json({
    users: users.rows.map((user) => ({
      id: user.id,
      tenantId: user.tenant_id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      isPlatformAdmin: user.is_platform_admin,
      workspaceName: user.workspace_name,
      walletBalanceUsd: microUsdToUsd(user.wallet_balance_microusd),
      sessionCount: Number(user.session_count),
      messageCount: Number(user.message_count),
      registeredAt: user.created_at,
      lastLoginAt: user.last_login_at,
    })),
    workspaces: workspaces.rows.map((workspace) => ({ id: workspace.id, name: workspace.name, userCount: Number(workspace.user_count) })),
  });
}));

router.post('/', asyncHandler(async (req, res) => {
  if (!req.user?.id) throw new HttpError(401, 'missing_user');
  const body = createUserSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(body.password, 12);
  const client = await pool.connect();
  try {
    await client.query('begin');
    let tenantId = body.tenantId;
    if (tenantId) {
      const workspace = await client.query(`select id from tenants where id = $1`, [tenantId]);
      if (!workspace.rowCount) throw new HttpError(404, 'workspace_not_found');
    } else {
      const workspace = await client.query<{ id: string }>(`insert into tenants(name) values($1) returning id`, [body.workspaceName]);
      tenantId = workspace.rows[0]?.id;
    }
    if (!tenantId) throw new HttpError(500, 'workspace_not_created');
    const created = await client.query<{ id: string }>(
      `insert into users(tenant_id, name, email, password_hash, role, status)
       values($1, $2, $3, $4, $5, 'active') returning id`,
      [tenantId, body.name, body.email.toLowerCase(), passwordHash, body.role],
    );
    const userId = created.rows[0]?.id;
    if (!userId) throw new HttpError(500, 'user_not_created');
    await client.query(
      `insert into activity_logs(tenant_id, actor_id, action, entity_type, entity_id, metadata)
       values($1, $2, 'admin.user_created', 'user', $3, $4)`,
      [tenantId, req.user.id, userId, { email: body.email.toLowerCase(), role: body.role }],
    );
    await client.query('commit');
    return res.status(201).json({ userId });
  } catch (error: unknown) {
    await client.query('rollback');
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') throw new HttpError(409, 'email_already_exists');
    throw error;
  } finally {
    client.release();
  }
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  if (!req.user?.id) throw new HttpError(401, 'missing_user');
  const id = z.uuid().parse(req.params.id);
  const body = updateUserSchema.parse(req.body);
  const current = await query<{ tenant_id: string; is_platform_admin: boolean; status: string }>(
    `select tenant_id, is_platform_admin, status from users where id = $1`,
    [id],
  );
  const target = current.rows[0];
  if (!target) throw new HttpError(404, 'user_not_found');
  if (id === req.user.id && (body.status === 'inactive' || body.isPlatformAdmin === false)) {
    throw new HttpError(409, 'cannot_remove_own_admin_access');
  }
  const removesAdmin = target.is_platform_admin && (body.isPlatformAdmin === false || body.status === 'inactive');
  if (removesAdmin) {
    const adminCount = await query<{ count: string }>(
      `select count(*) from users where is_platform_admin = true and status = 'active'`,
    );
    if (Number(adminCount.rows[0]?.count ?? 0) <= 1) throw new HttpError(409, 'last_platform_admin_required');
  }
  const result = await query(
    `update users set
       name = coalesce($1, name),
       role = coalesce($2, role),
       status = coalesce($3, status),
       is_platform_admin = coalesce($4, is_platform_admin),
       updated_at = now()
     where id = $5 returning id`,
    [body.name ?? null, body.role ?? null, body.status ?? null, body.isPlatformAdmin ?? null, id],
  );
  if (!result.rowCount) throw new HttpError(404, 'user_not_found');
  await query(
    `insert into activity_logs(tenant_id, actor_id, action, entity_type, entity_id, metadata)
     values($1, $2, 'admin.user_updated', 'user', $3, $4)`,
    [target.tenant_id, req.user.id, id, body],
  );
  return res.json({ status: 'updated' });
}));

router.post('/:id/reset-password', asyncHandler(async (req, res) => {
  if (!req.user?.id) throw new HttpError(401, 'missing_user');
  const id = z.uuid().parse(req.params.id);
  const body = resetPasswordSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(body.password, 12);
  const result = await query<{ tenant_id: string }>(
    `update users set password_hash = $1, updated_at = now() where id = $2 returning tenant_id`,
    [passwordHash, id],
  );
  const target = result.rows[0];
  if (!target) throw new HttpError(404, 'user_not_found');
  await query(
    `insert into activity_logs(tenant_id, actor_id, action, entity_type, entity_id)
     values($1, $2, 'admin.user_password_reset', 'user', $3)`,
    [target.tenant_id, req.user.id, id],
  );
  return res.json({ status: 'password_reset' });
}));

export default router;

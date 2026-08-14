import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireJwtAuth, signToken } from '../middleware/auth.js';

const router = Router();

const signupSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  workspaceName: z.string().min(2).optional(),
});

const signinSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

router.post('/signup', asyncHandler(async (req, res) => {
  const body = signupSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(body.password, 12);
  const client = await pool.connect();
  try {
    await client.query('begin');
    const clientResult = await client.query<{ id: string }>(
      `insert into tenants(name) values($1) returning id`,
      [body.workspaceName ?? `${body.name}'s Workspace`],
    );
    const tenantId = clientResult.rows[0]?.id;
    if (!tenantId) throw new HttpError(500, 'tenant_not_created');

    const userResult = await client.query<{ id: string; tenant_id: string; email: string; role: string; name: string; is_platform_admin: boolean }>(
      `insert into users(tenant_id, name, email, password_hash, role)
       values($1, $2, $3, $4, 'owner')
       returning id, tenant_id, email, role, name, is_platform_admin`,
      [tenantId, body.name, body.email.toLowerCase(), passwordHash],
    );
    const user = userResult.rows[0];
    if (!user) throw new HttpError(500, 'user_not_created');
    await client.query('commit');
    const token = signToken({ id: user.id, tenantId: user.tenant_id, email: user.email, role: user.role });
    return res.status(201).json({
      token,
      user: { id: user.id, tenantId: user.tenant_id, email: user.email, name: user.name, role: user.role, isPlatformAdmin: user.is_platform_admin },
      tenant: { id: tenantId, name: body.workspaceName ?? `${body.name}'s Workspace`, plan: 'Starter' },
    });
  } catch (error: unknown) {
    await client.query('rollback');
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') throw new HttpError(409, 'email_already_exists');
    throw error;
  } finally {
    client.release();
  }
}));

router.post('/signin', asyncHandler(async (req, res) => {
  const body = signinSchema.parse(req.body);
  const result = await query<{ id: string; tenant_id: string; email: string; role: string; name: string; password_hash: string; tenant_name: string; tenant_plan: string; is_platform_admin: boolean }>(
    `select u.id, u.tenant_id, u.email, u.role, u.name, u.password_hash, u.is_platform_admin,
            t.name as tenant_name, t.plan as tenant_plan
     from users u
     join tenants t on t.id = u.tenant_id
     where u.email = $1 and u.status = 'active'`,
    [body.email.toLowerCase()],
  );
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(body.password, user.password_hash))) throw new HttpError(401, 'invalid_credentials');
  await query(`update users set last_login_at = now(), updated_at = now() where id = $1`, [user.id]);
  const token = signToken({ id: user.id, tenantId: user.tenant_id, email: user.email, role: user.role });
  return res.json({
    token,
    user: { id: user.id, tenantId: user.tenant_id, email: user.email, name: user.name, role: user.role, isPlatformAdmin: user.is_platform_admin },
    tenant: { id: user.tenant_id, name: user.tenant_name, plan: user.tenant_plan },
  });
}));

router.get('/me', requireJwtAuth, asyncHandler(async (req, res) => {
  const result = await query<{ id: string; tenant_id: string; email: string; role: string; name: string; tenant_name: string; tenant_plan: string; is_platform_admin: boolean }>(
    `select u.id, u.tenant_id, u.email, u.role, u.name, u.is_platform_admin,
            t.name as tenant_name, t.plan as tenant_plan
     from users u
     join tenants t on t.id = u.tenant_id
     where u.id = $1`,
    [req.user?.id],
  );
  const user = result.rows[0];
  if (!user) throw new HttpError(404, 'user_not_found');
  return res.json({
    user: { id: user.id, tenantId: user.tenant_id, email: user.email, name: user.name, role: user.role, isPlatformAdmin: user.is_platform_admin },
    tenant: { id: user.tenant_id, name: user.tenant_name, plan: user.tenant_plan },
  });
}));

export default router;

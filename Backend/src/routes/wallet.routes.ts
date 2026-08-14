import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireJwtAuth, requirePlatformAdmin } from '../middleware/auth.js';
import { microUsdToUsd, usdToMicroUsd, walletService } from '../services/wallet.service.js';

const adjustmentSchema = z.object({
  userId: z.uuid(),
  type: z.enum(['credit', 'debit']),
  amountUsd: z.coerce.number().positive().max(1_000_000),
  note: z.string().trim().max(240).optional().default(''),
});

const pricingSchema = z.object({
  messagesPerUsd: z.coerce.number().int().min(1).max(1_000_000),
});

export const walletRouter = Router();
walletRouter.use(requireJwtAuth);
walletRouter.get('/', asyncHandler(async (req, res) => {
  if (!req.user) throw new HttpError(401, 'missing_user');
  return res.json({ wallet: await walletService.getOverview(req.user.tenantId) });
}));

export const adminWalletRouter = Router();
adminWalletRouter.use(requireJwtAuth, requirePlatformAdmin);

adminWalletRouter.get('/', asyncHandler(async (_req, res) => {
  const [users, settings, transactions] = await Promise.all([
    query<{
      id: string;
      name: string;
      email: string;
      role: string;
      status: string;
      tenant_id: string;
      workspace_name: string;
      wallet_balance_microusd: string;
      created_at: string;
      last_login_at: string | null;
    }>(
      `select u.id, u.name, u.email, u.role, u.status, u.tenant_id,
              t.name as workspace_name, t.wallet_balance_microusd,
              u.created_at, u.last_login_at
       from users u join tenants t on t.id = u.tenant_id
       order by u.created_at desc`,
    ),
    query<{ messages_per_usd: number; updated_at: string }>(
      `select messages_per_usd, updated_at from wallet_settings where id = true`,
    ),
    query<{
      id: string;
      transaction_type: string;
      amount_microusd: string;
      balance_after_microusd: string;
      note: string;
      created_at: string;
      target_name: string | null;
      target_email: string | null;
      admin_name: string | null;
      workspace_name: string;
    }>(
      `select wt.id, wt.transaction_type, wt.amount_microusd, wt.balance_after_microusd,
              wt.note, wt.created_at, target.name as target_name, target.email as target_email,
              admin.name as admin_name, t.name as workspace_name
       from wallet_transactions wt
       join tenants t on t.id = wt.tenant_id
       left join users target on target.id = wt.target_user_id
       left join users admin on admin.id = wt.created_by
       order by wt.created_at desc limit 100`,
    ),
  ]);
  const messagesPerUsd = settings.rows[0]?.messages_per_usd ?? 1000;
  return res.json({
    settings: {
      messagesPerUsd,
      costPerMessageUsd: microUsdToUsd(walletService.messageChargeMicroUsd(messagesPerUsd)),
      updatedAt: settings.rows[0]?.updated_at ?? null,
    },
    users: users.rows.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      tenantId: user.tenant_id,
      workspaceName: user.workspace_name,
      balanceUsd: microUsdToUsd(user.wallet_balance_microusd),
      registeredAt: user.created_at,
      lastLoginAt: user.last_login_at,
    })),
    transactions: transactions.rows.map((transaction) => ({
      id: transaction.id,
      type: transaction.transaction_type,
      amountUsd: microUsdToUsd(transaction.amount_microusd),
      balanceAfterUsd: microUsdToUsd(transaction.balance_after_microusd),
      note: transaction.note,
      workspaceName: transaction.workspace_name,
      targetName: transaction.target_name,
      targetEmail: transaction.target_email,
      createdBy: transaction.admin_name,
      createdAt: transaction.created_at,
    })),
  });
}));

adminWalletRouter.patch('/settings', asyncHandler(async (req, res) => {
  if (!req.user?.id) throw new HttpError(401, 'missing_user');
  const body = pricingSchema.parse(req.body);
  return res.json({ settings: await walletService.updatePricing(body.messagesPerUsd, req.user.id) });
}));

adminWalletRouter.post('/adjustments', asyncHandler(async (req, res) => {
  if (!req.user?.id) throw new HttpError(401, 'missing_user');
  const body = adjustmentSchema.parse(req.body);
  const amountMicroUsd = usdToMicroUsd(body.amountUsd);
  if (amountMicroUsd <= 0n) throw new HttpError(400, 'amount_too_small');
  const wallet = await walletService.adjustBalance(body.userId, body.type, amountMicroUsd, req.user.id, body.note);
  return res.status(201).json({ wallet });
}));

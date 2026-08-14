import { pool, query } from '../db/pool.js';
import { HttpError } from '../lib/http.js';

const MICRO_USD_PER_USD = 1_000_000;

export type WalletReservation = {
  transactionId: string;
  tenantId: string;
  actorId: string | null;
  referenceId: string;
  amountMicroUsd: bigint;
};

export function microUsdToUsd(value: bigint | string | number) {
  const amount = typeof value === 'bigint' ? value : BigInt(value);
  const sign = amount < 0n ? '-' : '';
  const absolute = amount < 0n ? -amount : amount;
  return `${sign}${absolute / 1_000_000n}.${(absolute % 1_000_000n).toString().padStart(6, '0')}`;
}

export function usdToMicroUsd(value: number) {
  return BigInt(Math.round(value * MICRO_USD_PER_USD));
}

export class WalletService {
  async getOverview(tenantId: string) {
    const [wallet, settings, transactions] = await Promise.all([
      query<{ id: string; name: string; wallet_balance_microusd: string }>(
        `select id, name, wallet_balance_microusd from tenants where id = $1`,
        [tenantId],
      ),
      query<{ messages_per_usd: number }>(`select messages_per_usd from wallet_settings where id = true`),
      query<{
        id: string;
        transaction_type: string;
        amount_microusd: string;
        balance_after_microusd: string;
        note: string;
        created_at: string;
      }>(
        `select id, transaction_type, amount_microusd, balance_after_microusd, note, created_at
         from wallet_transactions where tenant_id = $1 order by created_at desc limit 50`,
        [tenantId],
      ),
    ]);
    const tenant = wallet.rows[0];
    if (!tenant) throw new HttpError(404, 'wallet_not_found');
    const messagesPerUsd = settings.rows[0]?.messages_per_usd ?? 1000;
    return {
      tenantId: tenant.id,
      workspaceName: tenant.name,
      balanceUsd: microUsdToUsd(tenant.wallet_balance_microusd),
      messagesPerUsd,
      costPerMessageUsd: microUsdToUsd(this.messageChargeMicroUsd(messagesPerUsd)),
      transactions: transactions.rows.map((transaction) => ({
        id: transaction.id,
        type: transaction.transaction_type,
        amountUsd: microUsdToUsd(transaction.amount_microusd),
        balanceAfterUsd: microUsdToUsd(transaction.balance_after_microusd),
        note: transaction.note,
        createdAt: transaction.created_at,
      })),
    };
  }

  async reserveMessageCharge(tenantId: string, actorId: string | null, referenceId: string) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const settings = await client.query<{ messages_per_usd: number }>(
        `select messages_per_usd from wallet_settings where id = true`,
      );
      const charge = this.messageChargeMicroUsd(settings.rows[0]?.messages_per_usd ?? 1000);
      const wallet = await client.query<{ wallet_balance_microusd: string }>(
        `select wallet_balance_microusd from tenants where id = $1 for update`,
        [tenantId],
      );
      const current = wallet.rows[0];
      if (!current) throw new HttpError(404, 'wallet_not_found');
      const balance = BigInt(current.wallet_balance_microusd);
      if (balance < charge) throw new HttpError(402, 'insufficient_wallet_balance');
      const balanceAfter = balance - charge;
      await client.query(`update tenants set wallet_balance_microusd = $1, updated_at = now() where id = $2`, [balanceAfter.toString(), tenantId]);
      const transaction = await client.query<{ id: string }>(
        `insert into wallet_transactions(
           tenant_id, transaction_type, amount_microusd, balance_after_microusd,
           reference_id, note, created_by
         ) values($1, 'message_charge', $2, $3, $4, 'WhatsApp message charge', $5)
         returning id`,
        [tenantId, (-charge).toString(), balanceAfter.toString(), referenceId, actorId],
      );
      const transactionId = transaction.rows[0]?.id;
      if (!transactionId) throw new Error('wallet_transaction_not_created');
      await client.query('commit');
      return { transactionId, tenantId, actorId, referenceId, amountMicroUsd: charge } satisfies WalletReservation;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async refundMessageCharge(reservation: WalletReservation, note = 'Message send failed; charge refunded') {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const wallet = await client.query<{ wallet_balance_microusd: string }>(
        `select wallet_balance_microusd from tenants where id = $1 for update`,
        [reservation.tenantId],
      );
      const current = wallet.rows[0];
      if (!current) throw new HttpError(404, 'wallet_not_found');
      const existing = await client.query(
        `select id from wallet_transactions where related_transaction_id = $1 and transaction_type = 'refund'`,
        [reservation.transactionId],
      );
      if (existing.rowCount) {
        await client.query('commit');
        return;
      }
      const balanceAfter = BigInt(current.wallet_balance_microusd) + reservation.amountMicroUsd;
      await client.query(`update tenants set wallet_balance_microusd = $1, updated_at = now() where id = $2`, [balanceAfter.toString(), reservation.tenantId]);
      await client.query(
        `insert into wallet_transactions(
           tenant_id, transaction_type, amount_microusd, balance_after_microusd,
           reference_id, related_transaction_id, note, created_by
         ) values($1, 'refund', $2, $3, $4, $5, $6, $7)`,
        [reservation.tenantId, reservation.amountMicroUsd.toString(), balanceAfter.toString(), reservation.referenceId, reservation.transactionId, note, reservation.actorId],
      );
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async adjustBalance(targetUserId: string, type: 'credit' | 'debit', amountMicroUsd: bigint, adminId: string, note: string) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const target = await client.query<{ tenant_id: string }>(
        `select tenant_id from users where id = $1 and status = 'active'`,
        [targetUserId],
      );
      const tenantId = target.rows[0]?.tenant_id;
      if (!tenantId) throw new HttpError(404, 'user_not_found');
      const wallet = await client.query<{ wallet_balance_microusd: string }>(
        `select wallet_balance_microusd from tenants where id = $1 for update`,
        [tenantId],
      );
      const balance = BigInt(wallet.rows[0]?.wallet_balance_microusd ?? '0');
      const delta = type === 'credit' ? amountMicroUsd : -amountMicroUsd;
      const balanceAfter = balance + delta;
      if (balanceAfter < 0n) throw new HttpError(400, 'insufficient_wallet_balance');
      await client.query(`update tenants set wallet_balance_microusd = $1, updated_at = now() where id = $2`, [balanceAfter.toString(), tenantId]);
      await client.query(
        `insert into wallet_transactions(
           tenant_id, target_user_id, transaction_type, amount_microusd,
           balance_after_microusd, note, created_by
         ) values($1, $2, $3, $4, $5, $6, $7)`,
        [tenantId, targetUserId, type, delta.toString(), balanceAfter.toString(), note, adminId],
      );
      await client.query('commit');
      return { tenantId, balanceUsd: microUsdToUsd(balanceAfter) };
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async updatePricing(messagesPerUsd: number, adminId: string) {
    await query(
      `update wallet_settings set messages_per_usd = $1, updated_by = $2, updated_at = now() where id = true`,
      [messagesPerUsd, adminId],
    );
    return {
      messagesPerUsd,
      costPerMessageUsd: microUsdToUsd(this.messageChargeMicroUsd(messagesPerUsd)),
    };
  }

  messageChargeMicroUsd(messagesPerUsd: number) {
    return BigInt(Math.max(1, Math.round(MICRO_USD_PER_USD / messagesPerUsd)));
  }
}

export const walletService = new WalletService();

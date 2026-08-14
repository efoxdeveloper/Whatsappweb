import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button, Search, TextArea, TextInput, ToastNotification } from '@carbon/react';
import { Add, Send, UserMultiple, Wallet } from '../../components/common/icons';
import { EmptyState, ErrorState, LoadingSkeleton, MetricCard, PageHeader, SidePanelForm } from '../../components/common';
import { backendWalletService } from '../../services/backendApi';
import { useAuthStore } from '../../store/appStore';
import type { WalletAdminUser, WalletTransaction } from '../../types';
import { formatUsd } from './format';

function transactionLabel(type: WalletTransaction['type']) {
  if (type === 'message_charge') return 'Message charge';
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function TransactionTable({ transactions, admin = false }: { transactions: WalletTransaction[]; admin?: boolean }) {
  if (!transactions.length) return <EmptyState title="No wallet activity" description="Credits, debits, and message charges will appear here." />;
  return (
    <div className="compact-table-wrap">
      <table className="compact-table wallet-transactions-table">
        <thead><tr><th>Type</th>{admin && <th>Workspace / User</th>}<th>Note</th><th>Amount</th><th>Balance after</th><th>Time</th></tr></thead>
        <tbody>{transactions.map((transaction) => <tr key={transaction.id}>
          <td><strong>{transactionLabel(transaction.type)}</strong></td>
          {admin && <td><strong>{transaction.workspaceName}</strong><span>{transaction.targetName ? `${transaction.targetName} · ${transaction.targetEmail}` : transaction.createdBy ?? 'System'}</span></td>}
          <td>{transaction.note || '-'}</td>
          <td className={Number(transaction.amountUsd) < 0 ? 'wallet-amount wallet-amount--debit' : 'wallet-amount wallet-amount--credit'}>{Number(transaction.amountUsd) > 0 ? '+' : ''}{formatUsd(transaction.amountUsd)}</td>
          <td>{formatUsd(transaction.balanceAfterUsd)}</td>
          <td>{new Date(transaction.createdAt).toLocaleString()}</td>
        </tr>)}</tbody>
      </table>
    </div>
  );
}

export function WalletPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.currentUser);
  const walletQuery = useQuery({ queryKey: ['wallet'], queryFn: backendWalletService.getWallet, refetchInterval: 10_000 });
  if (walletQuery.isLoading) return <><PageHeader title="Wallet" /><LoadingSkeleton rows={6} /></>;
  if (walletQuery.isError || !walletQuery.data) return <ErrorState onRetry={() => void walletQuery.refetch()} />;
  const wallet = walletQuery.data;
  return (
    <>
      <PageHeader title="Wallet" actions={user?.isPlatformAdmin ? <Button size="sm" renderIcon={Wallet} onClick={() => navigate('/admin/wallet')}>Wallet administration</Button> : undefined} />
      <div className="page-content wallet-page">
        <section className="wallet-summary-grid">
          <MetricCard label="Available balance" value={formatUsd(wallet.balanceUsd)} caption={wallet.workspaceName} icon={Wallet} tone="green" />
          <MetricCard label="Messages per USD" value={wallet.messagesPerUsd.toLocaleString()} caption={`${formatUsd(wallet.costPerMessageUsd)} per successful message`} icon={Send} tone="blue" />
        </section>
        <section className="surface wallet-ledger"><div className="section-heading"><div><h2>Wallet activity</h2><p>Charges are applied only to successfully sent messages. Failed sends are refunded automatically.</p></div></div><TransactionTable transactions={wallet.transactions} /></section>
      </div>
    </>
  );
}

type AdjustmentTarget = { user: WalletAdminUser; type: 'credit' | 'debit' };

export function AdminWalletPage() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [pricingDraft, setPricingDraft] = useState<string | null>(null);
  const [adjustmentTarget, setAdjustmentTarget] = useState<AdjustmentTarget | null>(null);
  const [amountUsd, setAmountUsd] = useState('');
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState('');
  const adminQuery = useQuery({ queryKey: ['admin-wallet'], queryFn: backendWalletService.getAdminWallet, enabled: currentUser?.isPlatformAdmin === true, refetchInterval: 15_000 });

  const pricingMutation = useMutation({
    mutationFn: backendWalletService.updatePricing,
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['admin-wallet'] }), queryClient.invalidateQueries({ queryKey: ['wallet'] })]);
      setPricingDraft(null);
      setNotice('Message pricing updated.');
    },
  });
  const adjustmentMutation = useMutation({
    mutationFn: backendWalletService.adjustBalance,
    onSuccess: async () => {
      setAdjustmentTarget(null);
      setAmountUsd('');
      setNote('');
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['admin-wallet'] }), queryClient.invalidateQueries({ queryKey: ['wallet'] })]);
      setNotice('Wallet balance updated.');
    },
  });

  const users = useMemo(() => (adminQuery.data?.users ?? []).filter((user) => `${user.name} ${user.email} ${user.workspaceName}`.toLowerCase().includes(search.toLowerCase())), [adminQuery.data?.users, search]);
  const messagesPerUsd = pricingDraft ?? String(adminQuery.data?.settings.messagesPerUsd ?? '');
  const parsedPricing = Number(messagesPerUsd);
  const parsedAmount = Number(amountUsd);

  if (!currentUser?.isPlatformAdmin) return <Navigate to="/wallet" replace />;
  if (adminQuery.isLoading) return <><PageHeader title="Wallet Administration" /><LoadingSkeleton rows={8} /></>;
  if (adminQuery.isError || !adminQuery.data) return <ErrorState onRetry={() => void adminQuery.refetch()} />;

  const totalBalance = adminQuery.data.users.reduce((total, user) => total + Number(user.balanceUsd), 0);
  return (
    <>
      <PageHeader title="Wallet Administration" />
      <div className="page-content wallet-admin-page">
        <section className="wallet-summary-grid wallet-summary-grid--admin">
          <MetricCard label="Registered users" value={adminQuery.data.users.length.toLocaleString()} caption="Across all workspaces" icon={UserMultiple} />
          <MetricCard label="Combined balance" value={formatUsd(totalBalance)} caption="Workspace wallet balances" icon={Wallet} tone="green" />
          <MetricCard label="Messages per USD" value={adminQuery.data.settings.messagesPerUsd.toLocaleString()} caption={`${formatUsd(adminQuery.data.settings.costPerMessageUsd)} per message`} icon={Send} tone="blue" />
        </section>

        <section className="surface wallet-pricing-card">
          <div className="section-heading"><div><h2>Message pricing</h2><p>Set how many successful WhatsApp messages one US dollar buys.</p></div></div>
          <div className="wallet-pricing-form"><TextInput id="messages-per-usd" type="number" min={1} max={1_000_000} labelText="Messages per USD" value={messagesPerUsd} onChange={(event) => setPricingDraft(event.target.value)} /><div><span>Calculated message cost</span><strong>{Number.isFinite(parsedPricing) && parsedPricing > 0 ? formatUsd(1 / parsedPricing) : '-'}</strong></div><Button renderIcon={Send} disabled={!Number.isInteger(parsedPricing) || parsedPricing < 1 || parsedPricing > 1_000_000 || pricingMutation.isPending} onClick={() => pricingMutation.mutate(parsedPricing)}>{pricingMutation.isPending ? 'Saving' : 'Save pricing'}</Button></div>
        </section>

        <section className="surface wallet-users-card">
          <div className="section-heading"><div><h2>Registered users</h2><p>Credit or debit the wallet shared by each user’s workspace.</p></div></div>
          <Search id="wallet-user-search" labelText="Search registered users" placeholder="Search by name, email, or workspace" value={search} onChange={(event) => setSearch(event.target.value)} />
          <div className="compact-table-wrap"><table className="compact-table"><thead><tr><th>User</th><th>Workspace</th><th>Status</th><th>Wallet balance</th><th aria-label="Wallet actions" /></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><span>{user.email}</span></td><td>{user.workspaceName}</td><td>{user.status}</td><td><strong>{formatUsd(user.balanceUsd)}</strong></td><td><div className="wallet-user-actions"><Button size="sm" kind="ghost" renderIcon={Add} onClick={() => { adjustmentMutation.reset(); setAmountUsd(''); setNote(''); setAdjustmentTarget({ user, type: 'credit' }); }}>Credit</Button><Button size="sm" kind="ghost" onClick={() => { adjustmentMutation.reset(); setAmountUsd(''); setNote(''); setAdjustmentTarget({ user, type: 'debit' }); }}>Debit</Button></div></td></tr>)}</tbody></table></div>
        </section>

        <section className="surface wallet-ledger"><div className="section-heading"><div><h2>Global wallet ledger</h2><p>Audited credits, debits, message charges, and refunds.</p></div></div><TransactionTable transactions={adminQuery.data.transactions} admin /></section>
      </div>

      <SidePanelForm open={Boolean(adjustmentTarget)} title={`${adjustmentTarget?.type === 'credit' ? 'Credit' : 'Debit'} wallet`} description={adjustmentTarget ? `${adjustmentTarget.user.name} · ${adjustmentTarget.user.workspaceName} · Current balance ${formatUsd(adjustmentTarget.user.balanceUsd)}` : ''} submitLabel={adjustmentMutation.isPending ? 'Saving' : adjustmentTarget?.type === 'credit' ? 'Add credit' : 'Apply debit'} busy={adjustmentMutation.isPending} onClose={() => setAdjustmentTarget(null)} onSubmit={() => adjustmentTarget && adjustmentMutation.mutate({ userId: adjustmentTarget.user.id, type: adjustmentTarget.type, amountUsd: parsedAmount, note })}>
        <TextInput id="wallet-adjustment-amount" type="number" min={0.000001} step={0.01} labelText="Amount (USD)" value={amountUsd} invalid={Boolean(amountUsd) && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)} invalidText="Enter an amount greater than zero" onChange={(event) => setAmountUsd(event.target.value)} />
        <TextArea id="wallet-adjustment-note" labelText="Reason or note" rows={3} maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} />
      </SidePanelForm>
      {notice && <ToastNotification className="app-toast" kind="success" title={notice} timeout={2_600} onClose={() => setNotice('')} />}
      {(pricingMutation.isError || adjustmentMutation.isError) && <ToastNotification className="app-toast" kind="error" title="Wallet update failed" subtitle={(pricingMutation.error ?? adjustmentMutation.error) instanceof Error ? (pricingMutation.error ?? adjustmentMutation.error)?.message : 'Try again.'} timeout={0} onClose={() => { pricingMutation.reset(); adjustmentMutation.reset(); }} />}
    </>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Wallet } from '../common/icons';
import { backendWalletService } from '../../services/backendApi';
import { useAuthStore } from '../../store/appStore';
import { formatUsd } from '../../features/wallet/format';

export default function WalletBalance() {
  const isPlatformAdmin = useAuthStore((state) => state.currentUser?.isPlatformAdmin === true);
  const walletQuery = useQuery({
    queryKey: ['wallet'],
    queryFn: backendWalletService.getWallet,
    refetchInterval: 10_000,
  });
  return (
    <Link className="header-wallet" to={isPlatformAdmin ? '/admin/wallet' : '/wallet'} aria-label="Open wallet">
      <Wallet size={16} />
      <span><small>Wallet</small><strong>{walletQuery.isLoading ? 'Loading' : walletQuery.isError ? 'Unavailable' : formatUsd(walletQuery.data?.balanceUsd ?? 0)}</strong></span>
    </Link>
  );
}

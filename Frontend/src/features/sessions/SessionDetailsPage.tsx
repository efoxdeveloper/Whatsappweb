import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, DefinitionTooltip, ToastNotification } from '@carbon/react';
import { useNavigate, useParams } from 'react-router-dom';
import { Renew, Unlink } from '../../components/common/icons';
import { ConnectionStatus, ErrorState, LoadingSkeleton, PageHeader, StatusTag } from '../../components/common';
import { backendSessionService } from '../../services/backendApi';

export default function SessionDetailsPage() {
  const { sessionId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => backendSessionService.getSession(sessionId),
    enabled: Boolean(sessionId),
    refetchInterval: 4_000,
  });
  const actionMutation = useMutation({
    mutationFn: (action: 'restart' | 'disconnect') => (
      action === 'restart' ? backendSessionService.reconnect(sessionId) : backendSessionService.disconnect(sessionId)
    ),
    onSuccess: async (_result, action) => {
      setNotice(action === 'restart' ? 'Session restart started.' : 'Session disconnected.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['session', sessionId] }),
        queryClient.invalidateQueries({ queryKey: ['backend-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] }),
      ]);
    },
  });

  if (query.isLoading) return <LoadingSkeleton />;
  if (!query.data) return <ErrorState onRetry={() => navigate('/sessions')} />;
  const session = query.data;

  return (
    <>
      <PageHeader
        title={session.name}
        actions={<>
          <Button kind="secondary" size="sm" renderIcon={Renew} disabled={actionMutation.isPending} onClick={() => { actionMutation.reset(); actionMutation.mutate('restart'); }}>{actionMutation.isPending && actionMutation.variables === 'restart' ? 'Restarting' : 'Restart'}</Button>
          <Button kind="danger--tertiary" size="sm" renderIcon={Unlink} disabled={session.status === 'disconnected' || actionMutation.isPending} onClick={() => { actionMutation.reset(); actionMutation.mutate('disconnect'); }}>{actionMutation.isPending && actionMutation.variables === 'disconnect' ? 'Disconnecting' : 'Disconnect'}</Button>
        </>}
      />
      <div className="page-content session-detail-grid">
        <section className="surface detail-panel">
          <div className="section-heading"><h2>Connection</h2><ConnectionStatus status={session.status} /></div>
          <dl className="detail-list">
            <div><dt>Status</dt><dd><StatusTag status={session.status} /></dd></div>
            <div><dt>Last connected</dt><dd>{new Date(session.lastConnectedAt).toLocaleString()}</dd></div>
            <div><dt>Phone number</dt><dd>{session.phoneNumber}</dd></div>
            <div><dt>API access <DefinitionTooltip definition="Allow this session to be used by API keys.">?</DefinitionTooltip></dt><dd>{session.apiAccess ? 'Enabled' : 'Disabled'}</dd></div>
          </dl>
        </section>
        <section className="surface detail-panel">
          <div className="section-heading"><h2>Today</h2></div>
          <dl className="detail-list">
            <div><dt>Messages sent</dt><dd>{session.messagesToday.toLocaleString()}</dd></div>
            <div><dt>Failed</dt><dd className="text-danger">{session.failedToday}</dd></div>
            <div><dt>Delivery rate</dt><dd>98.7%</dd></div>
            <div><dt>Open conversations</dt><dd>42</dd></div>
          </dl>
        </section>
      </div>
      {notice && <ToastNotification className="app-toast" kind="success" title={notice} timeout={3_200} onClose={() => setNotice('')} />}
      {actionMutation.isError && <ToastNotification className="app-toast" kind="error" title="Session action failed" subtitle={actionMutation.error instanceof Error ? actionMutation.error.message : 'Try again.'} timeout={0} onClose={() => actionMutation.reset()} />}
    </>
  );
}

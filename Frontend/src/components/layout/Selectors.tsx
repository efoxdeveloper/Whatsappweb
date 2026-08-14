import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dropdown } from '@carbon/react';
import { ConnectionStatus } from '../common';
import { authApi, backendSessionService, mapTenant } from '../../services/backendApi';
import { useAuthStore, useSessionStore, useTenantStore } from '../../store/appStore';

const formatSessionStatus = (status: string) => status
  .replaceAll('_', ' ')
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

export function WorkspaceSelector() {
  const token = useAuthStore((state) => state.token);
  const syncUser = useAuthStore((state) => state.syncUser);
  const { currentTenant, setCurrentTenant } = useTenantStore();
  const meQuery = useQuery({ queryKey: ['auth-me'], queryFn: authApi.me, enabled: Boolean(token) });
  const tenant = meQuery.data?.tenant ? mapTenant(meQuery.data.tenant) : currentTenant;

  useEffect(() => {
    if (tenant.id !== currentTenant.id || tenant.name !== currentTenant.name) setCurrentTenant(tenant);
  }, [currentTenant.id, currentTenant.name, setCurrentTenant, tenant]);

  useEffect(() => {
    if (meQuery.data?.user) syncUser(meQuery.data.user);
  }, [meQuery.data?.user, syncUser]);

  return <Dropdown id="workspace-selector" className="shell-selector" size="sm" aria-label="Select workspace" titleText="Workspace" label={meQuery.isLoading ? 'Loading workspace' : 'Workspace'} hideLabel items={[tenant]} itemToString={(item) => item?.name ?? ''} selectedItem={tenant} onChange={({ selectedItem }) => selectedItem && setCurrentTenant(selectedItem)} />;
}

export function SessionSelector() {
  const { currentSession, setCurrentSession } = useSessionStore();
  const sessionsQuery = useQuery({
    queryKey: ['backend-sessions'],
    queryFn: backendSessionService.getSessions,
    refetchInterval: 4_000,
    refetchOnWindowFocus: 'always',
  });
  const sessions = sessionsQuery.data ?? [];
  const selectedSession = sessions.find((session) => session.id === currentSession.id) ?? sessions[0] ?? null;

  useEffect(() => {
    if (selectedSession && selectedSession.id !== currentSession.id) setCurrentSession(selectedSession);
  }, [currentSession.id, selectedSession, setCurrentSession]);

  return (
    <div className="session-selector-wrap">
      <ConnectionStatus status={selectedSession?.status ?? 'disconnected'} compact />
      <Dropdown id="session-selector" className="shell-selector shell-selector--session" size="sm" aria-label="Select WhatsApp session" titleText="Session" label={sessionsQuery.isLoading ? 'Loading sessions' : 'No sessions'} hideLabel items={sessions} itemToString={(item) => item ? `${item.name} · ${formatSessionStatus(item.status)}` : ''} selectedItem={selectedSession} onChange={({ selectedItem }) => selectedItem && setCurrentSession(selectedItem)} />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  DataTable,
  Dropdown,
  InlineNotification,
  OverflowMenu,
  OverflowMenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TextInput,
  ToastNotification,
  Toggle,
} from '@carbon/react';
import { Add, QrCode } from '../../components/common/icons';
import { useNavigate } from 'react-router-dom';
import { ConfirmModal, DataTableToolbar, EmptyState, ErrorState, LoadingSkeleton, PageHeader, QrConnectionPanel, SidePanelForm, StatusTag } from '../../components/common';
import { backendSessionService } from '../../services/backendApi';
import { useTenantStore } from '../../store/appStore';

const headers = [
  { key: 'name', header: 'Session' }, { key: 'phoneNumber', header: 'WhatsApp Number' }, { key: 'tenant', header: 'Tenant' },
  { key: 'status', header: 'Status' }, { key: 'apiAccess', header: 'API Access' }, { key: 'messagesToday', header: 'Messages Today' },
  { key: 'lastConnectedAt', header: 'Last Connected' }, { key: 'actions', header: '' },
];

export default function SessionsPage() {
  const tenant = useTenantStore((state) => state.currentTenant);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('All statuses');
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: '', apiAccess: true });
  const [formError, setFormError] = useState('');
  const [createdName, setCreatedName] = useState('');
  const [activeSessionId, setActiveSessionId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [actionNotice, setActionNotice] = useState('');
  const [now, setNow] = useState(0);
  const sessionCreatedRef = useRef(false);
  const sessionsQuery = useQuery({ queryKey: ['backend-sessions'], queryFn: backendSessionService.getSessions, refetchInterval: 4_000 });
  const qrQuery = useQuery({
    queryKey: ['session-qr', activeSessionId],
    queryFn: () => backendSessionService.getQr(activeSessionId),
    enabled: Boolean(activeSessionId) && quickCreateOpen,
    refetchInterval: (query) => query.state.data?.status === 'connected' ? false : 2000,
  });
  const allSessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  const visible = useMemo(() => allSessions.filter((item) => `${item.name} ${item.phoneNumber}`.toLowerCase().includes(query.toLowerCase()) && (status === 'All statuses' || item.status === status)), [allSessions, query, status]);
  const rows = visible.map((item) => ({ ...item, tenant: tenant.name, apiAccess: item.apiAccess ? 'Enabled' : 'Disabled', messagesToday: item.messagesToday.toLocaleString(), lastConnectedAt: new Date(item.lastConnectedAt).toLocaleString() }));
  const createMutation = useMutation({
    mutationFn: backendSessionService.createSession,
    onSuccess: (session) => {
      setActiveSessionId(session.id);
      setFormError('');
      void sessionsQuery.refetch();
    },
    onError: (error) => {
      sessionCreatedRef.current = false;
      setFormError(error instanceof Error ? error.message : 'Could not create session.');
    },
  });
  const deleteMutation = useMutation({
    mutationFn: backendSessionService.deleteSession,
    onSuccess: async (_result, sessionId) => {
      setDeleteTarget(null);
      queryClient.removeQueries({ queryKey: ['session-qr', sessionId] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['backend-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-messages'] }),
      ]);
    },
  });
  const sessionActionMutation = useMutation({
    mutationFn: ({ sessionId, action }: { sessionId: string; action: 'restart' | 'disconnect' }) => (
      action === 'restart' ? backendSessionService.reconnect(sessionId) : backendSessionService.disconnect(sessionId)
    ),
    onSuccess: async (_result, variables) => {
      setActionNotice(variables.action === 'restart' ? 'Session restart started.' : 'Session disconnected.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['backend-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] }),
      ]);
    },
  });
  const resetQrFlow = () => {
    setActiveSessionId('');
    sessionCreatedRef.current = false;
    setFormError('');
  };
  const openQuickCreate = () => {
    resetQrFlow();
    setQuickCreateOpen(true);
  };
  const closeQuickCreate = () => {
    setQuickCreateOpen(false);
    setFormError('');
  };
  const updateForm = (key: keyof typeof form, value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }));
    resetQrFlow();
  };
  const refreshQr = () => {
    if (activeSessionId) void backendSessionService.reconnect(activeSessionId).then(() => qrQuery.refetch());
  };

  useEffect(() => {
    const name = form.name.trim();
    if (!quickCreateOpen || !name || sessionCreatedRef.current || createMutation.isPending) return undefined;

    const timer = window.setTimeout(() => {
      sessionCreatedRef.current = true;
      createMutation.mutate({ name, apiAccess: form.apiAccess });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [createMutation, form.apiAccess, form.name, quickCreateOpen]);

  useEffect(() => {
    if (qrQuery.data?.status !== 'connected') return;
    const connectedName = form.name.trim();
    const timer = window.setTimeout(() => {
      setCreatedName(connectedName);
      setForm({ name: '', apiAccess: true });
      setQuickCreateOpen(false);
      resetQrFlow();
      void sessionsQuery.refetch();
      window.setTimeout(() => setCreatedName(''), 3200);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [form.name, qrQuery.data?.status, sessionsQuery]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const expiresAt = qrQuery.data?.expiresAt ? new Date(qrQuery.data.expiresAt).getTime() : 0;
  const seconds = expiresAt && now ? Math.max(Math.ceil((expiresAt - now) / 1000), 0) : 60;
  const panelStatus = qrQuery.data?.status === 'connected' ? 'connected' : qrQuery.data?.qrImage ? 'ready' : 'scanning';

  return (
    <>
      <PageHeader title="WhatsApp Sessions" actions={<Button size="sm" renderIcon={Add} onClick={openQuickCreate}>Connect New Session</Button>} />
      <div className="page-content surface sessions-page">
        <DataTableToolbar value={query} onChange={setQuery} placeholder="Search sessions"><Dropdown id="session-status-filter" size="lg" titleText="Filter by status" label="Filter by status" hideLabel items={['All statuses', 'connected', 'connecting', 'qr_required', 'disconnected', 'failed']} selectedItem={status} onChange={({ selectedItem }) => selectedItem && setStatus(selectedItem)} /></DataTableToolbar>
        {createdName && <InlineNotification className="inline-success" lowContrast kind="success" title="Session created" subtitle={`${createdName} is connected.`} onClose={() => setCreatedName('')} />}
        {sessionsQuery.isLoading ? <LoadingSkeleton /> : sessionsQuery.isError ? <ErrorState onRetry={() => void sessionsQuery.refetch()} /> : visible.length === 0 ? <EmptyState title="No sessions found" description="Change your filters or connect a new WhatsApp session." actionLabel="Connect session" onAction={openQuickCreate} /> : <>
          <div className="desktop-table">
            <DataTable rows={rows} headers={headers} size="sm">
              {({ rows: tableRows, headers: tableHeaders, getHeaderProps, getRowProps, getTableProps }) => <TableContainer><Table {...getTableProps()}><TableHead><TableRow>{tableHeaders.map((header) => <TableHeader {...getHeaderProps({ header })} key={header.key}>{header.header}</TableHeader>)}</TableRow></TableHead><TableBody>{tableRows.map((row) => {
                const original = visible.find((item) => item.id === row.id)!;
                return <TableRow {...getRowProps({ row })} key={row.id}>{row.cells.map((cell) => <TableCell key={cell.id}>{cell.info.header === 'name' ? <div className="session-name"><span className="session-glyph"><QrCode size={18} /></span><strong>{String(cell.value)}</strong></div> : cell.info.header === 'status' ? <StatusTag status={String(cell.value)} /> : cell.info.header === 'actions' ? <OverflowMenu size="sm" flipped aria-label={`Actions for ${original.name}`}><OverflowMenuItem itemText="Open Session" onClick={() => navigate(`/sessions/${original.id}`)} /><OverflowMenuItem itemText="Restart Session" disabled={sessionActionMutation.isPending || deleteMutation.isPending} onClick={() => { sessionActionMutation.reset(); sessionActionMutation.mutate({ sessionId: original.id, action: 'restart' }); }} /><OverflowMenuItem itemText="Disconnect" disabled={original.status === 'disconnected' || sessionActionMutation.isPending || deleteMutation.isPending} onClick={() => { sessionActionMutation.reset(); sessionActionMutation.mutate({ sessionId: original.id, action: 'disconnect' }); }} /><OverflowMenuItem isDelete itemText="Delete" disabled={sessionActionMutation.isPending || deleteMutation.isPending} onClick={() => { deleteMutation.reset(); setDeleteTarget({ id: original.id, name: original.name }); }} /></OverflowMenu> : String(cell.value ?? '')}</TableCell>)}</TableRow>;
              })}</TableBody></Table></TableContainer>}
            </DataTable>
          </div>
          <div className="mobile-record-list">{visible.map((item) => <article key={item.id}><header><div className="session-name"><span className="session-glyph"><QrCode size={18} /></span><strong>{item.name}</strong></div><StatusTag status={item.status} /></header><dl><div><dt>Number</dt><dd>{item.phoneNumber}</dd></div><div><dt>Messages today</dt><dd>{item.messagesToday}</dd></div><div><dt>API access</dt><dd>{item.apiAccess ? 'Enabled' : 'Disabled'}</dd></div></dl><div><Button size="sm" kind="ghost" onClick={() => navigate(`/sessions/${item.id}`)}>Open</Button><Button size="sm" kind="ghost" disabled={sessionActionMutation.isPending} onClick={() => sessionActionMutation.mutate({ sessionId: item.id, action: 'restart' })}>Restart</Button><Button size="sm" kind="ghost" disabled={item.status === 'disconnected' || sessionActionMutation.isPending} onClick={() => sessionActionMutation.mutate({ sessionId: item.id, action: 'disconnect' })}>Disconnect</Button><Button size="sm" kind="danger--ghost" disabled={sessionActionMutation.isPending || deleteMutation.isPending} onClick={() => { deleteMutation.reset(); setDeleteTarget({ id: item.id, name: item.name }); }}>Delete</Button></div></article>)}</div>
        </>}
      </div>
      <SidePanelForm open={quickCreateOpen} title="Create session" busy={createMutation.isPending} hideFooter onClose={closeQuickCreate} onSubmit={() => undefined}>
        {formError && <InlineNotification lowContrast hideCloseButton kind="error" title={formError} />}
        <TextInput id="quick-session-name" labelText="Session name" placeholder="Main Support" value={form.name} onChange={(event) => updateForm('name', event.target.value)} />
        <Toggle id="quick-session-enabled" labelText="Enabled" labelA="Disabled" labelB="Enabled" toggled={form.apiAccess} onToggle={(value) => updateForm('apiAccess', value)} />
        {form.name.trim() ? <QrConnectionPanel seconds={seconds} status={panelStatus} imageSrc={qrQuery.data?.qrImage} onRefresh={refreshQr} /> : <InlineNotification lowContrast hideCloseButton kind="info" title="Enter a session name to generate the QR." />}
        {(createMutation.isPending || qrQuery.isLoading) && <InlineNotification lowContrast hideCloseButton kind="info" title="Starting WhatsApp session" subtitle="The QR will appear as soon as Baileys receives it from WhatsApp." />}
      </SidePanelForm>
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name ?? 'session'}?`}
        message="This permanently removes the session, its local WhatsApp credentials, and its message history. Synced contacts will remain but will no longer be assigned to this session."
        confirmLabel={deleteMutation.isPending ? 'Deleting' : 'Delete session'}
        danger
        onClose={() => deleteMutation.isPending ? undefined : setDeleteTarget(null)}
        onConfirm={() => deleteTarget && !deleteMutation.isPending && deleteMutation.mutate(deleteTarget.id)}
      />
      {actionNotice && <ToastNotification className="app-toast" kind="success" title={actionNotice} timeout={3_200} onClose={() => setActionNotice('')} />}
      {sessionActionMutation.isError && <ToastNotification className="app-toast" kind="error" title="Session action failed" subtitle={sessionActionMutation.error instanceof Error ? sessionActionMutation.error.message : 'Try again.'} timeout={0} onClose={() => sessionActionMutation.reset()} />}
      {deleteMutation.isError && <ToastNotification className="app-toast" kind="error" title="Session could not be deleted" subtitle={deleteMutation.error instanceof Error ? deleteMutation.error.message : 'Try again.'} timeout={0} onClose={() => deleteMutation.reset()} />}
    </>
  );
}

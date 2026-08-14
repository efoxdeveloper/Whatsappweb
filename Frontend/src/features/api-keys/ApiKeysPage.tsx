import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Button,
  Checkbox,
  ComposedModal,
  DataTable,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  MultiSelect,
  OverflowMenu,
  OverflowMenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TextArea,
  TextInput,
  ToastNotification,
} from '@carbon/react';
import { Add, Copy, Key } from '../../components/common/icons';
import { ConfirmModal, EmptyState, ErrorState, LoadingSkeleton, PageHeader, SidePanelForm, StatusTag } from '../../components/common';
import { backendApiKeyService, backendSessionService } from '../../services/backendApi';
import { useTenantStore } from '../../store/appStore';

const permissions = ['messages.send', 'messages.read', 'contacts.read', 'contacts.write', 'sessions.read', 'sessions.manage', 'webhooks.read', 'webhooks.manage'];
const schema = z.object({
  name: z.string().min(3, 'Enter at least 3 characters'), description: z.string().max(200).optional(),
  allowedSessionIds: z.array(z.string()).min(1, 'Select at least one session'), permissions: z.array(z.string()).min(1, 'Select at least one permission'),
  expiresAt: z.string().optional(), ipRestrictions: z.string().optional(),
});
type KeyForm = z.infer<typeof schema>;

const headers = [
  { key: 'name', header: 'Key Name' }, { key: 'prefix', header: 'Prefix' }, { key: 'allowedSessions', header: 'Allowed Sessions' },
  { key: 'permissionSummary', header: 'Permissions' }, { key: 'createdBy', header: 'Created By' }, { key: 'lastUsedAt', header: 'Last Used' },
  { key: 'expiresAt', header: 'Expiry' }, { key: 'status', header: 'Status' }, { key: 'actions', header: '' },
];

export default function ApiKeysPage() {
  const queryClient = useQueryClient();
  const tenant = useTenantStore((state) => state.currentTenant);
  const [formOpen, setFormOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, control, handleSubmit, reset, formState: { errors } } = useForm<KeyForm>({ resolver: zodResolver(schema), defaultValues: { name: '', description: '', allowedSessionIds: [], permissions: ['messages.send'], expiresAt: '', ipRestrictions: '' } });
  const query = useQuery({ queryKey: ['apiKeys', tenant.id], queryFn: backendApiKeyService.getApiKeys });
  const sessionsQuery = useQuery({ queryKey: ['backend-sessions'], queryFn: backendSessionService.getSessions });
  const mutation = useMutation({
    mutationFn: backendApiKeyService.createApiKey,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setFormOpen(false);
      setSecret(result.secret);
      setError(null);
      reset({ name: '', description: '', allowedSessionIds: [], permissions: ['messages.send'], expiresAt: '', ipRestrictions: '' });
    },
    onError: (saveError) => setError(saveError instanceof Error ? saveError.message : 'API key could not be created.'),
  });
  const revokeMutation = useMutation({
    mutationFn: backendApiKeyService.revokeApiKey,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setRevokeId(null);
      setNotice('API key revoked');
      window.setTimeout(() => setNotice(null), 3000);
    },
    onError: (revokeError) => setError(revokeError instanceof Error ? revokeError.message : 'API key could not be revoked.'),
  });
  const sessionOptions = sessionsQuery.data ?? [];
  const openCreate = () => {
    reset({ name: '', description: '', allowedSessionIds: sessionOptions[0]?.id ? [sessionOptions[0].id] : [], permissions: ['messages.send'], expiresAt: '', ipRestrictions: '' });
    setError(null);
    setFormOpen(true);
  };
  const submit = handleSubmit((values) => mutation.mutate({
    name: values.name,
    description: values.description || undefined,
    allowedSessionIds: values.allowedSessionIds,
    permissions: values.permissions,
    expiresAt: values.expiresAt ? new Date(`${values.expiresAt}T23:59:59.000Z`).toISOString() : undefined,
    ipRestrictions: values.ipRestrictions?.split('\n').map((item) => item.trim()).filter(Boolean),
  }));
  const rows = (query.data ?? []).map((item) => ({ ...item, allowedSessions: item.allowedSessionIds.map((id) => sessionOptions.find((session) => session.id === id)?.name ?? 'Unknown session').join(', ') || '-', permissionSummary: `${item.permissions.slice(0, 2).join(', ')}${item.permissions.length > 2 ? ` +${item.permissions.length - 2}` : ''}`, lastUsedAt: item.lastUsedAt ? new Date(item.lastUsedAt).toLocaleString() : 'Never', expiresAt: item.expiresAt ? new Date(item.expiresAt).toLocaleDateString() : 'Never', actions: '' }));
  const closeSecret = () => { if (confirmed) { setSecret(null); setConfirmed(false); setCopied(false); } };

  return (
    <>
      <PageHeader title="API Keys" actions={<Button size="sm" renderIcon={Add} onClick={openCreate}>Create API Key</Button>} />
      <div className="page-content surface api-keys-page">
        {error && <ToastNotification lowContrast kind="error" title={error} timeout={0} onClose={() => setError(null)} />}
        {query.isLoading ? <LoadingSkeleton /> : query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : rows.length === 0 ? <EmptyState title="No API keys" description="Create a scoped API key to start integrating." actionLabel="Create API key" onAction={openCreate} /> : <div className="desktop-table"><DataTable rows={rows} headers={headers} size="sm">{({ rows: tableRows, headers: tableHeaders, getHeaderProps, getRowProps, getTableProps }) => <TableContainer><Table {...getTableProps()}><TableHead><TableRow>{tableHeaders.map((header) => <TableHeader {...getHeaderProps({ header })} key={header.key}>{header.header}</TableHeader>)}</TableRow></TableHead><TableBody>{tableRows.map((row) => {
          const record = (query.data ?? []).find((item) => item.id === row.id);
          if (!record) return null;
          return <TableRow {...getRowProps({ row })} key={row.id}>{row.cells.map((cell) => <TableCell key={cell.id}>{cell.info.header === 'name' ? <div className="api-key-name"><span><Key size={17} /></span><strong>{String(cell.value)}</strong></div> : cell.info.header === 'prefix' ? <code>{String(cell.value)}••••</code> : cell.info.header === 'status' ? <StatusTag status={String(cell.value)} /> : cell.info.header === 'actions' ? <OverflowMenu size="sm" flipped aria-label={`Actions for ${record.name}`}><OverflowMenuItem itemText="Edit restrictions" disabled /><OverflowMenuItem itemText="View activity" disabled /><OverflowMenuItem isDelete itemText="Revoke key" disabled={record.status === 'inactive'} onClick={() => setRevokeId(record.id)} /></OverflowMenu> : String(cell.value)}</TableCell>)}</TableRow>;
        })}</TableBody></Table></TableContainer>}</DataTable></div>}
        <div className="mobile-record-list">{query.data?.map((item) => <article key={item.id}><header><div className="api-key-name"><span><Key size={17} /></span><strong>{item.name}</strong></div><StatusTag status={item.status} /></header><dl><div><dt>Prefix</dt><dd><code>{item.prefix}••••</code></dd></div><div><dt>Permissions</dt><dd>{item.permissions.length}</dd></div><div><dt>Created by</dt><dd>{item.createdBy}</dd></div></dl><Button kind="danger--ghost" size="sm" disabled={item.status === 'inactive'} onClick={() => setRevokeId(item.id)}>Revoke</Button></article>)}</div>
      </div>

      <SidePanelForm open={formOpen} title="Create API key" description="Scopes and restrictions" submitLabel="Create API key" busy={mutation.isPending} onClose={() => setFormOpen(false)} onSubmit={() => void submit()}>
        <TextInput id="key-name" labelText="Key name" invalid={Boolean(errors.name)} invalidText={errors.name?.message} {...register('name')} />
        <TextArea id="key-description" labelText="Description" {...register('description')} />
        <Controller name="allowedSessionIds" control={control} render={({ field }) => <MultiSelect id="key-sessions" titleText="Allowed sessions" label={sessionsQuery.isLoading ? 'Loading sessions' : 'Select sessions'} items={sessionOptions} itemToString={(item) => item?.name ?? ''} selectedItems={sessionOptions.filter((item) => field.value.includes(item.id))} onChange={({ selectedItems }) => field.onChange((selectedItems ?? []).map((item) => item.id))} invalid={Boolean(errors.allowedSessionIds)} invalidText={errors.allowedSessionIds?.message} />} />
        <fieldset className="permission-fieldset"><legend>Permissions</legend><Controller name="permissions" control={control} render={({ field }) => <div className="permission-grid">{permissions.map((permission) => <Checkbox key={permission} id={`permission-${permission}`} labelText={permission} checked={field.value.includes(permission)} onChange={(_, { checked }) => field.onChange(checked ? [...field.value, permission] : field.value.filter((item) => item !== permission))} />)}</div>} />{errors.permissions && <p className="field-error">{errors.permissions.message}</p>}</fieldset>
        <TextInput id="key-expiry" type="date" labelText="Expiry date (optional)" {...register('expiresAt')} />
        <TextArea id="key-ip" labelText="IP restrictions (optional)" helperText="One IPv4, IPv6 address, or CIDR range per line" {...register('ipRestrictions')} />
      </SidePanelForm>

      <ComposedModal open={Boolean(secret)} preventCloseOnClickOutside size="sm">
        <ModalHeader title="Your API key is ready" label="Shown once" />
        <ModalBody><InlineNotification kind="warning" lowContrast hideCloseButton title="Store this key securely" subtitle="You will not be able to view the complete key after closing this window." /><div className="secret-key"><code>{secret}</code><Button hasIconOnly kind="ghost" renderIcon={Copy} iconDescription="Copy API key" onClick={() => { if (secret) void navigator.clipboard.writeText(secret); setCopied(true); }} /></div>{copied && <p className="copy-confirmation">Copied to clipboard</p>}<Checkbox id="secret-confirm" labelText="I have stored this API key in a secure location" checked={confirmed} onChange={(_, { checked }) => setConfirmed(checked)} /></ModalBody>
        <ModalFooter><Button disabled={!confirmed} onClick={closeSecret}>Close</Button></ModalFooter>
      </ComposedModal>
      <ConfirmModal open={Boolean(revokeId)} title="Revoke API key?" message="Applications using this key will immediately lose access. This cannot be undone." confirmLabel={revokeMutation.isPending ? 'Revoking' : 'Revoke key'} danger onClose={() => setRevokeId(null)} onConfirm={() => revokeId && revokeMutation.mutate(revokeId)} />
      {notice && <ToastNotification className="app-toast" kind="success" title={notice} timeout={3000} onClose={() => setNotice(null)} />}
    </>
  );
}

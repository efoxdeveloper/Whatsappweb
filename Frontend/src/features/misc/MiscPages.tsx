import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Button, Checkbox, Dropdown, InlineNotification, OverflowMenu, OverflowMenuItem, TextArea, TextInput, Toggle, ToastNotification } from '@carbon/react';
import { Add, Copy, DocumentImport, Save, Send, Webhook as WebhookIcon } from '../../components/common/icons';
import { ActivityIcon, ConfirmModal, ContactAvatar, DataTableToolbar, EmptyState, ErrorState, LoadingSkeleton, PageHeader, SidePanelForm, StatusTag } from '../../components/common';
import { activities, apiKeys, teamMembers } from '../../mocks/data';
import { backendContactService, backendMessageService, backendSessionService, backendSettingsService, backendWebhookService } from '../../services/backendApi';
import { activityService } from '../../services/mockApi';
import { useTenantStore } from '../../store/appStore';
import ContactFieldsSettings from '../settings/ContactFieldsSettings';
import type { Message } from '../../types';

const apiLogs = [
  { id: 'log-1', method: 'POST', endpoint: '/v1/messages', key: 'Production messaging', status: 202, latency: '184 ms', time: '2026-07-22T09:49:00.000Z' },
  { id: 'log-2', method: 'GET', endpoint: '/v1/contacts', key: 'CRM contact sync', status: 200, latency: '92 ms', time: '2026-07-22T09:46:00.000Z' },
  { id: 'log-3', method: 'POST', endpoint: '/v1/webhooks/test', key: 'Production messaging', status: 502, latency: '2000 ms', time: '2026-07-22T08:14:00.000Z' },
];

function SurfaceTable({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  return (
    <div className="page-content surface">
      <div className="compact-table-wrap">
        <table className="compact-table">
          <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}

type ImportRow = {
  name: string;
  phoneNumber: string;
  email: string;
  tags: string[];
  error?: string;
};

const sampleCsv = `name,phoneNumber,email,tags
Priya Sharma,9876543210,priya.sharma@example.com,Premium|Morning
Rohan Kapoor,9811022619,rohan.k@example.com,Annual
Meera Iyer,+919840177320,meera.iyer@example.com,Renewal|Yoga
`;

function parseCsvLine(line: string) {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"' && line[index + 1] === '"') {
      current += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeImportedPhone(value: string) {
  const raw = value.trim();
  const digits = raw.replace(/\D/g, '');
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  if (raw.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

function parseContactsCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((header) => header.toLowerCase());
  const nameIndex = headers.indexOf('name');
  const phoneIndex = headers.indexOf('phonenumber');
  const emailIndex = headers.indexOf('email');
  const tagsIndex = headers.indexOf('tags');

  return lines.slice(1).map((line, index): ImportRow => {
    const cells = parseCsvLine(line);
    const name = cells[nameIndex]?.trim() ?? '';
    const phoneNumber = normalizeImportedPhone(cells[phoneIndex] ?? '');
    const email = cells[emailIndex]?.trim() ?? '';
    const tags = (cells[tagsIndex] ?? '').split('|').map((tag) => tag.trim()).filter(Boolean);
    if (nameIndex < 0 || phoneIndex < 0) return { name, phoneNumber: '', email, tags, error: 'CSV must include name and phoneNumber columns' };
    if (!name || name.length < 2) return { name, phoneNumber: phoneNumber ?? '', email, tags, error: `Row ${index + 2}: name is required` };
    if (!phoneNumber) return { name, phoneNumber: cells[phoneIndex] ?? '', email, tags, error: `Row ${index + 2}: phoneNumber is invalid` };
    return { name, phoneNumber, email, tags };
  });
}

export function ScheduledMessagesPage() {
  const [filter, setFilter] = useState('All statuses');
  const [cancelTarget, setCancelTarget] = useState<Message | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['backend-scheduled-messages'], queryFn: backendMessageService.getScheduledMessages, refetchInterval: 30_000 });
  const cancelMutation = useMutation({
    mutationFn: backendMessageService.cancelScheduledMessage,
    onSuccess: async () => {
      setCancelTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['backend-scheduled-messages'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-messages'] }),
      ]);
    },
  });
  const rows = (query.data ?? []).filter((item) => filter === 'All statuses' || item.status === filter);
  const repeatLabel = (item: Message) => item.recurrence === 'daily' ? 'Every day' : item.recurrence === 'weekly' ? 'Every week' : item.recurrence === 'monthly' ? 'Every month' : 'Once';
  return (
    <>
      <PageHeader title="Scheduled Messages" actions={<Button size="sm" renderIcon={Add} onClick={() => navigate('/messages/send')}>Schedule Message</Button>} />
      {query.isLoading ? <div className="page-content surface"><LoadingSkeleton /></div> : query.isError ? <div className="page-content surface"><ErrorState onRetry={() => void query.refetch()} /></div> : (query.data ?? []).length === 0 ? <div className="page-content surface"><EmptyState title="No scheduled messages" description="Scheduled messages will appear here after you create them." actionLabel="Schedule message" onAction={() => navigate('/messages/send')} /></div> : <div className="page-content surface">
        <DataTableToolbar value="" onChange={() => undefined} placeholder="Search scheduled messages">
          <Dropdown id="scheduled-status" size="lg" titleText="Status" label="Filter by status" hideLabel items={['All statuses', 'scheduled', 'processing', 'sent', 'failed', 'cancelled']} selectedItem={filter} onChange={({ selectedItem }) => selectedItem && setFilter(selectedItem)} />
        </DataTableToolbar>
        <div className="compact-table-wrap"><table className="compact-table"><thead><tr><th>Recipient</th><th>Session</th><th>Content</th><th>Repeat</th><th>Next run</th><th>Status</th><th aria-label="Actions" /></tr></thead><tbody>{rows.map((item) => <tr key={item.id}><td><strong>{item.recipientLabel}</strong></td><td>{item.sessionName}</td><td>{item.content}</td><td>{repeatLabel(item)}</td><td>{item.scheduledAt ? new Date(item.scheduledAt).toLocaleString() : '-'}</td><td><StatusTag status={item.status} /></td><td>{item.status === 'scheduled' && <OverflowMenu size="sm" flipped aria-label={`Actions for scheduled message to ${item.recipientLabel}`}><OverflowMenuItem isDelete itemText={item.recurrence && item.recurrence !== 'once' ? 'Cancel recurring schedule' : 'Cancel scheduled message'} onClick={() => { cancelMutation.reset(); setCancelTarget(item); }} /></OverflowMenu>}</td></tr>)}</tbody></table></div>
      </div>}
      <ConfirmModal open={Boolean(cancelTarget)} title={cancelTarget?.recurrence && cancelTarget.recurrence !== 'once' ? 'Cancel recurring schedule?' : 'Cancel scheduled message?'} message={cancelTarget?.recurrence && cancelTarget.recurrence !== 'once' ? 'No future messages will be sent from this schedule. Messages already sent will remain in history.' : 'This message will not be sent.'} confirmLabel={cancelMutation.isPending ? 'Cancelling' : 'Cancel schedule'} danger onClose={() => cancelMutation.isPending ? undefined : setCancelTarget(null)} onConfirm={() => cancelTarget && cancelMutation.mutate(cancelTarget.id)} />
      {cancelMutation.isError && <ToastNotification className="app-toast" kind="error" title="Schedule could not be cancelled" subtitle={cancelMutation.error instanceof Error ? cancelMutation.error.message : 'Try again.'} timeout={0} onClose={() => cancelMutation.reset()} />}
    </>
  );
}

export function MessageHistoryPage() {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const messagesQuery = useQuery({ queryKey: ['backend-messages'], queryFn: backendMessageService.getMessages, refetchInterval: 30_000 });
  const rows = (messagesQuery.data ?? []).filter((item) => `${item.recipientLabel} ${item.sessionName} ${item.type} ${item.content}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <>
      <PageHeader title="Message History" actions={<Button size="sm" renderIcon={Send} onClick={() => navigate('/messages/send')}>Send Message</Button>} />
      {messagesQuery.isLoading ? <div className="page-content surface"><LoadingSkeleton /></div> : messagesQuery.isError ? <div className="page-content surface"><ErrorState onRetry={() => void messagesQuery.refetch()} /></div> : (messagesQuery.data ?? []).length === 0 ? <div className="page-content surface"><EmptyState title="No message history" description="Sent and scheduled messages will appear here." actionLabel="Send message" onAction={() => navigate('/messages/send')} /></div> : <div className="page-content surface">
        <DataTableToolbar value={query} onChange={setQuery} placeholder="Search message history" />
        <div className="compact-table-wrap"><table className="compact-table"><thead><tr><th>Recipient</th><th>Session</th><th>Type</th><th>Time</th><th>Status</th></tr></thead><tbody>{rows.map((item) => <tr key={item.id}><td><strong>{item.recipientLabel}</strong></td><td>{item.sessionName}</td><td>{item.type}</td><td>{new Date(item.sentAt).toLocaleString()}</td><td><StatusTag status={item.status} /></td></tr>)}</tbody></table></div>
      </div>}
    </>
  );
}

export function ImportContactsPage() {
  const queryClient = useQueryClient();
  const sessionsQuery = useQuery({ queryKey: ['backend-sessions'], queryFn: backendSessionService.getSessions });
  const sessions = sessionsQuery.data ?? [];
  const [sessionId, setSessionId] = useState('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const validRows = rows.filter((row) => !row.error);
  const importMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) throw new Error('Select a default session before importing.');
      if (!validRows.length) throw new Error('Upload a CSV with at least one valid contact.');
      let imported = 0;
      const failures: string[] = [];
      for (const row of validRows) {
        try {
          await backendContactService.createContact({ name: row.name, phoneNumber: row.phoneNumber, email: row.email || undefined, sessionId, tags: row.tags });
          imported += 1;
        } catch (importError) {
          failures.push(`${row.name}: ${importError instanceof Error ? importError.message : 'import_failed'}`);
        }
      }
      return { imported, failures };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['backend-contacts'] });
      setNotice(result.failures.length ? `${result.imported} contacts imported. ${result.failures.length} rows failed.` : `${result.imported} contacts imported.`);
    },
    onError: (importError) => setError(importError instanceof Error ? importError.message : 'Contacts could not be imported.'),
  });

  const downloadSample = () => {
    const blob = new Blob([sampleCsv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'contacts-import-sample.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const readFile = async (file?: File) => {
    setError(null);
    setNotice(null);
    if (!file) return;
    setFileName(file.name);
    const parsed = parseContactsCsv(await file.text());
    setRows(parsed);
    if (!parsed.length) setError('CSV is empty or missing data rows.');
  };

  return (
    <>
      <PageHeader title="Import Contacts" actions={<><Button kind="secondary" size="sm" onClick={downloadSample}>Download Sample CSV</Button><Button size="sm" renderIcon={DocumentImport} disabled={importMutation.isPending || !validRows.length} onClick={() => importMutation.mutate()}>{importMutation.isPending ? 'Importing' : 'Start Import'}</Button></>} />
      <div className="page-content surface import-page">
        <div className="form-stack">
          {notice && <InlineNotification lowContrast kind="success" title="Import complete" subtitle={notice} onClose={() => setNotice(null)} />}
          {error && <InlineNotification lowContrast kind="error" title="Import error" subtitle={error} onClose={() => setError(null)} />}
          <Dropdown id="import-session" titleText="Default session" label={sessionsQuery.isLoading ? 'Loading sessions' : 'Select session'} items={sessions} itemToString={(item) => item?.name ?? ''} selectedItem={sessions.find((session) => session.id === sessionId) ?? null} onChange={({ selectedItem }) => setSessionId(selectedItem?.id ?? '')} />
          <TextInput id="import-file" labelText="CSV file" placeholder="Choose a CSV file" value={fileName} readOnly />
          <input className="csv-file-input" type="file" accept=".csv,text/csv" onChange={(event) => void readFile(event.target.files?.[0])} />
          <TextArea id="import-preview" labelText={`Preview (${validRows.length} valid, ${rows.length - validRows.length} invalid)`} rows={10} value={rows.length ? rows.slice(0, 12).map((row) => row.error ? `${row.name || '(missing name)'}, ${row.phoneNumber || '(missing phone)'} - ${row.error}` : `${row.name}, ${row.phoneNumber}, ${row.email || '-'}, ${row.tags.join('|') || '-'}`).join('\n') : sampleCsv} onChange={() => undefined} />
        </div>
      </div>
    </>
  );
}

export function WebhooksPage() {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<string[]>([]);
  const [form, setForm] = useState<{ name: string; endpointUrl: string; events: string[]; status: 'active' | 'inactive' }>({ name: '', endpointUrl: '', events: ['message.delivered', 'message.failed'], status: 'active' });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['backend-webhooks'], queryFn: backendWebhookService.getWebhooks });
  const events = ['message.received', 'message.sent', 'message.delivered', 'message.read', 'message.failed', 'session.connected', 'session.disconnected', 'session.qr_updated'];
  const busy = false;

  const finish = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: ['backend-webhooks'] });
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3000);
  };

  const createMutation = useMutation({
    mutationFn: backendWebhookService.createWebhook,
    onSuccess: async () => {
      setEditorOpen(false);
      await finish('Webhook created');
    },
    onError: (saveError) => setError(saveError instanceof Error ? saveError.message : 'Webhook could not be saved.'),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<typeof form> }) => backendWebhookService.updateWebhook(id, payload),
    onSuccess: async () => {
      setEditorOpen(false);
      await finish('Webhook updated');
    },
    onError: (saveError) => setError(saveError instanceof Error ? saveError.message : 'Webhook could not be saved.'),
  });
  const rotateMutation = useMutation({
    mutationFn: backendWebhookService.rotateSecret,
    onSuccess: async () => finish('Signing secret rotated'),
    onError: (rotateError) => setError(rotateError instanceof Error ? rotateError.message : 'Secret could not be rotated.'),
  });
  const testMutation = useMutation({
    mutationFn: backendWebhookService.testWebhook,
    onSuccess: async (result) => finish(result.delivered ? `Test delivered in ${result.responseTimeMs} ms` : `Test failed with status ${result.statusCode}`),
    onError: async (testError) => {
      await queryClient.invalidateQueries({ queryKey: ['backend-webhooks'] });
      setError(testError instanceof Error ? testError.message : 'Webhook test failed.');
    },
  });
  const deleteMutation = useMutation({
    mutationFn: backendWebhookService.deleteWebhook,
    onSuccess: async () => {
      setDeleteId(null);
      await finish('Webhook deleted');
    },
    onError: (deleteError) => setError(deleteError instanceof Error ? deleteError.message : 'Webhook could not be deleted.'),
  });
  const isBusy = busy || createMutation.isPending || updateMutation.isPending || rotateMutation.isPending || testMutation.isPending || deleteMutation.isPending;

  const openCreate = () => {
    setEditingId(null);
    setForm({ name: '', endpointUrl: '', events: ['message.delivered', 'message.failed'], status: 'active' });
    setError(null);
    setEditorOpen(true);
  };
  const openEdit = (id: string) => {
    const webhook = query.data?.find((item) => item.id === id);
    if (!webhook) return;
    setEditingId(id);
    setForm({ name: webhook.name, endpointUrl: webhook.endpointUrl, events: webhook.events, status: webhook.status });
    setError(null);
    setEditorOpen(true);
  };
  const saveWebhook = () => {
    setError(null);
    if (!form.name.trim()) {
      setError('Webhook name is required.');
      return;
    }
    if (!form.endpointUrl.trim()) {
      setError('Endpoint URL is required.');
      return;
    }
    if (!form.events.length) {
      setError('Select at least one event.');
      return;
    }
    if (editingId) updateMutation.mutate({ id: editingId, payload: form });
    else createMutation.mutate(form);
  };
  const toggleEvent = (eventName: string, checked: boolean) => {
    setForm((value) => ({ ...value, events: checked ? [...value.events, eventName] : value.events.filter((event) => event !== eventName) }));
  };
  const copySecret = async (secret: string) => {
    await navigator.clipboard.writeText(secret);
    setNotice('Signing secret copied');
    window.setTimeout(() => setNotice(null), 2500);
  };
  const toggleSecret = (id: string) => setRevealedSecrets((value) => value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);

  return (
    <>
      <PageHeader title="Webhooks" description="Send message and session events to your own backend." actions={<Button size="sm" renderIcon={WebhookIcon} onClick={openCreate}>Create Webhook</Button>} />
      <div className="page-content surface webhooks-page">
        {error && <InlineNotification lowContrast kind="error" title="Webhook error" subtitle={error} onClose={() => setError(null)} />}
        {query.isLoading ? <LoadingSkeleton /> : query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : (query.data ?? []).length === 0 ? <EmptyState title="No webhooks" description="Create a webhook endpoint to receive delivery and session events." actionLabel="Create webhook" onAction={openCreate} /> : <div className="compact-table-wrap"><table className="compact-table"><thead><tr><th>Name</th><th>Endpoint</th><th>Events</th><th>Signing Secret</th><th>Last Delivery</th><th>Status</th><th></th></tr></thead><tbody>{(query.data ?? []).map((hook) => {
          const secretVisible = revealedSecrets.includes(hook.id);
          return <tr key={hook.id}><td><strong>{hook.name}</strong></td><td><code>{hook.endpointUrl}</code></td><td><span className="webhook-events">{hook.events.slice(0, 2).join(', ')}{hook.events.length > 2 ? ` +${hook.events.length - 2}` : ''}</span></td><td><code>{secretVisible ? hook.signingSecret : `${hook.signingSecret.slice(0, 10)}••••••••`}</code></td><td>{hook.lastDelivery ? <span className={hook.lastDelivery.statusCode >= 200 && hook.lastDelivery.statusCode < 300 ? 'delivery-ok' : 'delivery-failed'}>{hook.lastDelivery.statusCode || 'Failed'} · {hook.lastDelivery.responseTimeMs} ms</span> : 'No deliveries'}</td><td><StatusTag status={hook.status} /></td><td><OverflowMenu size="sm" flipped aria-label={`Actions for ${hook.name}`}><OverflowMenuItem itemText="Edit" onClick={() => openEdit(hook.id)} /><OverflowMenuItem itemText={secretVisible ? 'Hide secret' : 'Reveal secret'} onClick={() => toggleSecret(hook.id)} /><OverflowMenuItem itemText="Copy secret" onClick={() => void copySecret(hook.signingSecret)} /><OverflowMenuItem itemText="Rotate secret" onClick={() => rotateMutation.mutate(hook.id)} /><OverflowMenuItem itemText="Send test event" onClick={() => testMutation.mutate(hook.id)} /><OverflowMenuItem isDelete itemText="Delete" onClick={() => setDeleteId(hook.id)} /></OverflowMenu></td></tr>;
        })}</tbody></table></div>}
      </div>
      <SidePanelForm open={editorOpen} title={editingId ? 'Edit webhook' : 'Create webhook'} description="Endpoint and event subscriptions" submitLabel={editingId ? 'Save webhook' : 'Create webhook'} busy={isBusy} onClose={() => setEditorOpen(false)} onSubmit={saveWebhook}>
        <TextInput id="webhook-name" labelText="Webhook name" value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} />
        <TextInput id="webhook-url" labelText="Endpoint URL" helperText="Use HTTPS in production. Localhost is allowed for development tests." placeholder="https://api.example.com/relaywa/webhook" value={form.endpointUrl} onChange={(event) => setForm((value) => ({ ...value, endpointUrl: event.target.value }))} />
        <Dropdown id="webhook-status" titleText="Status" label="Select status" items={['active', 'inactive']} selectedItem={form.status} onChange={({ selectedItem }) => setForm((value) => ({ ...value, status: (selectedItem ?? 'active') as 'active' | 'inactive' }))} />
        <fieldset className="permission-fieldset"><legend>Events</legend><div className="permission-grid">{events.map((eventName) => <Checkbox key={eventName} id={`webhook-event-${eventName}`} labelText={eventName} checked={form.events.includes(eventName)} onChange={(_, { checked }) => toggleEvent(eventName, checked)} />)}</div></fieldset>
      </SidePanelForm>
      <ConfirmModal open={Boolean(deleteId)} title="Delete webhook?" message="RelayWA will stop sending events to this endpoint immediately." confirmLabel={deleteMutation.isPending ? 'Deleting' : 'Delete webhook'} danger onClose={() => setDeleteId(null)} onConfirm={() => deleteId && deleteMutation.mutate(deleteId)} />
      {notice && <ToastNotification className="app-toast" kind="success" title={notice} timeout={3000} onClose={() => setNotice(null)} />}
    </>
  );
}

export function ApiDocumentationPage() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copySnippet = async (id: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const highlightCode = (code: string) => {
    const pattern = /(curl\b|-X\b|-H\b|-d\b|-F\b|\\$|\bGET\b|\bPOST\b|\bDELETE\b|\bPATCH\b|\bBearer\b|https?:\/\/[^\s"'\\]+|\/api\/v1\/[^\s"'\\]+|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d{3}\b|\btrue\b|\bfalse\b|\bnull\b|[{}[\]:,])/gm;
    return code.split(pattern).filter((part) => part !== '').map((part, index) => {
      let className = '';
      if (/^curl$/.test(part)) className = 'token-command';
      else if (/^-/.test(part)) className = 'token-flag';
      else if (/^(GET|POST|DELETE|PATCH)$/.test(part)) className = 'token-method';
      else if (/^Bearer$/.test(part)) className = 'token-keyword';
      else if (/^(https?:\/\/|\/api\/v1\/)/.test(part)) className = 'token-url';
      else if (/^"/.test(part) && code.slice(code.indexOf(part) + part.length).trimStart().startsWith(':')) className = 'token-property';
      else if (/^["']/.test(part)) className = 'token-string';
      else if (/^\d{3}$/.test(part) || /^(true|false|null)$/.test(part)) className = 'token-value';
      else if (/^[{}[\]:,]$/.test(part)) className = 'token-punctuation';
      else if (/^\\$/.test(part)) className = 'token-continuation';
      return className ? <span className={className} key={`${part}-${index}`}>{part}</span> : part;
    });
  };

  const CodeBlock = ({ id, title, code }: { id: string; title: string; code: string }) => (
    <div className="api-doc-code">
      <header><span>{title}</span><Button kind="ghost" size="sm" renderIcon={Copy} onClick={() => void copySnippet(id, code)}>{copiedId === id ? 'Copied' : 'Copy'}</Button></header>
      <pre>{highlightCode(code)}</pre>
    </div>
  );

    const baseUrl = 'http://localhost:5002/api/v1';
  const signIn = `curl -X POST ${baseUrl}/auth/signin \\
  -H "Content-Type: application/json" \\
  -d '{
    "email": "owner@example.com",
    "password": "your-password"
  }'`;
  const authHeader = `Authorization: Bearer rwa_live_YOUR_API_KEY`;
  const sendText = `curl -X POST ${baseUrl}/messages/send \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer rwa_live_YOUR_API_KEY" \\
  -d '{
    "sessionId": "SESSION_UUID",
    "to": "+919876543210",
    "text": "Hello, your order is ready."
  }'`;
  const scheduleText = `curl -X POST ${baseUrl}/messages/send \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer rwa_live_YOUR_API_KEY" \\
  -d '{
    "sessionId": "SESSION_UUID",
    "to": "+919876543210",
    "text": "Reminder: your appointment is tomorrow.",
    "scheduledAt": "2026-07-25T10:00:00.000Z"
  }'`;
  const uploadAttachment = `curl -X POST ${baseUrl}/messages/send \\
  -H "Authorization: Bearer rwa_live_YOUR_API_KEY" \\
  -F "sessionId=SESSION_UUID" \\
  -F "to=+919876543210" \\
  -F "text=Please check this file." \\
  -F "attachment=@invoice.pdf"`;
  const createContact = `curl -X POST ${baseUrl}/contacts \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer rwa_live_YOUR_API_KEY" \\
  -d '{
    "name": "Priya Sharma",
    "phoneNumber": "+919876543210",
    "email": "priya@example.com",
    "sessionId": "SESSION_UUID",
    "tags": ["customer", "renewal"],
    "customFields": { "plan": "Gold" }
  }'`;
  const createApiKey = `curl -X POST ${baseUrl}/api-keys \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer DASHBOARD_LOGIN_TOKEN" \\
  -d '{
    "name": "CRM integration",
    "allowedSessionIds": ["SESSION_UUID"],
    "permissions": ["messages.send", "contacts.read"],
    "expiresAt": "2027-01-01T00:00:00.000Z",
    "ipRestrictions": ["203.0.113.10"]
  }'`;

  return (
    <>
      <PageHeader title="API Documentation" description="Integration guide for connecting RelayWA to other software using API keys." />
      <div className="page-content api-docs-page">
        <section className="surface detail-panel api-doc-hero">
          <div>
            <p className="api-doc-kicker">Start Here</p>
            <h2>Use API keys from your backend, CRM, website, or automation tool</h2>
            <p>Never put the API key in public frontend JavaScript. Keep it on your server, worker, CRM backend, or automation platform secret store.</p>
          </div>
          <div className="api-doc-base"><span>Base URL</span><code>{baseUrl}</code></div>
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>1. Create an API Key</h2><p>Open Developer &gt; API Keys in the dashboard, create a key, select the allowed WhatsApp sessions, and select only the permissions your software needs.</p></div>
          <CodeBlock id="auth-header" title="Use this header in your software" code={authHeader} />
          <div className="api-doc-note">The full `rwa_live_...` key is shown once. Store it immediately in your app's environment variables or secret manager.</div>
          <CodeBlock id="signin" title="Optional: dashboard-only token for creating keys by API" code={signIn} />
          <CodeBlock id="create-key" title="Dashboard-only: create an API key" code={createApiKey} />
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>2. Find Your Session ID</h2><p>A session is the connected WhatsApp number. You need its `id` before sending messages.</p></div>
          <CodeBlock id="sessions" title="List sessions" code={`curl ${baseUrl}/sessions \\
  -H "Authorization: Bearer rwa_live_YOUR_API_KEY"`} />
          <div className="api-doc-fields"><strong>Use a session only when:</strong><span>`status` is `connected`</span><span>`api_access` is `true`</span></div>
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>3. Send a Text Message</h2><p>This is the most common request. Phone numbers should include the country code.</p></div>
          <CodeBlock id="send-text" title="Send now" code={sendText} />
          <CodeBlock id="send-response" title="Success response" code={`{
  "messageId": "MESSAGE_UUID",
  "status": "sent",
  "recipientJid": "919876543210@s.whatsapp.net",
  "providerMessageId": "..."
}`} />
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>4. Schedule a Message</h2><p>Add `scheduledAt` as a future ISO date. Scheduled messages support text only.</p></div>
          <CodeBlock id="schedule-text" title="Schedule for later" code={scheduleText} />
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>5. Send an Attachment</h2><p>Use multipart form data for images, videos, and documents. Maximum upload size is 15 MB.</p></div>
          <CodeBlock id="attachment" title="Upload file" code={uploadAttachment} />
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>6. Contacts</h2><p>Store customers with phone numbers, tags, and custom fields. You can later use contact data in templates.</p></div>
          <CodeBlock id="create-contact" title="Create contact" code={createContact} />
          <div className="api-doc-endpoints">
            <div><code>GET /contacts</code><span>List contacts</span></div>
            <div><code>POST /contacts</code><span>Create contact</span></div>
            <div><code>DELETE /contacts/:id</code><span>Delete contact</span></div>
            <div><code>POST /contacts/sync-whatsapp</code><span>Import contacts from a connected session</span></div>
          </div>
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>7. Groups</h2><p>Groups let you organize contacts for your own workflows.</p></div>
          <div className="api-doc-endpoints">
            <div><code>GET /groups</code><span>List groups</span></div>
            <div><code>POST /groups</code><span>Create group with `name`, optional `description`, optional `parentId`</span></div>
            <div><code>POST /groups/:id/contacts</code><span>Add contacts using `contactIds`</span></div>
            <div><code>DELETE /groups/:id/contacts/:contactId</code><span>Remove one contact from a group</span></div>
            <div><code>DELETE /groups/:id</code><span>Delete group</span></div>
          </div>
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>8. Required Permissions</h2><p>If a request fails with a scope error, edit or recreate the API key with the matching permission.</p></div>
          <div className="api-doc-endpoints">
            <div><code>sessions.read</code><span>Read session list and session details.</span></div>
            <div><code>sessions.manage</code><span>Read QR, reconnect, disconnect, or create sessions.</span></div>
            <div><code>messages.send</code><span>Send text messages, schedule messages, and upload attachments.</span></div>
            <div><code>messages.read</code><span>Read message history and scheduled messages.</span></div>
            <div><code>contacts.read</code><span>List contacts and groups.</span></div>
            <div><code>contacts.write</code><span>Create/delete contacts and manage groups.</span></div>
          </div>
        </section>

        <section className="surface detail-panel api-doc-section">
          <div className="section-heading"><h2>Common Errors</h2><p>Use these messages to debug failed requests quickly.</p></div>
          <div className="api-doc-errors">
            <div><code>401 missing_token</code><span>Add the `Authorization: Bearer ...` header.</span></div>
            <div><code>401 invalid_api_key</code><span>The key is wrong, revoked, expired, or copied incorrectly.</span></div>
            <div><code>403 api_key_scope_not_allowed</code><span>The key does not have the permission required by this endpoint.</span></div>
            <div><code>403 api_key_session_not_allowed</code><span>The key is not allowed to use the requested WhatsApp session.</span></div>
            <div><code>409 session_not_connected</code><span>Reconnect the WhatsApp session and scan the QR code.</span></div>
            <div><code>403 session_api_access_disabled</code><span>Enable API access for the selected session.</span></div>
            <div><code>400 message_content_required</code><span>Send `text` or upload an `attachment`.</span></div>
            <div><code>400 scheduled_at_must_be_future</code><span>Use a future ISO date for `scheduledAt`.</span></div>
          </div>
        </section>
      </div>
    </>
  );
}

export function ApiLogsPage() {
  return (
    <>
      <PageHeader title="API Logs" />
      <SurfaceTable headers={['Method', 'Endpoint', 'API Key', 'Status', 'Latency', 'Time']}>{apiLogs.map((log) => <tr key={log.id}><td><strong>{log.method}</strong></td><td><code>{log.endpoint}</code></td><td>{log.key}</td><td><StatusTag status={log.status >= 400 ? 'failed' : 'active'} /></td><td>{log.latency}</td><td>{new Date(log.time).toLocaleString()}</td></tr>)}</SurfaceTable>
    </>
  );
}

export function TeamPage() {
  const tenant = useTenantStore((state) => state.currentTenant);
  const rows = teamMembers.filter((member) => member.tenantId === tenant.id);
  return (
    <>
      <PageHeader title="Team & Access" actions={<Button size="sm" renderIcon={Add}>Invite Member</Button>} />
      <SurfaceTable headers={['Member', 'Email', 'Role', 'Sessions', 'Last Active', 'Status']}>{rows.map((member) => <tr key={member.id}><td><span className="contact-cell"><ContactAvatar name={member.name} size="sm" /><strong>{member.name}</strong></span></td><td>{member.email}</td><td>{member.role}</td><td>{member.sessionIds.length}</td><td>{new Date(member.lastActiveAt).toLocaleString()}</td><td><StatusTag status={member.status} /></td></tr>)}</SurfaceTable>
    </>
  );
}

export function ActivityLogsPage() {
  const tenant = useTenantStore((state) => state.currentTenant);
  const query = useQuery({ queryKey: ['activity', tenant.id], queryFn: () => activityService.getActivities(tenant.id) });
  return (
    <>
      <PageHeader title="Activity Logs" />
      {query.isLoading ? <div className="page-content surface"><LoadingSkeleton /></div> : query.isError ? <div className="page-content surface"><ErrorState onRetry={() => void query.refetch()} /></div> : <SurfaceTable headers={['Event', 'Actor', 'Detail', 'Time']}>{(query.data ?? activities).map((item) => <tr key={item.id}><td><span className={`activity-list__icon activity-list__icon--${item.category}`}><ActivityIcon category={item.category} /></span> <strong>{item.action}</strong></td><td>{item.actor}</td><td>{item.detail}</td><td>{new Date(item.createdAt).toLocaleString()}</td></tr>)}</SurfaceTable>}
    </>
  );
}

export function SettingsPage() {
  const tenant = useTenantStore((state) => state.currentTenant);
  const allowedKeys = useMemo(() => apiKeys.filter((key) => key.tenantId === tenant.id && key.status === 'active'), [tenant.id]);
  const settingsQuery = useQuery({ queryKey: ['workspace-settings', tenant.id], queryFn: backendSettingsService.getSettings });
  const [syncContactsOverride, setSyncContactsOverride] = useState<{ tenantId: string; value: boolean } | null>(null);
  const [saved, setSaved] = useState(false);
  const syncContactsEnabled = syncContactsOverride?.tenantId === tenant.id ? syncContactsOverride.value : settingsQuery.data?.syncContactsEnabled ?? false;
  const saveMutation = useMutation({
    mutationFn: () => backendSettingsService.updateSettings({ syncContactsEnabled }),
    onSuccess: async () => {
      await settingsQuery.refetch();
      setSyncContactsOverride(null);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 3_000);
    },
  });
  return (
    <>
      <PageHeader title="Settings" actions={<Button size="sm" renderIcon={Save} disabled={settingsQuery.isLoading || settingsQuery.isError || saveMutation.isPending} onClick={() => saveMutation.mutate()}>{saveMutation.isPending ? 'Saving' : 'Save Changes'}</Button>} />
      <div className="page-content settings-grid">
        {saved && <ToastNotification className="inline-success" lowContrast kind="success" title="Settings saved" timeout={3_000} onClose={() => setSaved(false)} />}
        {(settingsQuery.isError || saveMutation.isError) && <InlineNotification lowContrast hideCloseButton kind="error" title="Settings could not be saved" subtitle={saveMutation.error instanceof Error ? saveMutation.error.message : 'Reload the page and try again.'} />}
        <section className="surface detail-panel"><div className="section-heading"><h2>Workspace</h2></div><div className="form-stack"><TextInput id="workspace-name" labelText="Workspace name" defaultValue={tenant.name} /><Dropdown id="workspace-plan" titleText="Plan" label="Select plan" items={['Starter', 'Growth', 'Scale']} selectedItem={tenant.plan} /></div></section>
        <section className="surface detail-panel"><div className="section-heading"><h2>Messaging</h2></div><div className="form-stack"><Toggle id="delivery-receipts" labelText="Delivery receipts" labelA="Off" labelB="On" defaultToggled /><Toggle id="auto-retry" labelText="Retry failed messages" labelA="Off" labelB="On" defaultToggled /><Dropdown id="default-key" titleText="Default API key" label="Select key" items={allowedKeys} itemToString={(item) => item?.name ?? ''} initialSelectedItem={allowedKeys[0]} /></div></section>
        <section className="surface detail-panel"><div className="section-heading"><div><h2>Contacts</h2><p>Control whether contacts received from connected WhatsApp sessions are saved in this workspace.</p></div></div><div className="form-stack"><Toggle id="sync-whatsapp-contacts" labelText="Sync WhatsApp contacts" labelA="Not allowed" labelB="Allowed" toggled={syncContactsEnabled} disabled={settingsQuery.isLoading || settingsQuery.isError} onToggle={(value) => setSyncContactsOverride({ tenantId: tenant.id, value })} /></div></section>
        <ContactFieldsSettings />
      </div>
    </>
  );
}

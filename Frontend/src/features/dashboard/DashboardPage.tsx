import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, OverflowMenu, OverflowMenuItem } from '@carbon/react';
import {
  Activity as ActivityIconGlyph,
  AppConnectivity,
  ArrowRight,
  Calendar,
  CheckmarkOutline,
  ErrorOutline,
  Send,
  UserMultiple,
} from '../../components/common/icons';
import { useNavigate } from 'react-router-dom';
import { ActivityIcon, ConnectionStatus, ErrorState, LoadingSkeleton, MetricCard, PageHeader } from '../../components/common';
import { backendContactService, backendMessageService, backendSessionService } from '../../services/backendApi';
import type { ActivityLog, Message, WhatsAppSession } from '../../types';

const deliveredStatuses = new Set<Message['status']>(['sent', 'delivered', 'read']);
const failedStatuses = new Set<Message['status']>(['failed', 'cancelled']);
const activeMessageStatuses = new Set<Message['status']>(['queued', 'processing', 'sent', 'delivered', 'read', 'failed', 'cancelled']);

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function isSameDay(value: string | undefined, date: Date) {
  if (!value) return false;
  return startOfDay(new Date(value)).getTime() === startOfDay(date).getTime();
}

function buildChartData(messages: Message[]) {
  const today = startOfDay(new Date());
  const points = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return {
      date,
      day: date.toLocaleDateString([], { weekday: 'short' }),
      sentCount: 0,
      deliveredCount: 0,
      failedCount: 0,
      sent: 0,
      delivered: 0,
      failed: 0,
    };
  });

  for (const message of messages) {
    const point = points.find((item) => isSameDay(message.sentAt, item.date));
    if (!point || !activeMessageStatuses.has(message.status)) continue;
    point.sentCount += 1;
    if (deliveredStatuses.has(message.status)) point.deliveredCount += 1;
    if (failedStatuses.has(message.status)) point.failedCount += 1;
  }

  const max = Math.max(1, ...points.map((point) => Math.max(point.sentCount, point.deliveredCount, point.failedCount)));
  return points.map((point) => ({
    ...point,
    sent: Math.max(point.sentCount ? 6 : 0, Math.round((point.sentCount / max) * 100)),
    delivered: Math.max(point.deliveredCount ? 6 : 0, Math.round((point.deliveredCount / max) * 100)),
    failed: Math.max(point.failedCount ? 6 : 0, Math.round((point.failedCount / max) * 100)),
  }));
}

function buildSessionRows(sessions: WhatsAppSession[], messages: Message[]) {
  const today = new Date();
  return sessions.map((session) => {
    const todaysMessages = messages.filter((message) => message.sessionId === session.id && isSameDay(message.sentAt, today) && activeMessageStatuses.has(message.status));
    return {
      ...session,
      messagesToday: todaysMessages.length,
      failedToday: todaysMessages.filter((message) => failedStatuses.has(message.status)).length,
    };
  });
}

function buildRecentActivity(sessions: WhatsAppSession[], messages: Message[], contactsCount: number): ActivityLog[] {
  const sessionEvents = sessions.slice(0, 4).map((session) => ({
    id: `session-${session.id}`,
    tenantId: session.tenantId,
    actor: 'System',
    action: session.status === 'connected' ? 'Session connected' : session.status === 'qr_required' ? 'QR code required' : 'Session status updated',
    detail: `${session.name} is ${session.status.replace('_', ' ')}`,
    category: 'session' as const,
    createdAt: session.lastConnectedAt,
  }));

  const messageEvents = messages.slice(0, 6).map((message) => ({
    id: `message-${message.id}`,
    tenantId: message.tenantId,
    actor: message.sessionName ?? 'WhatsApp session',
    action: message.status === 'failed' ? 'Message failed' : message.status === 'scheduled' ? 'Message scheduled' : 'Message sent',
    detail: `${message.recipientLabel ?? message.recipientPhone ?? 'Recipient'} - ${message.content}`,
    category: message.status === 'failed' ? 'security' as const : 'message' as const,
    createdAt: message.sentAt,
  }));

  const contactEvent = contactsCount > 0 ? [{
    id: 'contacts-summary',
    tenantId: '',
    actor: 'Workspace',
    action: 'Contacts available',
    detail: `${contactsCount.toLocaleString()} contacts are ready for campaigns and integrations`,
    category: 'contact' as const,
    createdAt: new Date().toISOString(),
  }] : [];

  return [...contactEvent, ...messageEvents, ...sessionEvents]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8);
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const sessionsQuery = useQuery({ queryKey: ['sessions'], queryFn: backendSessionService.getSessions });
  const contactsQuery = useQuery({ queryKey: ['contacts'], queryFn: backendContactService.getContacts });
  const messagesQuery = useQuery({ queryKey: ['messages'], queryFn: backendMessageService.getMessages });
  const scheduledQuery = useQuery({ queryKey: ['messages', 'scheduled'], queryFn: backendMessageService.getScheduledMessages });
  const isLoading = sessionsQuery.isLoading || contactsQuery.isLoading || messagesQuery.isLoading || scheduledQuery.isLoading;

  const sessions = sessionsQuery.data ?? [];
  const messages = messagesQuery.data ?? [];
  const scheduledMessages = scheduledQuery.data ?? [];
  const activeSchedules = scheduledMessages.filter((message) => message.status === 'scheduled' || message.status === 'processing');
  const contacts = contactsQuery.data ?? [];
  const sessionRows = useMemo(() => buildSessionRows(sessions, messages), [sessions, messages]);
  const chartData = useMemo(() => buildChartData(messages), [messages]);
  const recentActivity = useMemo(() => buildRecentActivity(sessions, messages, contacts.length), [sessions, messages, contacts.length]);
  const totalSent = messages.filter((message) => isSameDay(message.sentAt, new Date()) && activeMessageStatuses.has(message.status)).length;
  const totalFailed = messages.filter((message) => isSameDay(message.sentAt, new Date()) && failedStatuses.has(message.status)).length;
  const totalDelivered = messages.filter((message) => isSameDay(message.sentAt, new Date()) && deliveredStatuses.has(message.status)).length;
  const deliveryRate = totalSent ? Math.round((totalDelivered / totalSent) * 1000) / 10 : 0;
  const healthySessions = sessionRows.filter((item) => item.status === 'connected').length;
  const nextScheduled = activeSchedules
    .filter((message) => message.scheduledAt && new Date(message.scheduledAt).getTime() > Date.now())
    .sort((a, b) => new Date(a.scheduledAt ?? 0).getTime() - new Date(b.scheduledAt ?? 0).getTime())[0];
  const scheduledCaption = nextScheduled?.scheduledAt
    ? `Next run ${new Date(nextScheduled.scheduledAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
    : 'No upcoming scheduled messages';

  if (isLoading) return <><PageHeader title="Dashboard" /><LoadingSkeleton rows={8} /></>;
  if (sessionsQuery.isError || contactsQuery.isError || messagesQuery.isError || scheduledQuery.isError) return <ErrorState onRetry={() => void Promise.all([sessionsQuery.refetch(), contactsQuery.refetch(), messagesQuery.refetch(), scheduledQuery.refetch()])} />;

  return (
    <>
      <PageHeader title="Dashboard" actions={<Button size="sm" renderIcon={Send} onClick={() => navigate('/messages/send')}>Send message</Button>} />
      <div className="page-content dashboard-page">
        <section className="metric-grid" aria-label="Account summary">
          <MetricCard label="Active Sessions" value={String(healthySessions)} caption={`${healthySessions} of ${sessionRows.length} sessions connected`} icon={AppConnectivity} tone="green" />
          <MetricCard label="Messages Sent Today" value={totalSent.toLocaleString()} caption={`${messages.length.toLocaleString()} recent messages loaded`} icon={Send} />
          <MetricCard label="Messages Delivered" value={totalDelivered.toLocaleString()} caption={`${deliveryRate}% delivery rate today`} icon={CheckmarkOutline} tone="blue" />
          <MetricCard label="Failed Messages" value={String(totalFailed)} caption={`${totalSent ? Math.round((totalFailed / totalSent) * 1000) / 10 : 0}% of today's messages`} icon={ErrorOutline} tone="red" />
          <MetricCard label="Total Contacts" value={contacts.length.toLocaleString()} caption="Contacts synced in this workspace" icon={UserMultiple} tone="pink" />
          <MetricCard label="Scheduled Messages" value={activeSchedules.length.toLocaleString()} caption={scheduledCaption} icon={Calendar} />
        </section>

        <div className="dashboard-grid">
          <section className="surface session-health">
            <div className="section-heading"><div><h2>Session health</h2><p>Live connection and message health</p></div><Button kind="ghost" size="sm" renderIcon={ArrowRight} onClick={() => navigate('/sessions')}>View all</Button></div>
            <div className="compact-table-wrap">
              <table className="compact-table"><thead><tr><th>Session</th><th>Status</th><th>Sent today</th><th>Failed</th><th aria-label="Actions" /></tr></thead>
                <tbody>{sessionRows.length === 0 ? <tr><td colSpan={5}>No WhatsApp sessions connected yet.</td></tr> : sessionRows.map((session) => <tr key={session.id}><td><strong>{session.name}</strong><span>{session.phoneNumber}</span></td><td><ConnectionStatus status={session.status} /></td><td>{session.messagesToday.toLocaleString()}</td><td className={session.failedToday ? 'text-danger' : ''}>{session.failedToday}</td><td><OverflowMenu size="sm" flipped aria-label={`Actions for ${session.name}`}><OverflowMenuItem itemText="Open session" onClick={() => navigate(`/sessions/${session.id}`)} /><OverflowMenuItem itemText="Send message" onClick={() => navigate('/messages/send')} /><OverflowMenuItem itemText="View history" onClick={() => navigate('/messages/history')} /></OverflowMenu></td></tr>)}</tbody>
              </table>
            </div>
          </section>

          <section className="surface activity-chart">
            <div className="section-heading"><div><h2>Message activity</h2><p>Last seven days</p></div><div className="chart-legend"><span className="sent">Sent</span><span className="delivered">Delivered</span><span className="failed">Failed</span></div></div>
            <div className="bar-chart" role="img" aria-label="Sent, delivered and failed messages for the past seven days">
              <div className="bar-chart__y"><span>{Math.max(...chartData.map((point) => point.sentCount), 1)}</span><span>75%</span><span>50%</span><span>0</span></div>
              <div className="bar-chart__plot">{chartData.map((point) => <div className="bar-chart__group" key={point.day}><div className="bar-cluster"><i className="bar sent" style={{ height: `${point.sent}%` }} title={`${point.sentCount} sent`} /><i className="bar delivered" style={{ height: `${point.delivered}%` }} title={`${point.deliveredCount} delivered`} /><i className="bar failed" style={{ height: `${point.failed}%` }} title={`${point.failedCount} failed`} /></div><span>{point.day}</span></div>)}</div>
            </div>
          </section>
        </div>

        <section className="surface recent-activity">
          <div className="section-heading"><div><h2>Recent activity</h2><p>Events across your workspace</p></div><Button kind="ghost" size="sm" renderIcon={ActivityIconGlyph} onClick={() => navigate('/activity')}>Activity log</Button></div>
          <div className="activity-list">{recentActivity.length === 0 ? <article><span className="activity-list__icon activity-list__icon--message"><ActivityIcon category="message" /></span><div><strong>No activity yet</strong><p>Connect a session, add contacts, or send a message to populate the dashboard.</p></div></article> : recentActivity.map((activity) => <article key={activity.id}><span className={`activity-list__icon activity-list__icon--${activity.category}`}><ActivityIcon category={activity.category} /></span><div><strong>{activity.action}</strong><p>{activity.detail}</p></div><div className="activity-list__meta"><span>{activity.actor}</span><time>{new Date(activity.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div></article>)}</div>
        </section>
      </div>
    </>
  );
}

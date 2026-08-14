import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Button, Dropdown, Search, TextArea, TextInput, ToastNotification } from '@carbon/react';
import {
  ArrowLeft,
  Attachment,
  Edit,
  FaceSatisfied,
  Information,
  Send,
  Template,
  TrashCan,
  UserMultiple,
} from '../../components/common/icons';
import { ConfirmModal, ContactAvatar, EmptyState, ErrorState, LoadingSkeleton, MessageBubble, SidePanelForm } from '../../components/common';
import { backendContactFieldService, backendContactService, backendMessageService, backendSessionService } from '../../services/backendApi';
import { useUiStore } from '../../store/appStore';
import type { Conversation } from '../../types';

const filters = ['All', 'Unread'];

export default function InboxPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { inboxPanel, setInboxPanel } = useUiStore();
  const [selectedId, setSelectedId] = useState('');
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactFieldValues, setContactFieldValues] = useState<Record<string, string>>({});
  const [contactFieldError, setContactFieldError] = useState('');
  const contactFieldsQuery = useQuery({ queryKey: ['contact-field-definitions'], queryFn: backendContactFieldService.getFields });
  const sessionsQuery = useQuery({
    queryKey: ['backend-sessions'],
    queryFn: backendSessionService.getSessions,
    refetchInterval: 4_000,
  });
  const connectedSessionIds = useMemo(
    () => new Set((sessionsQuery.data ?? []).filter((session) => session.status === 'connected').map((session) => session.id)),
    [sessionsQuery.data],
  );
  const conversationsQuery = useQuery({
    queryKey: ['backend-inbox-conversations'],
    queryFn: backendMessageService.getConversations,
    enabled: connectedSessionIds.size > 0,
    refetchInterval: 4_000,
  });
  const conversations = useMemo(
    () => (conversationsQuery.data ?? []).filter((conversation) => connectedSessionIds.has(conversation.sessionId)),
    [connectedSessionIds, conversationsQuery.data],
  );
  const visible = useMemo(() => conversations.filter((item) => (
    `${item.contactName} ${item.phoneNumber} ${item.lastMessage}`.toLowerCase().includes(query.toLowerCase())
      && (filter === 'All' || item.unreadCount > 0)
  )), [conversations, query, filter]);
  const activeConversation = conversations.find((item) => item.id === selectedId) ?? visible[0];
  const participant = activeConversation?.participant ?? activeConversation?.phoneNumber ?? '';
  const unreadTotal = conversations.reduce((total, item) => total + item.unreadCount, 0);
  const messagesQuery = useQuery({
    queryKey: ['backend-inbox-messages', activeConversation?.sessionId, participant],
    queryFn: () => backendMessageService.getConversationMessages(activeConversation!.sessionId, participant),
    enabled: Boolean(activeConversation && participant),
    refetchInterval: 3_000,
  });
  const readMutation = useMutation({
    mutationFn: (conversation: Conversation) => backendMessageService.markConversationRead(
      conversation.sessionId,
      conversation.participant ?? conversation.phoneNumber,
    ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] });
    },
  });
  const sendMutation = useMutation({
    mutationFn: backendMessageService.replyToConversation,
    onSuccess: async () => {
      setDraft('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-messages'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
      ]);
      setNotice(true);
      window.setTimeout(() => setNotice(false), 2_600);
    },
  });
  const renameMutation = useMutation({
    mutationFn: async ({ conversation, name, customFields }: { conversation: Conversation; name: string; customFields: Record<string, string> }) => {
      if (conversation.contactId) return backendContactService.updateContact(conversation.contactId, { name, customFields });
      if (!/^\+\d{8,15}$/.test(conversation.phoneNumber)) throw new Error('A phone number is required before this sender can be saved as a contact.');
      return backendContactService.createContact({
        name,
        phoneNumber: conversation.phoneNumber,
        sessionId: conversation.sessionId,
        tags: [],
        customFields,
      });
    },
    onSuccess: async () => {
      setRenameOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-contacts'] }),
      ]);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (conversation: Conversation) => backendMessageService.deleteConversation(
      conversation.sessionId,
      conversation.participant ?? conversation.phoneNumber,
    ),
    onSuccess: async (_result, conversation) => {
      setDeleteTarget(null);
      setSelectedId('');
      queryClient.removeQueries({ queryKey: ['backend-inbox-messages', conversation.sessionId, conversation.participant ?? conversation.phoneNumber] });
      await queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] });
    },
  });

  const openConversation = (conversation: Conversation) => {
    setSelectedId(conversation.id);
    setInboxPanel('conversation');
    if (conversation.unreadCount > 0) readMutation.mutate(conversation);
  };
  const submit = () => {
    if (!draft.trim() || !activeConversation || !participant) return;
    sendMutation.mutate({ sessionId: activeConversation.sessionId, participant, text: draft.trim() });
  };
  const saveContact = () => {
    if (!activeConversation || contactName.trim().length < 2) return;
    const missing = (contactFieldsQuery.data ?? []).filter((field) => field.required && !contactFieldValues[field.key]?.trim());
    if (missing.length) {
      setContactFieldError(`Complete required field${missing.length === 1 ? '' : 's'}: ${missing.map((field) => field.label).join(', ')}.`);
      return;
    }
    setContactFieldError('');
    renameMutation.mutate({ conversation: activeConversation, name: contactName.trim(), customFields: Object.fromEntries(Object.entries(contactFieldValues).filter(([, value]) => value.trim())) });
  };

  if (sessionsQuery.isError || conversationsQuery.isError) {
    return <ErrorState onRetry={() => void Promise.all([sessionsQuery.refetch(), conversationsQuery.refetch()])} />;
  }
  if (sessionsQuery.isLoading) {
    return <div className="inbox-page inbox-page--unavailable"><div className="inbox-unavailable-card"><LoadingSkeleton rows={4} /></div></div>;
  }
  if (connectedSessionIds.size === 0) {
    return (
      <div className="inbox-page inbox-page--unavailable">
        <div className="inbox-unavailable-card">
          <EmptyState
            title="No WhatsApp session connected"
            description="Connect or reconnect a WhatsApp session to view Inbox conversations. Saved messages remain available when the session comes back online."
            actionLabel="Connect session"
            onAction={() => navigate('/sessions')}
          />
        </div>
      </div>
    );
  }
  return (
    <div className={`inbox-page inbox-page--${inboxPanel}`}>
      <h1 className="sr-only">Inbox</h1>
      <aside className="inbox-list-panel">
        <div className="inbox-panel-title"><div><h2>Inbox</h2><span>{unreadTotal} unread message{unreadTotal === 1 ? '' : 's'}</span></div><Button hasIconOnly kind="ghost" size="sm" renderIcon={UserMultiple} iconDescription="Conversations" /></div>
        <div className="inbox-search"><Search id="conversation-search" labelText="Search conversations" placeholder="Search conversations" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        <div className="conversation-filters" role="tablist" aria-label="Conversation filters">{filters.map((item) => <button role="tab" aria-selected={filter === item} className={filter === item ? 'is-active' : ''} key={item} onClick={() => setFilter(item)}>{item}{item === 'Unread' && unreadTotal > 0 && <span>{unreadTotal}</span>}</button>)}</div>
        <div className="conversation-list">
          {conversationsQuery.isLoading ? <LoadingSkeleton rows={7} /> : visible.length === 0 ? <EmptyState title="No conversations" description={conversations.length ? 'No conversations match your filters.' : 'Incoming WhatsApp messages will appear here.'} /> : visible.map((conversation) => (
            <button className={`conversation-item ${activeConversation?.id === conversation.id ? 'is-active' : ''}`} key={conversation.id} onClick={() => openConversation(conversation)}>
              <ContactAvatar name={conversation.contactName} />
              <div className="conversation-item__content">
                <div><strong>{conversation.contactName}</strong><time>{new Date(conversation.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>
                <p>{conversation.lastMessage}</p>
                <footer><span className="conversation-session"><i />{conversation.sessionName}</span>{['sent', 'delivered', 'read'].includes(conversation.deliveryStatus) && <span className={`delivery delivery--${conversation.deliveryStatus}`}>✓✓</span>}</footer>
              </div>
              {conversation.unreadCount > 0 && <span className="unread-badge">{conversation.unreadCount}</span>}
            </button>
          ))}
        </div>
      </aside>

      <section className="conversation-panel">
        {!activeConversation ? <EmptyState title="Select a conversation" description="Incoming WhatsApp messages will appear here." /> : <>
          <header className="conversation-header"><Button className="inbox-mobile-back" hasIconOnly kind="ghost" size="sm" renderIcon={ArrowLeft} iconDescription="Back to conversations" onClick={() => setInboxPanel('list')} /><ContactAvatar name={activeConversation.contactName} /><div className="conversation-header__identity"><strong>{activeConversation.contactName}</strong><span>{activeConversation.phoneNumber} · {activeConversation.sessionName}</span></div><Button className="inbox-info-button" hasIconOnly kind="ghost" size="sm" renderIcon={Information} iconDescription="Contact details" onClick={() => setInboxPanel('details')} /></header>
          <div className="message-thread">
            {messagesQuery.isLoading ? <LoadingSkeleton /> : messagesQuery.isError ? <ErrorState onRetry={() => void messagesQuery.refetch()} /> : (messagesQuery.data ?? []).length === 0 ? <EmptyState title="No messages" description="No messages were found for this conversation." /> : (messagesQuery.data ?? []).map((message) => <MessageBubble key={message.id} message={message} />)}
          </div>
          <div className="message-composer">
            <div className="composer-tools"><Button hasIconOnly kind="ghost" size="sm" renderIcon={FaceSatisfied} iconDescription="Add emoji" /><Button hasIconOnly kind="ghost" size="sm" renderIcon={Attachment} iconDescription="Attach file" /><Button hasIconOnly kind="ghost" size="sm" renderIcon={Template} iconDescription="Use template" /></div>
            <TextArea id="message-draft" labelText="Message" hideLabel placeholder={`Reply to ${activeConversation.contactName}`} rows={1} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); } }} />
            <Button hasIconOnly size="lg" renderIcon={Send} iconDescription="Send message" disabled={!draft.trim() || sendMutation.isPending} onClick={submit} />
          </div>
        </>}
      </section>

      <aside className="contact-panel">
        <header className="contact-panel__mobile-header"><Button hasIconOnly kind="ghost" size="sm" renderIcon={ArrowLeft} iconDescription="Back to conversation" onClick={() => setInboxPanel('conversation')} /><strong>Contact details</strong></header>
        {activeConversation ? <>
          <div className="contact-profile"><ContactAvatar name={activeConversation.contactName} size="lg" /><h2>{activeConversation.contactName}</h2><span>{activeConversation.phoneNumber}</span><small>{activeConversation.contactEmail ?? 'No email saved'}</small></div>
          <InfoSection title="Contact information"><InfoRow label="Phone" value={activeConversation.phoneNumber} /><InfoRow label="Email" value={activeConversation.contactEmail ?? 'Not set'} /><InfoRow label="Session" value={activeConversation.sessionName ?? 'Unknown'} /></InfoSection>
          <InfoSection title="Tags"><div className="tag-stack">{activeConversation.contactTags?.length ? activeConversation.contactTags.map((tag) => <span key={tag}>{tag}</span>) : <span>None</span>}</div></InfoSection>
          <InfoSection title="Groups">{activeConversation.groupName ?? 'None'}</InfoSection>
          {Object.keys(activeConversation.customFields ?? {}).length > 0 && <InfoSection title="Custom fields">{Object.entries(activeConversation.customFields ?? {}).map(([key, value]) => <InfoRow key={key} label={key} value={value} />)}</InfoSection>}
          <div className="contact-panel__footer">
            <Button kind="ghost" size="sm" renderIcon={Edit} onClick={() => { setContactName(activeConversation.contactName); setContactFieldValues(Object.fromEntries((contactFieldsQuery.data ?? []).map((field) => [field.key, activeConversation.customFields?.[field.key] ?? field.defaultValue ?? '']))); setContactFieldError(''); renameMutation.reset(); setRenameOpen(true); }}>Rename</Button>
            <Button className="contact-panel__delete" kind="ghost" size="sm" renderIcon={TrashCan} disabled={deleteMutation.isPending} title="Delete this Inbox chat" onClick={() => { deleteMutation.reset(); setDeleteTarget(activeConversation); }}>Delete chat</Button>
          </div>
        </> : <EmptyState title="No contact selected" description="Select a conversation to see contact details." />}
      </aside>
      <SidePanelForm open={renameOpen} title={activeConversation?.contactId ? 'Edit contact' : 'Save contact'} description={activeConversation?.contactId ? 'Update the name and template data.' : 'Save this WhatsApp sender as a contact.'} submitLabel={activeConversation?.contactId ? 'Save changes' : 'Save contact'} busy={renameMutation.isPending} onClose={() => setRenameOpen(false)} onSubmit={saveContact}>
        {contactFieldError && <ToastNotification lowContrast kind="error" title={contactFieldError} timeout={0} onClose={() => setContactFieldError('')} />}
        <TextInput id="inbox-contact-name" labelText="Contact name" value={contactName} invalid={contactName.trim().length > 0 && contactName.trim().length < 2} invalidText="Enter at least 2 characters" onChange={(event) => setContactName(event.target.value)} />
        {(contactFieldsQuery.data ?? []).length > 0 && <div className="custom-fields-editor-heading"><strong>Template data</strong><span>Used to fill personalized variables.</span></div>}
        {(contactFieldsQuery.data ?? []).map((field) => field.fieldType === 'boolean' ? <Dropdown key={field.id} id={`inbox-contact-${field.key}`} titleText={`${field.label}${field.required ? ' *' : ''}`} label="Select a value" items={['Not set', 'Yes', 'No']} selectedItem={contactFieldValues[field.key] === 'true' ? 'Yes' : contactFieldValues[field.key] === 'false' ? 'No' : 'Not set'} onChange={({ selectedItem }) => setContactFieldValues((current) => ({ ...current, [field.key]: selectedItem === 'Yes' ? 'true' : selectedItem === 'No' ? 'false' : '' }))} /> : <TextInput key={field.id} id={`inbox-contact-${field.key}`} type={field.fieldType === 'date' ? 'date' : field.fieldType === 'number' ? 'number' : 'text'} labelText={`${field.label}${field.required ? ' *' : ''}`} helperText={`{{${field.key}}}`} value={contactFieldValues[field.key] ?? ''} onChange={(event) => setContactFieldValues((current) => ({ ...current, [field.key]: event.target.value }))} />)}
      </SidePanelForm>
      <ConfirmModal open={Boolean(deleteTarget)} title="Delete this chat?" message="This permanently removes the conversation and its messages from RelayWA. The saved contact will remain." confirmLabel={deleteMutation.isPending ? 'Deleting' : 'Delete chat'} danger onClose={() => deleteMutation.isPending ? undefined : setDeleteTarget(null)} onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)} />
      {notice && <ToastNotification className="app-toast" kind="success" title="Message sent" subtitle={`Sent from ${activeConversation?.sessionName ?? 'WhatsApp'}.`} timeout={2_600} onClose={() => setNotice(false)} />}
      {sendMutation.isError && <ToastNotification className="app-toast" kind="error" title="Message could not be sent" subtitle={sendMutation.error instanceof Error ? sendMutation.error.message : 'Try again.'} timeout={0} onClose={() => sendMutation.reset()} />}
      {(renameMutation.isError || deleteMutation.isError) && <ToastNotification className="app-toast" kind="error" title={deleteMutation.isError ? 'Chat could not be deleted' : 'Contact could not be updated'} subtitle={(renameMutation.error ?? deleteMutation.error) instanceof Error ? (renameMutation.error ?? deleteMutation.error)?.message : 'Try again.'} timeout={0} onClose={() => { renameMutation.reset(); deleteMutation.reset(); }} />}
    </div>
  );
}

function InfoSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="contact-info-section"><h3>{title}</h3>{children}</section>;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return <div className="info-row"><span>{label}</span><strong>{value}</strong></div>;
}

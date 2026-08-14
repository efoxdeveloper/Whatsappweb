import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Button,
  DataTable,
  Dropdown,
  OverflowMenu,
  OverflowMenuItem,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableSelectAll,
  TableSelectRow,
  TextInput,
  ToastNotification,
} from '@carbon/react';
import { Add, Edit, ImportExport, TrashCan } from '../../components/common/icons';
import { ConfirmModal, ContactAvatar, DataTableToolbar, EmptyState, ErrorState, LoadingSkeleton, PageHeader, SidePanelForm, StatusTag } from '../../components/common';
import { groups } from '../../mocks/data';
import { backendContactFieldService, backendContactService, backendSessionService } from '../../services/backendApi';
import type { Contact } from '../../types';

const contactSchema = z.object({
  name: z.string().min(2, 'Enter at least 2 characters'),
  countryCode: z.string().min(1, 'Select a country code'),
  phoneNumber: z.string().regex(/^\d{7,15}$/, 'Enter 7 to 15 digits'),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  sessionId: z.string(),
  groupId: z.string().optional(),
  tags: z.string().optional(),
});
type ContactForm = z.infer<typeof contactSchema>;

const headers = [
  { key: 'name', header: 'Name' }, { key: 'phoneNumber', header: 'WhatsApp Number' }, { key: 'email', header: 'Email' },
  { key: 'groupName', header: 'Group' }, { key: 'tags', header: 'Tags' }, { key: 'lastContactedAt', header: 'Last Contacted' },
  { key: 'status', header: 'Status' }, { key: 'actions', header: '' },
];

const countryCodes = [
  { country: 'India', code: '+91' },
  { country: 'United States', code: '+1' },
  { country: 'United Kingdom', code: '+44' },
  { country: 'United Arab Emirates', code: '+971' },
  { country: 'Singapore', code: '+65' },
];

export default function ContactsPage() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [sessionFilter, setSessionFilter] = useState('All sessions');
  const [groupFilter, setGroupFilter] = useState('All groups');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const contactsQuery = useQuery({ queryKey: ['backend-contacts'], queryFn: backendContactService.getContacts });
  const contactFieldsQuery = useQuery({ queryKey: ['contact-field-definitions'], queryFn: backendContactFieldService.getFields });
  const sessionsQuery = useQuery({ queryKey: ['backend-sessions'], queryFn: backendSessionService.getSessions });
  const sessions = sessionsQuery.data ?? [];
  const connectedSessions = sessions.filter((session) => session.status === 'connected');
  const createMutation = useMutation({
    mutationFn: backendContactService.createContact,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['backend-contacts'] });
      setModalOpen(false);
      setEditingContact(null);
      setCustomFieldValues({});
      setSuccess(true);
      reset();
      window.setTimeout(() => setSuccess(false), 3500);
    },
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof backendContactService.updateContact>[1] }) => backendContactService.updateContact(id, payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['backend-contacts'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] }),
      ]);
      setModalOpen(false);
      setEditingContact(null);
      setCustomFieldValues({});
      setSuccess(true);
      reset();
      window.setTimeout(() => setSuccess(false), 3500);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      await Promise.all(ids.map((id) => backendContactService.deleteContact(id)));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['backend-contacts'] });
      setDeleteIds([]);
    },
  });
  const syncMutation = useMutation({
    mutationFn: backendContactService.syncWhatsAppContacts,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['backend-contacts'] });
      setSyncNotice(result.cached === 0 ? 'No WhatsApp contacts have been received from Baileys yet. Keep the session connected and try again after sync completes.' : `${result.imported} WhatsApp contacts synced.`);
      window.setTimeout(() => setSyncNotice(null), 5000);
    },
    onError: (error) => {
      setPageError(error instanceof Error ? error.message : 'WhatsApp contacts could not be synced.');
    },
  });
  const { register, control, handleSubmit, reset, setValue, formState: { errors } } = useForm<ContactForm>({ resolver: zodResolver(contactSchema), defaultValues: { name: '', countryCode: '+91', phoneNumber: '', email: '', sessionId: '', groupId: '', tags: '' } });
  const visible = useMemo(() => (contactsQuery.data ?? []).filter((contact) => {
    const text = `${contact.name} ${contact.phoneNumber} ${contact.email} ${contact.tags.join(' ')}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (sessionFilter === 'All sessions' || contact.sessionId === sessionFilter) &&
      (groupFilter === 'All groups' || contact.groupIds.includes(groupFilter)) && (statusFilter === 'All statuses' || contact.status === statusFilter);
  }), [contactsQuery.data, query, sessionFilter, groupFilter, statusFilter]);
  const rows = visible.map((contact) => ({ ...contact, email: contact.email ?? '—', tags: contact.tags.join(', '), lastContactedAt: new Date(contact.lastContactedAt).toLocaleString(), actions: '' }));

  const openAdd = () => {
    setEditingContact(null);
    setFormError(null);
    reset({ name: '', countryCode: '+91', phoneNumber: '', email: '', sessionId: connectedSessions[0]?.id ?? '', groupId: '', tags: '' });
    setCustomFieldValues(Object.fromEntries((contactFieldsQuery.data ?? []).map((field) => [field.key, field.defaultValue ?? ''])));
    setModalOpen(true);
  };
  const openEdit = (contact: Contact) => {
    const country = [...countryCodes].sort((a, b) => b.code.length - a.code.length).find((item) => contact.phoneNumber.startsWith(item.code));
    setEditingContact(contact);
    setFormError(null);
    reset({
      name: contact.name,
      countryCode: country?.code ?? '+91',
      phoneNumber: country ? contact.phoneNumber.slice(country.code.length) : contact.phoneNumber.replace(/^\+/, ''),
      email: contact.email ?? '',
      sessionId: contact.sessionId,
      groupId: contact.groupIds[0] ?? '',
      tags: contact.tags.join(', '),
    });
    setCustomFieldValues(Object.fromEntries((contactFieldsQuery.data ?? []).map((field) => [field.key, contact.customFields?.[field.key] ?? field.defaultValue ?? ''])));
    setModalOpen(true);
  };
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const missingRequired = (contactFieldsQuery.data ?? []).filter((field) => field.required && !customFieldValues[field.key]?.trim());
    if (missingRequired.length) {
      setFormError(`Complete required field${missingRequired.length === 1 ? '' : 's'}: ${missingRequired.map((field) => field.label).join(', ')}.`);
      return;
    }
    const customFields = Object.fromEntries(Object.entries(customFieldValues).filter(([, value]) => value.trim() !== ''));
    const tags = values.tags ? values.tags.split(',').map((tag: string) => tag.trim()).filter(Boolean) : [];
    if (editingContact) {
      await updateMutation.mutateAsync({ id: editingContact.id, payload: { name: values.name, email: values.email, sessionId: values.sessionId, tags, customFields } });
      return;
    }
    await createMutation.mutateAsync({
      name: values.name,
      phoneNumber: `${values.countryCode}${values.phoneNumber}`,
      email: values.email || undefined,
      sessionId: values.sessionId,
      tags,
      customFields,
    });
  });
  const syncWhatsAppContacts = () => {
    setPageError(null);
    const selectedSession = sessionFilter !== 'All sessions' ? connectedSessions.find((session) => session.id === sessionFilter) : connectedSessions[0];
    if (!selectedSession) {
      setPageError('Choose a connected WhatsApp session before syncing contacts.');
      return;
    }
    syncMutation.mutate(selectedSession.id);
  };

  return (
    <>
      <PageHeader title="Contacts" actions={<><Button kind="secondary" size="sm" renderIcon={ImportExport} disabled={syncMutation.isPending || connectedSessions.length === 0} onClick={syncWhatsAppContacts}>{syncMutation.isPending ? 'Syncing' : 'Sync WhatsApp'}</Button><Button size="sm" renderIcon={Add} onClick={openAdd}>Add Contact</Button></>} />
      <div className="page-content surface contacts-page">
        {pageError && <ToastNotification lowContrast kind="error" title={pageError} timeout={0} onClose={() => setPageError(null)} />}
        <DataTableToolbar value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder="Search name, number, email or tag">
          <Dropdown id="contact-session-filter" size="lg" titleText="Session" label="Filter by session" hideLabel items={['All sessions', ...sessions.map((item) => item.id)]} itemToString={(item) => sessions.find((session) => session.id === item)?.name ?? item ?? ''} selectedItem={sessionFilter} onChange={({ selectedItem }) => selectedItem && setSessionFilter(selectedItem)} />
          <Dropdown id="contact-group-filter" size="lg" titleText="Group" label="Filter by group" hideLabel items={['All groups', ...groups.map((item) => item.id)]} itemToString={(item) => groups.find((group) => group.id === item)?.name ?? item ?? ''} selectedItem={groupFilter} onChange={({ selectedItem }) => selectedItem && setGroupFilter(selectedItem)} />
          <Dropdown id="contact-status-filter" size="lg" titleText="Status" label="Filter by status" hideLabel items={['All statuses', 'active', 'inactive']} selectedItem={statusFilter} onChange={({ selectedItem }) => selectedItem && setStatusFilter(selectedItem)} />
        </DataTableToolbar>
        {contactsQuery.isLoading ? <LoadingSkeleton /> : contactsQuery.isError ? <ErrorState onRetry={() => void contactsQuery.refetch()} /> : visible.length === 0 ? <EmptyState title="No contacts found" description="Change your filters or add a new contact." actionLabel="Add contact" onAction={openAdd} /> : <>
          <div className="desktop-table"><DataTable rows={rows} headers={headers} isSortable size="sm">
            {({ rows: tableRows, headers: tableHeaders, getHeaderProps, getRowProps, getSelectionProps, getTableProps, selectedRows }) => <><div className={`bulk-toolbar ${selectedRows.length ? 'bulk-toolbar--active' : ''}`}><span>{selectedRows.length} selected</span><Button kind="ghost" size="sm">Add to group</Button><Button kind="danger--ghost" size="sm" renderIcon={TrashCan} disabled={!selectedRows.length} onClick={() => setDeleteIds(selectedRows.map((row) => row.id))}>Delete</Button></div><Table {...getTableProps()}><TableHead><TableRow><TableSelectAll {...getSelectionProps()} />{tableHeaders.map((header) => <TableHeader {...getHeaderProps({ header, isSortable: header.key !== 'actions' })} key={header.key}>{header.header}</TableHeader>)}</TableRow></TableHead><TableBody>{tableRows.map((row) => {
              const contact = visible.find((item) => item.id === row.id)!;
              return <TableRow {...getRowProps({ row })} key={row.id}><TableSelectRow {...getSelectionProps({ row })} />{row.cells.map((cell) => <TableCell key={cell.id}>{cell.info.header === 'Name' ? <div className="contact-cell"><ContactAvatar name={contact.name} size="sm" /><strong>{contact.name}</strong></div> : cell.info.header === 'Tags' ? <div className="tag-stack">{contact.tags.map((tag) => <span key={tag}>{tag}</span>)}</div> : cell.info.header === 'Status' ? <StatusTag status={contact.status} /> : cell.info.header === '' ? <OverflowMenu size="sm" flipped aria-label={`Actions for ${contact.name}`}><OverflowMenuItem itemText="Edit contact" onClick={() => openEdit(contact)} /><OverflowMenuItem itemText="Send message" /><OverflowMenuItem itemText="Add to group" /><OverflowMenuItem isDelete itemText="Delete" onClick={() => setDeleteIds([contact.id])} /></OverflowMenu> : String(cell.value || '—')}</TableCell>)}</TableRow>;
            })}</TableBody></Table></>}
          </DataTable></div>
          <div className="mobile-record-list">{visible.map((contact) => <article key={contact.id}><header><div className="contact-cell"><ContactAvatar name={contact.name} /><div><strong>{contact.name}</strong><span>{contact.phoneNumber}</span></div></div><StatusTag status={contact.status} /></header><dl><div><dt>Group</dt><dd>{contact.groupName ?? 'None'}</dd></div><div><dt>Email</dt><dd>{contact.email ?? '—'}</dd></div></dl><Button size="sm" kind="ghost" renderIcon={Edit} onClick={() => openEdit(contact)}>Edit contact</Button></article>)}</div>
          <Pagination totalItems={visible.length * 6} backwardText="Previous page" forwardText="Next page" page={page} pageSize={25} pageSizes={[10, 25, 50, 100]} itemsPerPageText="Items per page" onChange={({ page: nextPage }) => setPage(nextPage)} />
        </>}
      </div>
      <SidePanelForm open={modalOpen} title={editingContact ? 'Edit contact' : 'Add contact'} description={editingContact ? 'Contact details and template data' : 'New WhatsApp contact'} submitLabel={editingContact ? 'Save changes' : 'Add contact'} busy={createMutation.isPending || updateMutation.isPending} onClose={() => { setModalOpen(false); setEditingContact(null); }} onSubmit={() => void onSubmit()}>
        {formError && <ToastNotification lowContrast kind="error" title={formError} timeout={0} onClose={() => setFormError(null)} />}
        {(createMutation.isError || updateMutation.isError) && <ToastNotification lowContrast kind="error" title={(createMutation.error ?? updateMutation.error) instanceof Error ? (createMutation.error ?? updateMutation.error)?.message : 'Contact could not be saved.'} timeout={0} onClose={() => { createMutation.reset(); updateMutation.reset(); }} />}
        <TextInput id="contact-name" labelText="Full name" invalid={Boolean(errors.name)} invalidText={errors.name?.message} {...register('name')} />
        <div className="form-row">
          <Controller name="countryCode" control={control} render={({ field }) => <Dropdown id="contact-country-code" titleText="Country" label="Select country" items={countryCodes} itemToString={(item) => item ? `${item.country} ${item.code}` : ''} selectedItem={countryCodes.find((item) => item.code === field.value) ?? countryCodes[0]} disabled={Boolean(editingContact)} onChange={({ selectedItem }) => field.onChange(selectedItem?.code ?? '+91')} invalid={Boolean(errors.countryCode)} invalidText={errors.countryCode?.message} />} />
          <TextInput
            id="contact-phone"
            labelText="WhatsApp number"
            placeholder="9876543210"
            maxLength={15}
            invalid={Boolean(errors.phoneNumber)}
            invalidText={errors.phoneNumber?.message}
            disabled={Boolean(editingContact)}
            {...register('phoneNumber')}
            onChange={(event) => setValue('phoneNumber', event.target.value.replace(/\D/g, '').slice(0, 15), { shouldDirty: true, shouldValidate: true })}
          />
        </div>
        <TextInput id="contact-email" type="email" labelText="Email" invalid={Boolean(errors.email)} invalidText={errors.email?.message} {...register('email')} />
        <Controller name="sessionId" control={control} render={({ field }) => <Dropdown id="contact-session" titleText="WhatsApp session" label={sessionsQuery.isLoading ? 'Loading sessions' : 'Select session'} items={sessions} itemToString={(item) => item?.name ?? ''} selectedItem={sessions.find((item) => item.id === field.value) ?? null} onChange={({ selectedItem }) => field.onChange(selectedItem?.id ?? '')} invalid={Boolean(errors.sessionId)} invalidText={errors.sessionId?.message} />} />
        <Controller name="groupId" control={control} render={({ field }) => <Dropdown id="contact-group" titleText="Group (optional)" label="Select group" items={groups} itemToString={(item) => item?.name ?? ''} selectedItem={groups.find((item) => item.id === field.value)} onChange={({ selectedItem }) => field.onChange(selectedItem?.id)} />} />
        <TextInput id="contact-tags" labelText="Tags" helperText="Separate tags with commas" {...register('tags')} />
        {(contactFieldsQuery.data ?? []).length > 0 && <div className="custom-fields-editor-heading"><strong>Template data</strong><span>These values fill personalized message variables.</span></div>}
        {(contactFieldsQuery.data ?? []).map((field) => field.fieldType === 'boolean' ? (
          <Dropdown key={field.id} id={`contact-custom-${field.key}`} titleText={`${field.label}${field.required ? ' *' : ''}`} label="Select a value" items={['Not set', 'Yes', 'No']} selectedItem={customFieldValues[field.key] === 'true' ? 'Yes' : customFieldValues[field.key] === 'false' ? 'No' : 'Not set'} onChange={({ selectedItem }) => setCustomFieldValues((current) => ({ ...current, [field.key]: selectedItem === 'Yes' ? 'true' : selectedItem === 'No' ? 'false' : '' }))} />
        ) : (
          <TextInput key={field.id} id={`contact-custom-${field.key}`} type={field.fieldType === 'date' ? 'date' : field.fieldType === 'number' ? 'number' : 'text'} labelText={`${field.label}${field.required ? ' *' : ''}`} helperText={`Template variable: {{${field.key}}}`} value={customFieldValues[field.key] ?? ''} onChange={(event) => setCustomFieldValues((current) => ({ ...current, [field.key]: event.target.value }))} />
        ))}
      </SidePanelForm>
      <ConfirmModal open={deleteIds.length > 0} title={deleteIds.length > 1 ? 'Delete contacts?' : 'Delete contact?'} message={deleteIds.length > 1 ? `${deleteIds.length} contacts will be removed. Existing message records will stay in history.` : 'This contact will be removed. Existing message records will stay in history.'} confirmLabel={deleteMutation.isPending ? 'Deleting' : 'Delete'} danger onClose={() => deleteMutation.isPending ? undefined : setDeleteIds([])} onConfirm={() => void deleteMutation.mutateAsync(deleteIds)} />
      {syncNotice && <ToastNotification className="app-toast" kind="success" title="WhatsApp sync complete" subtitle={syncNotice} timeout={5000} onClose={() => setSyncNotice(null)} />}
      {success && <ToastNotification className="app-toast" kind="success" title="Contact saved" subtitle="Template data is ready for personalized messaging." timeout={3500} onClose={() => setSuccess(false)} />}
    </>
  );
}

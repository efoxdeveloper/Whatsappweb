import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, ComposedModal, Dropdown, FileUploaderItem, ModalBody, ModalFooter, ModalHeader, MultiSelect, TextArea, TextInput, ToastNotification, Toggle } from '@carbon/react';
import { Attachment, Calendar, Save, Send } from '../../components/common/icons';
import { ConfirmModal, PageHeader, WhatsAppPreview } from '../../components/common';
import { backendContactFieldService, backendContactService, backendGroupService, backendMessageService, backendSessionService, backendTemplateService } from '../../services/backendApi';
import type { Contact, MessageRecurrence } from '../../types';

const repeatOptions: Array<{ value: MessageRecurrence; label: string }> = [
  { value: 'once', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
];

const schema = z.object({
  sessionId: z.string().min(1),
  recipientType: z.enum(['Single Contact', 'Multiple Contacts', 'Contact Group']),
  recipients: z.array(z.string()).min(1, 'Choose at least one recipient'),
  templateId: z.string().optional(),
  content: z.string().max(4096),
  schedule: z.boolean(),
  scheduledAt: z.string().optional(),
  recurrence: z.enum(['once', 'daily', 'weekly', 'monthly']),
});
type MessageForm = z.infer<typeof schema>;
type MissingVariableReview = {
  scheduledAt?: string;
  recurrence: MessageRecurrence;
  contacts: Array<{ contact: Contact; keys: string[] }>;
};

function extractVariables(body: string) {
  return Array.from(new Set([...body.matchAll(/{{\s*([a-zA-Z0-9_]+)\s*}}/g)].map((match) => match[1])));
}

export default function SendMessagePage() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [missingReview, setMissingReview] = useState<MissingVariableReview | null>(null);
  const [variableFallbacks, setVariableFallbacks] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageInputRef = useRef<HTMLTextAreaElement | null>(null);
  const queryClient = useQueryClient();
  const sessionsQuery = useQuery({ queryKey: ['backend-sessions'], queryFn: backendSessionService.getSessions });
  const contactsQuery = useQuery({ queryKey: ['backend-contacts'], queryFn: backendContactService.getContacts });
  const groupsQuery = useQuery({ queryKey: ['backend-groups'], queryFn: backendGroupService.getGroups });
  const templatesQuery = useQuery({ queryKey: ['backend-templates'], queryFn: backendTemplateService.getTemplates });
  const contactFieldsQuery = useQuery({ queryKey: ['contact-field-definitions'], queryFn: backendContactFieldService.getFields });
  const connectedSessions = (sessionsQuery.data ?? []).filter((session) => session.status === 'connected');
  const contacts = contactsQuery.data ?? [];
  const groups = groupsQuery.data ?? [];
  const templates = (templatesQuery.data ?? []).filter((template) => template.status === 'active');
  const templateOptions = [{ id: '', name: 'Custom' }, ...templates];
  const sendMutation = useMutation({ mutationFn: backendMessageService.sendText });
  const { register, control, watch, handleSubmit, setValue, reset, formState: { errors } } = useForm<MessageForm>({
    resolver: zodResolver(schema),
    defaultValues: { sessionId: '', recipientType: 'Single Contact', recipients: [], templateId: '', content: '', schedule: false, scheduledAt: '', recurrence: 'once' },
  });
  const values = watch();
  const contentField = register('content');

  useEffect(() => {
    if (!attachment?.type.startsWith('image/')) {
      setAttachmentPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(attachment);
    setAttachmentPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment]);

  const selectedContacts = () => {
    if (values.recipientType === 'Contact Group') {
      const contactIds = new Set(groups.filter((item) => values.recipients.includes(item.id)).flatMap((group) => group.contactIds));
      return contacts.filter((contact) => contactIds.has(contact.id));
    }
    return contacts.filter((contact) => values.recipients.includes(contact.id));
  };

  const missingKeysForContact = (contact: Contact, templateBody: string, fallbacks: Record<string, string>) => {
    const defaults = Object.fromEntries((contactFieldsQuery.data ?? []).filter((field) => field.defaultValue).map((field) => [field.key, field.defaultValue ?? '']));
    const data: Record<string, string> = { ...defaults, ...(contact.customFields ?? {}), name: contact.name, phone: contact.phoneNumber, email: contact.email ?? '' };
    return extractVariables(templateBody).filter((key) => !String(data[key] ?? '').trim() && !String(fallbacks[key] ?? '').trim());
  };

  const dispatchMessages = async (scheduledAt?: string, variableValues: Record<string, string> = {}, skipIncomplete = false, reviewed = false, recurrence: MessageRecurrence = 'once') => {
    setError(null);
    const chosenContacts = selectedContacts();
    if (!values.sessionId) {
      setError('Choose a connected WhatsApp session.');
      return;
    }
    if (contactsQuery.isError) {
      setError('Contacts could not be loaded.');
      return;
    }
    if (values.recipientType === 'Contact Group' && groupsQuery.isError) {
      setError('Groups could not be loaded.');
      return;
    }
    if (!chosenContacts.length) {
      setError(values.recipientType === 'Contact Group' ? 'The selected group has no contacts.' : 'Choose at least one recipient.');
      return;
    }
    if (!values.content.trim() && !attachment) {
      setError('Enter a message or attach a file.');
      return;
    }
    if (scheduledAt && attachment) {
      setError('Scheduled attachments are not supported yet. Remove the file or send it now.');
      return;
    }
    const selectedTemplate = templates.find((template) => template.id === values.templateId);
    let recipients = chosenContacts;
    if (selectedTemplate) {
      const missing = chosenContacts.map((contact) => ({ contact, keys: missingKeysForContact(contact, selectedTemplate.body, variableValues) })).filter((item) => item.keys.length > 0);
      if (missing.length && !reviewed) {
        setMissingReview({ scheduledAt, recurrence, contacts: missing });
        setVariableFallbacks({});
        return;
      }
      if (missing.length && skipIncomplete) recipients = chosenContacts.filter((contact) => !missing.some((item) => item.contact.id === contact.id));
      else if (missing.length) {
        setError(`Values are still missing for ${missing.map((item) => item.contact.name).join(', ')}.`);
        return;
      }
    }
    if (!recipients.length) {
      setError('No recipients have all required template values.');
      return;
    }
    try {
      await Promise.all(recipients.map((contact) => sendMutation.mutateAsync({ sessionId: values.sessionId, to: contact.phoneNumber, text: values.content, templateId: values.templateId || undefined, scheduledAt, recurrence, attachment, variableValues })));
      await queryClient.invalidateQueries({ queryKey: ['backend-messages'] });
      await queryClient.invalidateQueries({ queryKey: ['backend-scheduled-messages'] });
      await queryClient.invalidateQueries({ queryKey: ['wallet'] });
      setMissingReview(null);
      const repeatLabel = repeatOptions.find((option) => option.value === recurrence)?.label;
      finish(scheduledAt ? (recipients.length > 1 ? `${recipients.length} messages scheduled${recurrence === 'once' ? '' : ` · ${repeatLabel}`}` : `Message scheduled${recurrence === 'once' ? '' : ` · ${repeatLabel}`}`) : (recipients.length > 1 ? `${recipients.length} messages sent` : 'Message sent'));
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Message workflow failed.');
    }
  };

  const submit = handleSubmit(() => {
    if (values.schedule) {
      if (!values.scheduledAt) {
        setError('Choose a schedule date and time.');
        return;
      }
      const scheduledAt = new Date(values.scheduledAt);
      if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        setError('Choose a future schedule date and time.');
        return;
      }
      void dispatchMessages(scheduledAt.toISOString(), {}, false, false, values.recurrence);
      return;
    }
    if (values.recipientType === 'Contact Group') setConfirmOpen(true);
    else void dispatchMessages();
  });

  const finish = (message: string) => {
    setConfirmOpen(false);
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3000);
  };

  const applyTemplate = (templateId?: string) => {
    const template = templates.find((item) => item.id === templateId);
    if (template) setValue('content', template.body);
  };

  const applyFormat = (prefix: string, suffix = prefix) => {
    const input = messageInputRef.current;
    const start = input?.selectionStart ?? values.content.length;
    const end = input?.selectionEnd ?? values.content.length;
    const selected = values.content.slice(start, end) || 'text';
    const nextContent = `${values.content.slice(0, start)}${prefix}${selected}${suffix}${values.content.slice(end)}`;
    setValue('content', nextContent, { shouldDirty: true, shouldValidate: true });
    window.requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const previewRecipient = values.recipientType === 'Contact Group'
    ? groups.find((item) => values.recipients.includes(item.id))?.name
    : contacts.find((item) => values.recipients.includes(item.id))?.name;
  const missingVariableKeys = missingReview ? Array.from(new Set(missingReview.contacts.flatMap((item) => item.keys))) : [];
  const eligibleWithoutFallbacks = missingReview ? selectedContacts().length - missingReview.contacts.length : 0;
  const fallbacksComplete = missingVariableKeys.every((key) => variableFallbacks[key]?.trim());
  const variableLabel = (key: string) => key === 'name' ? 'Contact name' : key === 'phone' ? 'Phone number' : key === 'email' ? 'Email address' : contactFieldsQuery.data?.find((field) => field.key === key)?.label ?? key;
  const variableType = (key: string) => contactFieldsQuery.data?.find((field) => field.key === key)?.fieldType ?? 'text';

  return (
    <>
      <PageHeader title="Send Message" />
      <div className="page-content composer-layout">
        <form className="surface message-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <div className="section-heading"><div><h2>Message details</h2><p>Recipients and content</p></div></div>
          <div className="form-stack">
            {error && <ToastNotification lowContrast kind="error" title={error} timeout={0} onClose={() => setError(null)} />}
            <div className="form-row">
              <Controller name="sessionId" control={control} render={({ field }) => <Dropdown id="send-session" titleText="WhatsApp session" label="Select connected session" items={connectedSessions} itemToString={(item) => item?.name ?? ''} selectedItem={connectedSessions.find((item) => item.id === field.value) ?? null} onChange={({ selectedItem }) => field.onChange(selectedItem?.id ?? '')} />} />
              <Controller name="recipientType" control={control} render={({ field }) => <Dropdown id="recipient-type" titleText="Recipient type" label="Select recipient type" items={['Single Contact', 'Multiple Contacts', 'Contact Group'] as const} selectedItem={field.value} onChange={({ selectedItem }) => { field.onChange(selectedItem ?? 'Single Contact'); setValue('recipients', []); }} />} />
            </div>
            <Controller name="recipients" control={control} render={({ field }) => {
              if (values.recipientType === 'Single Contact') {
                return <Dropdown id="single-recipient" titleText="Contact" label="Choose contact" items={contacts} itemToString={(item) => item ? `${item.name} - ${item.phoneNumber}` : ''} selectedItem={contacts.find((item) => field.value[0] === item.id) ?? null} onChange={({ selectedItem }) => field.onChange(selectedItem ? [selectedItem.id] : [])} invalid={Boolean(errors.recipients)} invalidText={errors.recipients?.message} />;
              }
              if (values.recipientType === 'Contact Group') {
                return <Dropdown id="group-recipient" titleText="Contact group" label={groupsQuery.isLoading ? 'Loading groups' : 'Choose group'} items={groups} itemToString={(item) => item ? `${item.name} (${item.contactIds.length})` : ''} selectedItem={groups.find((item) => field.value[0] === item.id) ?? null} onChange={({ selectedItem }) => field.onChange(selectedItem ? [selectedItem.id] : [])} invalid={Boolean(errors.recipients) || groupsQuery.isError} invalidText={groupsQuery.isError ? 'Groups could not be loaded.' : errors.recipients?.message} />;
              }
              return <MultiSelect id="multi-recipient" titleText="Contacts" label="Choose recipients" items={contacts} itemToString={(item) => item?.name ?? ''} selectedItems={contacts.filter((item) => field.value.includes(item.id))} onChange={({ selectedItems }) => field.onChange((selectedItems ?? []).map((item) => item.id))} invalid={Boolean(errors.recipients)} invalidText={errors.recipients?.message} />;
            }} />
            <Controller name="templateId" control={control} render={({ field }) => <Dropdown id="message-template" titleText="Template" label="Choose template" items={templateOptions} itemToString={(item) => item?.name ?? ''} selectedItem={templateOptions.find((item) => item.id === field.value) ?? templateOptions[0]} onChange={({ selectedItem }) => { field.onChange(selectedItem?.id ?? ''); applyTemplate(selectedItem?.id); }} />} />
            <div className="message-composer-field">
              <TextArea
                id="message-content"
                rows={8}
                labelText="Message content"
                placeholder="Write your WhatsApp message"
                invalid={Boolean(errors.content)}
                invalidText={errors.content?.message}
                {...contentField}
                ref={(node: HTMLTextAreaElement | null) => {
                  contentField.ref(node);
                  messageInputRef.current = node;
                }}
              />
              <div className="message-composer-field__toolbar">
                <button type="button" onClick={() => fileInputRef.current?.click()} aria-label="Attach file"><Attachment size={15} /></button>
                <button type="button" onClick={() => applyFormat('*')} aria-label="Bold"><strong>B</strong></button>
                <button type="button" onClick={() => applyFormat('_')} aria-label="Italic"><em>I</em></button>
                <input ref={fileInputRef} type="file" accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv" onChange={(event) => setAttachment(event.target.files?.[0] ?? null)} />
              </div>
              {attachment && <FileUploaderItem name={attachment.name} status="edit" onDelete={() => setAttachment(null)} />}
            </div>
            <Controller name="schedule" control={control} render={({ field }) => <Toggle id="schedule-message" labelText="Schedule option" labelA="Send now" labelB="Schedule" toggled={field.value} onToggle={field.onChange} />} />
            {values.schedule && <div className="form-row">
              <TextInput id="scheduled-at" type="datetime-local" labelText="First send date and time" {...register('scheduledAt')} />
              <Controller name="recurrence" control={control} render={({ field }) => <Dropdown id="message-recurrence" titleText="Repeat" label="Choose repeat frequency" items={repeatOptions} itemToString={(item) => item?.label ?? ''} selectedItem={repeatOptions.find((option) => option.value === field.value) ?? repeatOptions[0]} onChange={({ selectedItem }) => field.onChange(selectedItem?.value ?? 'once')} />} />
            </div>}
            {values.schedule && values.recurrence !== 'once' && <p className="schedule-repeat-help">The first message will send at the selected time, then repeat {values.recurrence}. You can cancel it from Scheduled Messages.</p>}
          </div>
          <div className="composer-actions"><Button kind="secondary" type="button" onClick={() => { reset(); setAttachment(null); }}>Cancel</Button><Button kind="ghost" type="button" renderIcon={Save} onClick={() => finish('Draft saved')}>Save Draft</Button><Button kind="tertiary" type="button" renderIcon={Calendar} disabled={!values.schedule} onClick={() => void submit()}>Schedule</Button><Button type="submit" renderIcon={Send} disabled={values.schedule || sendMutation.isPending}>{sendMutation.isPending ? 'Sending' : 'Send Now'}</Button></div>
        </form>
        <aside className="preview-panel"><div className="section-heading"><div><h2>Live preview</h2><p>Approximate WhatsApp appearance</p></div></div><div className="preview-panel__body"><WhatsAppPreview recipient={previewRecipient ?? 'Recipient'} content={values.content} attachmentName={attachment?.name} attachmentPreviewUrl={attachmentPreviewUrl} /></div></aside>
      </div>
      <ConfirmModal open={confirmOpen} title="Send to contact group?" message={`This message will be sent to every eligible contact in ${previewRecipient ?? 'the selected group'}. Delivery charges may apply.`} confirmLabel="Send to group" onClose={() => setConfirmOpen(false)} onConfirm={() => { setConfirmOpen(false); void dispatchMessages(); }} />
      <ComposedModal open={Boolean(missingReview)} onClose={() => setMissingReview(null)} size="sm">
        <ModalHeader title="Complete missing template data" label={`${missingReview?.contacts.length ?? 0} contact${missingReview?.contacts.length === 1 ? '' : 's'} need information`} closeModal={() => setMissingReview(null)} />
        <ModalBody>
          <div className="missing-variable-review">
            <p>Enter fallback values for this message only, or skip contacts that do not have complete data.</p>
            <div className="missing-variable-review__contacts">{missingReview?.contacts.slice(0, 5).map((item) => <span key={item.contact.id}><strong>{item.contact.name}</strong> · {item.keys.map(variableLabel).join(', ')}</span>)}{(missingReview?.contacts.length ?? 0) > 5 && <span>+{(missingReview?.contacts.length ?? 0) - 5} more contacts</span>}</div>
            {missingVariableKeys.map((key) => variableType(key) === 'boolean' ? <Dropdown key={key} id={`missing-variable-${key}`} titleText={variableLabel(key)} label="Select fallback" items={['Not set', 'Yes', 'No']} selectedItem={variableFallbacks[key] || 'Not set'} onChange={({ selectedItem }) => setVariableFallbacks((current) => ({ ...current, [key]: selectedItem === 'Not set' ? '' : selectedItem ?? '' }))} /> : <TextInput key={key} id={`missing-variable-${key}`} type={variableType(key) === 'date' ? 'date' : variableType(key) === 'number' ? 'number' : 'text'} labelText={variableLabel(key)} helperText={`Fallback for {{${key}}}`} value={variableFallbacks[key] ?? ''} onChange={(event) => setVariableFallbacks((current) => ({ ...current, [key]: event.target.value }))} />)}
          </div>
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setMissingReview(null)}>Cancel</Button>
          <Button kind="tertiary" disabled={eligibleWithoutFallbacks === 0 || sendMutation.isPending} onClick={() => missingReview && void dispatchMessages(missingReview.scheduledAt, {}, true, true, missingReview.recurrence)}>Skip incomplete ({eligibleWithoutFallbacks})</Button>
          <Button disabled={!fallbacksComplete || sendMutation.isPending} onClick={() => missingReview && void dispatchMessages(missingReview.scheduledAt, variableFallbacks, false, true, missingReview.recurrence)}>{sendMutation.isPending ? 'Sending' : 'Use values and continue'}</Button>
        </ModalFooter>
      </ComposedModal>
      {notice && <ToastNotification className="app-toast" kind="success" title={notice} subtitle="The message workflow completed successfully." timeout={3000} onClose={() => setNotice(null)} />}
    </>
  );
}

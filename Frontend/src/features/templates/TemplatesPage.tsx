import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ComposedModal, DataTable, Dropdown, ModalBody, ModalFooter, ModalHeader, OverflowMenu, OverflowMenuItem, Search, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow, TextArea, TextInput, ToastNotification } from '@carbon/react';
import { Add, Save } from '../../components/common/icons';
import { EmptyState, ErrorState, LoadingSkeleton, PageHeader, StatusTag, WhatsAppPreview } from '../../components/common';
import { backendContactFieldService, backendTemplateService } from '../../services/backendApi';
import type { MessageTemplate } from '../../types';

const headers = [
  { key: 'name', header: 'Template Name' },
  { key: 'category', header: 'Category' },
  { key: 'messageType', header: 'Message Type' },
  { key: 'language', header: 'Language' },
  { key: 'variables', header: 'Variables' },
  { key: 'updatedAt', header: 'Last Updated' },
  { key: 'usageCount', header: 'Usage Count' },
  { key: 'status', header: 'Status' },
  { key: 'actions', header: '' },
];

const categories: MessageTemplate['category'][] = ['General', 'Marketing', 'Transactional', 'Reminder', 'Support'];
const messageTypes: MessageTemplate['messageType'][] = ['Text', 'Image', 'Document', 'Video'];
const languages = ['English', 'Hindi', 'Marathi', 'Gujarati'];

type TemplateForm = {
  name: string;
  category: MessageTemplate['category'];
  messageType: MessageTemplate['messageType'];
  language: string;
  body: string;
  status: MessageTemplate['status'];
};

const emptyForm: TemplateForm = {
  name: '',
  category: 'Reminder',
  messageType: 'Text',
  language: 'English',
  body: '',
  status: 'active',
};

function extractVariables(body: string) {
  return Array.from(new Set([...body.matchAll(/{{\s*([a-zA-Z0-9_]+)\s*}}/g)].map((match) => match[1])));
}

export default function TemplatesPage() {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<MessageTemplate | null>(null);
  const [form, setForm] = useState<TemplateForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [variableQuery, setVariableQuery] = useState('');

  const query = useQuery({ queryKey: ['backend-templates'], queryFn: backendTemplateService.getTemplates });
  const contactFieldsQuery = useQuery({ queryKey: ['contact-field-definitions'], queryFn: backendContactFieldService.getFields });
  const createMutation = useMutation({ mutationFn: backendTemplateService.createTemplate });
  const updateMutation = useMutation({ mutationFn: ({ id, payload }: { id: string; payload: Partial<Omit<MessageTemplate, 'id' | 'tenantId' | 'updatedAt' | 'usageCount'>> }) => backendTemplateService.updateTemplate(id, payload) });
  const deleteMutation = useMutation({ mutationFn: backendTemplateService.deleteTemplate });
  const busy = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending;
  const availableVariables = [
    { key: 'name', label: 'Contact name', example: 'Priya Sharma', source: 'Contact' },
    { key: 'phone', label: 'Phone number', example: '+919876543210', source: 'Contact' },
    { key: 'email', label: 'Email address', example: 'priya@example.com', source: 'Contact' },
    ...(contactFieldsQuery.data ?? []).map((field) => ({ key: field.key, label: field.label, example: field.defaultValue || (field.fieldType === 'date' ? '2026-08-15' : field.fieldType === 'boolean' ? 'Yes' : field.label), source: 'Custom field' })),
  ];
  const detectedVariables = extractVariables(form.body);
  const knownVariableKeys = new Set(availableVariables.map((variable) => variable.key));
  const unknownVariables = detectedVariables.filter((variable) => !knownVariableKeys.has(variable));
  const filteredVariables = availableVariables.filter((variable) => `${variable.label} ${variable.key}`.toLowerCase().includes(variableQuery.toLowerCase()));
  const previewBody = form.body.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (token, key: string) => availableVariables.find((variable) => variable.key === key)?.example ?? token);

  const rows = (query.data ?? []).map((item) => ({
    ...item,
    variables: item.variables.map((value) => `{{${value}}}`).join(', ') || '-',
    updatedAt: new Date(item.updatedAt).toLocaleDateString(),
    usageCount: item.usageCount.toLocaleString(),
    actions: '',
  }));

  const openCreate = () => {
    setEditingTemplate(null);
    setForm(emptyForm);
    setError(null);
    setVariableQuery('');
    setEditorOpen(true);
  };

  const openEdit = (template: MessageTemplate) => {
    setEditingTemplate(template);
    setForm({
      name: template.name,
      category: template.category,
      messageType: template.messageType,
      language: template.language,
      body: template.body,
      status: template.status,
    });
    setError(null);
    setVariableQuery('');
    setEditorOpen(true);
  };

  const finish = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: ['backend-templates'] });
    setEditorOpen(false);
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3000);
  };

  const saveTemplate = async (status: MessageTemplate['status'] = form.status) => {
    setError(null);
    const payload = { ...form, status, variables: extractVariables(form.body) };
    if (!payload.name.trim()) {
      setError('Template name is required.');
      return;
    }
    if (!payload.body.trim()) {
      setError('Message content is required.');
      return;
    }
    if (unknownVariables.length) {
      setError(`Create or remove unknown variable${unknownVariables.length === 1 ? '' : 's'}: ${unknownVariables.join(', ')}.`);
      return;
    }
    try {
      if (editingTemplate) {
        await updateMutation.mutateAsync({ id: editingTemplate.id, payload });
        await finish('Template updated');
      } else {
        await createMutation.mutateAsync(payload);
        await finish('Template created');
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Template could not be saved.');
    }
  };

  const archiveTemplate = async (template: MessageTemplate) => {
    try {
      await updateMutation.mutateAsync({ id: template.id, payload: { status: 'archived' } });
      await finish('Template archived');
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : 'Template could not be archived.');
    }
  };

  const deleteTemplate = async (template: MessageTemplate) => {
    try {
      await deleteMutation.mutateAsync(template.id);
      await finish('Template deleted');
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Template could not be deleted.');
    }
  };

  const duplicateTemplate = (template: MessageTemplate) => {
    setEditingTemplate(null);
    setForm({
      name: `${template.name} copy`,
      category: template.category,
      messageType: template.messageType,
      language: template.language,
      body: template.body,
      status: 'draft',
    });
    setEditorOpen(true);
  };

  const insertVariable = (variable: string) => setForm((value) => ({ ...value, body: `${value.body}${value.body.endsWith(' ') || value.body.endsWith('\n') || !value.body ? '' : ' '}{{${variable}}}` }));

  return <>
    <PageHeader title="Message Templates" actions={<Button size="sm" renderIcon={Add} onClick={openCreate}>Create Template</Button>} />
    <div className="page-content surface templates-page">
      {query.isLoading ? <LoadingSkeleton /> : query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : rows.length === 0 ? <EmptyState title="No templates" description="Create your first reusable message template." actionLabel="Create template" onAction={openCreate} /> : <div className="desktop-table"><DataTable rows={rows} headers={headers} size="sm">{({ rows: tableRows, headers: tableHeaders, getHeaderProps, getRowProps, getTableProps }) => <TableContainer><Table {...getTableProps()}><TableHead><TableRow>{tableHeaders.map((header) => <TableHeader {...getHeaderProps({ header })} key={header.key}>{header.header}</TableHeader>)}</TableRow></TableHead><TableBody>{tableRows.map((row) => {
        const template = query.data?.find((item) => item.id === row.id);
        return <TableRow {...getRowProps({ row })} key={row.id}>{row.cells.map((cell) => <TableCell key={cell.id}>{cell.info.header === 'name' ? <strong>{String(cell.value)}</strong> : cell.info.header === 'status' ? <StatusTag status={String(cell.value)} /> : cell.info.header === 'actions' && template ? <OverflowMenu size="sm" flipped><OverflowMenuItem itemText="Edit" onClick={() => openEdit(template)} /><OverflowMenuItem itemText="Duplicate" onClick={() => duplicateTemplate(template)} /><OverflowMenuItem itemText="Archive" onClick={() => void archiveTemplate(template)} /><OverflowMenuItem isDelete itemText="Delete" onClick={() => void deleteTemplate(template)} /></OverflowMenu> : String(cell.value)}</TableCell>)}</TableRow>;
      })}</TableBody></Table></TableContainer>}</DataTable></div>}
    </div>
    <ComposedModal open={editorOpen} onClose={() => setEditorOpen(false)} size="lg" className="template-editor">
      <ModalHeader title={editingTemplate ? 'Edit template' : 'Create template'} label="Reusable message" closeModal={() => setEditorOpen(false)} />
      <ModalBody>
        <div className="template-editor__grid">
          <div className="form-stack">
            {error && <ToastNotification lowContrast kind="error" title={error} timeout={0} onClose={() => setError(null)} />}
            <TextInput id="template-name" labelText="Template name" value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} />
            <div className="form-row">
              <Dropdown id="template-category" titleText="Category" label="Choose category" items={categories} selectedItem={form.category} onChange={({ selectedItem }) => setForm((value) => ({ ...value, category: selectedItem ?? 'General' }))} />
              <Dropdown id="template-type" titleText="Message type" label="Choose type" items={messageTypes} selectedItem={form.messageType} onChange={({ selectedItem }) => setForm((value) => ({ ...value, messageType: selectedItem ?? 'Text' }))} />
            </div>
            <Dropdown id="template-language" titleText="Language" label="Choose language" items={languages} selectedItem={form.language} onChange={({ selectedItem }) => setForm((value) => ({ ...value, language: selectedItem ?? 'English' }))} />
            <TextArea id="template-body" rows={11} labelText="Message content" value={form.body} onChange={(event) => setForm((value) => ({ ...value, body: event.target.value }))} />
            <div className="variable-library">
              <div><strong>Insert variable</strong><span>Choose contact data to personalize this message.</span></div>
              <Search id="template-variable-search" size="sm" labelText="Search variables" placeholder="Search variables" value={variableQuery} onChange={(event) => setVariableQuery(event.target.value)} />
              <div className="variable-library__items">{filteredVariables.length ? filteredVariables.map((variable) => <button type="button" key={variable.key} title={`${variable.label} · ${variable.source}`} onClick={() => insertVariable(variable.key)}><span>{variable.label}</span><code>{`{{${variable.key}}}`}</code></button>) : <span className="variable-library__empty">No matching fields. Add one in Settings → Template data fields.</span>}</div>
              {detectedVariables.length > 0 && <div className="variable-library__detected"><span>{detectedVariables.length} variable{detectedVariables.length === 1 ? '' : 's'} in this message</span>{detectedVariables.map((variable) => <code className={unknownVariables.includes(variable) ? 'is-unknown' : ''} key={variable}>{`{{${variable}}}`}</code>)}</div>}
              {unknownVariables.length > 0 && <p className="field-error">Unknown variable{unknownVariables.length === 1 ? '' : 's'}: {unknownVariables.join(', ')}. Add the field in Settings or remove it.</p>}
            </div>
          </div>
          <div><WhatsAppPreview recipient="Priya Sharma" content={previewBody} /></div>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={() => setEditorOpen(false)}>Cancel</Button>
        <Button kind="tertiary" renderIcon={Save} disabled={busy} onClick={() => void saveTemplate('draft')}>Save Draft</Button>
        <Button renderIcon={Save} disabled={busy} onClick={() => void saveTemplate('active')}>{busy ? 'Saving' : 'Save template'}</Button>
      </ModalFooter>
    </ComposedModal>
    {notice && <ToastNotification className="app-toast" kind="success" title={notice} timeout={3000} onClose={() => setNotice(null)} />}
  </>;
}

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Dropdown, TextInput, ToastNotification, Toggle } from '@carbon/react';
import { Add, Edit, TrashCan } from '../../components/common/icons';
import { ConfirmModal, LoadingSkeleton, SidePanelForm } from '../../components/common';
import { backendContactFieldService } from '../../services/backendApi';
import type { ContactFieldDefinition } from '../../types';

type FieldForm = {
  key: string;
  label: string;
  fieldType: ContactFieldDefinition['fieldType'];
  required: boolean;
  defaultValue: string;
};

const emptyForm: FieldForm = { key: '', label: '', fieldType: 'text', required: false, defaultValue: '' };
const fieldTypes: Array<{ id: ContactFieldDefinition['fieldType']; label: string }> = [
  { id: 'text', label: 'Text' },
  { id: 'number', label: 'Number' },
  { id: 'date', label: 'Date' },
  { id: 'boolean', label: 'Yes / No' },
];
const builtIns = [
  { key: 'name', label: 'Contact name' },
  { key: 'phone', label: 'Phone number' },
  { key: 'email', label: 'Email address' },
];

function toKey(label: string) {
  return label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^[^a-z]+/, '');
}

export default function ContactFieldsSettings() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['contact-field-definitions'], queryFn: backendContactFieldService.getFields });
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ContactFieldDefinition | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContactFieldDefinition | null>(null);
  const [form, setForm] = useState<FieldForm>(emptyForm);
  const [error, setError] = useState('');

  const saveMutation = useMutation({
    mutationFn: async () => editing
      ? backendContactFieldService.updateField(editing.id, form)
      : backendContactFieldService.createField(form),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['contact-field-definitions'] });
      setEditorOpen(false);
      setEditing(null);
      setForm(emptyForm);
    },
    onError: (saveError) => setError(saveError instanceof Error ? saveError.message : 'Field could not be saved.'),
  });
  const deleteMutation = useMutation({
    mutationFn: backendContactFieldService.deleteField,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['contact-field-definitions'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-contacts'] }),
        queryClient.invalidateQueries({ queryKey: ['backend-inbox-conversations'] }),
      ]);
      setDeleteTarget(null);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setError('');
    setEditorOpen(true);
  };
  const openEdit = (field: ContactFieldDefinition) => {
    setEditing(field);
    setForm({ key: field.key, label: field.label, fieldType: field.fieldType, required: field.required, defaultValue: field.defaultValue ?? '' });
    setError('');
    setEditorOpen(true);
  };
  const save = () => {
    setError('');
    if (form.label.trim().length < 2) return setError('Enter a field label.');
    if (!/^[a-z][a-z0-9_]+$/.test(form.key)) return setError('The variable key must start with a letter and use lowercase letters, numbers, or underscores.');
    saveMutation.mutate();
  };

  return (
    <>
      <section className="surface detail-panel contact-fields-settings">
        <div className="section-heading">
          <div><h2>Template data fields</h2><p>Create information that can be stored on contacts and inserted into personalized messages.</p></div>
          <Button size="sm" kind="tertiary" renderIcon={Add} onClick={openCreate}>Add field</Button>
        </div>
        <div className="contact-fields-builtins">
          <span>Always available</span>
          {builtIns.map((field) => <code key={field.key} title={field.label}>{`{{${field.key}}}`}</code>)}
        </div>
        {query.isLoading ? <LoadingSkeleton rows={3} /> : query.isError ? <ToastNotification lowContrast kind="error" title="Contact fields could not be loaded" timeout={0} onClose={() => undefined} /> : (query.data ?? []).length === 0 ? (
          <div className="contact-fields-empty"><strong>No custom fields yet</strong><span>Add fields such as Expiry date, Branch name, or Order number.</span></div>
        ) : (
          <div className="contact-fields-list">{query.data?.map((field) => (
            <article key={field.id}>
              <div><strong>{field.label}</strong><code>{`{{${field.key}}}`}</code></div>
              <span>{fieldTypes.find((type) => type.id === field.fieldType)?.label}{field.required ? ' · Required' : ''}{field.defaultValue ? ` · Default: ${field.defaultValue}` : ''}</span>
              <div><Button hasIconOnly kind="ghost" size="sm" renderIcon={Edit} iconDescription={`Edit ${field.label}`} onClick={() => openEdit(field)} /><Button hasIconOnly kind="ghost" size="sm" renderIcon={TrashCan} iconDescription={`Delete ${field.label}`} onClick={() => setDeleteTarget(field)} /></div>
            </article>
          ))}</div>
        )}
      </section>

      <SidePanelForm open={editorOpen} title={editing ? 'Edit contact field' : 'Add contact field'} description="Available in contacts and message templates" submitLabel={editing ? 'Save field' : 'Add field'} busy={saveMutation.isPending} onClose={() => setEditorOpen(false)} onSubmit={save}>
        {error && <ToastNotification lowContrast kind="error" title={error} timeout={0} onClose={() => setError('')} />}
        <TextInput id="contact-field-label" labelText="Field label" placeholder="Expiry date" value={form.label} onChange={(event) => setForm((current) => ({ ...current, label: event.target.value, key: editing ? current.key : toKey(event.target.value) }))} />
        <TextInput id="contact-field-key" labelText="Template variable" helperText={editing ? 'The variable key cannot be changed after creation.' : 'Generated from the label; you can adjust it before saving.'} value={form.key} disabled={Boolean(editing)} onChange={(event) => setForm((current) => ({ ...current, key: toKey(event.target.value) }))} />
        <Dropdown id="contact-field-type" titleText="Value type" label="Choose a type" items={fieldTypes} itemToString={(item) => item?.label ?? ''} selectedItem={fieldTypes.find((type) => type.id === form.fieldType)} onChange={({ selectedItem }) => selectedItem && setForm((current) => ({ ...current, fieldType: selectedItem.id, defaultValue: '' }))} />
        {form.fieldType === 'boolean' ? <Dropdown id="contact-field-default-boolean" titleText="Default value (optional)" label="No default" items={['No default', 'Yes', 'No']} selectedItem={form.defaultValue === 'true' ? 'Yes' : form.defaultValue === 'false' ? 'No' : 'No default'} onChange={({ selectedItem }) => setForm((current) => ({ ...current, defaultValue: selectedItem === 'Yes' ? 'true' : selectedItem === 'No' ? 'false' : '' }))} /> : <TextInput id="contact-field-default" type={form.fieldType === 'date' ? 'date' : form.fieldType === 'number' ? 'number' : 'text'} labelText="Default value (optional)" helperText="Used when a contact has no value for this field." value={form.defaultValue} onChange={(event) => setForm((current) => ({ ...current, defaultValue: event.target.value }))} />}
        <Toggle id="contact-field-required" labelText="Required for contacts" labelA="Optional" labelB="Required" toggled={form.required} onToggle={(required) => setForm((current) => ({ ...current, required }))} />
      </SidePanelForm>
      <ConfirmModal open={Boolean(deleteTarget)} title={`Delete ${deleteTarget?.label ?? 'field'}?`} message="This removes the field and its saved value from every contact. Templates using this variable must be updated manually." confirmLabel={deleteMutation.isPending ? 'Deleting' : 'Delete field'} danger onClose={() => deleteMutation.isPending ? undefined : setDeleteTarget(null)} onConfirm={() => deleteTarget && !deleteMutation.isPending && deleteMutation.mutate(deleteTarget.id)} />
      {deleteMutation.isError && <ToastNotification className="app-toast" kind="error" title="Field could not be deleted" subtitle={deleteMutation.error instanceof Error ? deleteMutation.error.message : 'Try again.'} timeout={0} onClose={() => deleteMutation.reset()} />}
    </>
  );
}

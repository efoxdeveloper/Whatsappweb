import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, ComposedModal, Dropdown, ModalBody, ModalFooter, ModalHeader, OverflowMenu, OverflowMenuItem, Search, TextArea, TextInput, ToastNotification } from '@carbon/react';
import { Add, ChevronDown, ChevronRight, Group, TrashCan, UserFollow } from '../../components/common/icons';
import { ConfirmModal, ContactAvatar, EmptyState, ErrorState, LoadingSkeleton, PageHeader } from '../../components/common';
import { backendContactService, backendGroupService } from '../../services/backendApi';

export default function GroupsPage() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [expanded, setExpanded] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [addContactsOpen, setAddContactsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDescription, setNewGroupDescription] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [pickedContactIds, setPickedContactIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const groupsQuery = useQuery({ queryKey: ['backend-groups'], queryFn: backendGroupService.getGroups });
  const contactsQuery = useQuery({ queryKey: ['backend-contacts'], queryFn: backendContactService.getContacts });
  const groupList = useMemo(() => groupsQuery.data ?? [], [groupsQuery.data]);
  const selected = groupList.find((group) => group.id === selectedId) ?? groupList[0];
  const assigned = (contactsQuery.data ?? []).filter((contact) => selected?.contactIds.includes(contact.id));
  const roots = useMemo(() => groupList.filter((group) => !group.parentId && group.name.toLowerCase().includes(query.toLowerCase()) || !group.parentId && groupList.some((child) => child.parentId === group.id && child.name.toLowerCase().includes(query.toLowerCase()))), [groupList, query]);
  const toggle = (id: string) => setExpanded((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]);
  const refreshGroups = async () => {
    await queryClient.invalidateQueries({ queryKey: ['backend-groups'] });
  };
  const createMutation = useMutation({
    mutationFn: backendGroupService.createGroup,
    onSuccess: async (group) => {
      await refreshGroups();
      setSelectedId(group.id);
      if (group.parentId) setExpanded((items) => items.includes(group.parentId!) ? items : [...items, group.parentId!]);
      setCreateOpen(false);
      setNewGroupName('');
      setNewGroupDescription('');
      setNewParentId('');
      setNotice('Group created');
      window.setTimeout(() => setNotice(null), 3000);
    },
    onError: (error) => setPageError(error instanceof Error ? error.message : 'Group could not be created.'),
  });
  const addContactsMutation = useMutation({
    mutationFn: ({ groupId, contactIds }: { groupId: string; contactIds: string[] }) => backendGroupService.addContacts(groupId, contactIds),
    onSuccess: async () => {
      await refreshGroups();
      setPickedContactIds([]);
      setAddContactsOpen(false);
    },
  });
  const removeContactMutation = useMutation({
    mutationFn: ({ groupId, contactId }: { groupId: string; contactId: string }) => backendGroupService.removeContact(groupId, contactId),
    onSuccess: refreshGroups,
  });
  const deleteMutation = useMutation({
    mutationFn: backendGroupService.deleteGroup,
    onSuccess: async () => {
      await refreshGroups();
      setSelectedId('');
      setDeleteOpen(false);
    },
  });
  const createGroup = () => {
    setPageError(null);
    createMutation.mutate({ name: newGroupName, description: newGroupDescription, parentId: newParentId || undefined });
  };
  const togglePickedContact = (contactId: string) => {
    setPickedContactIds((ids) => ids.includes(contactId) ? ids.filter((id) => id !== contactId) : [...ids, contactId]);
  };

  if (groupsQuery.isLoading || contactsQuery.isLoading) return <><PageHeader title="Groups" /><LoadingSkeleton /></>;
  if (groupsQuery.isError || contactsQuery.isError) return <ErrorState onRetry={() => void Promise.all([groupsQuery.refetch(), contactsQuery.refetch()])} />;
  return (
    <>
      <PageHeader title="Groups" actions={<Button size="sm" renderIcon={Add} onClick={() => setCreateOpen(true)}>Create group</Button>} />
      <div className="page-content groups-layout">
        {pageError && <ToastNotification lowContrast kind="error" title={pageError} timeout={0} onClose={() => setPageError(null)} />}
        <aside className="surface group-tree-panel">
          <Search id="group-search" labelText="Search groups" placeholder="Search groups" value={query} onChange={(event) => setQuery(event.target.value)} />
          <div className="group-tree">{roots.map((root) => {
            const children = groupList.filter((group) => group.parentId === root.id && group.name.toLowerCase().includes(query.toLowerCase()));
            return <div key={root.id}><div className={`group-tree__row ${selected?.id === root.id ? 'is-selected' : ''}`}><button className="tree-toggle" aria-label={`${expanded.includes(root.id) ? 'Collapse' : 'Expand'} ${root.name}`} onClick={() => toggle(root.id)}>{expanded.includes(root.id) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button><button className="tree-select" onClick={() => setSelectedId(root.id)}><Group size={16} /><span>{root.name}</span><small>{root.contactIds.length}</small></button><OverflowMenu size="sm" flipped aria-label={`Actions for ${root.name}`}><OverflowMenuItem itemText="Add subgroup" onClick={() => { setNewParentId(root.id); setCreateOpen(true); }} /><OverflowMenuItem itemText="Rename" /><OverflowMenuItem isDelete itemText="Delete" onClick={() => { setSelectedId(root.id); setDeleteOpen(true); }} /></OverflowMenu></div>{expanded.includes(root.id) && <div className="group-tree__children">{children.map((child) => <div className={`group-tree__row ${selected?.id === child.id ? 'is-selected' : ''}`} key={child.id}><span className="tree-spacer" /><button className="tree-select" onClick={() => setSelectedId(child.id)}><span>{child.name}</span><small>{child.contactIds.length}</small></button><OverflowMenu size="sm" flipped aria-label={`Actions for ${child.name}`}><OverflowMenuItem itemText="Rename" /><OverflowMenuItem isDelete itemText="Delete" onClick={() => { setSelectedId(child.id); setDeleteOpen(true); }} /></OverflowMenu></div>)}</div>}</div>;
          })}</div>
        </aside>
        <section className="surface group-details">
          {!selected ? <EmptyState title="Select a group" description="Choose a group to view its contacts and configuration." /> : <>
            <header className="group-details__header"><div><span className="group-details__icon"><Group size={22} /></span><div><h2>{selected.name}</h2><p>{selected.description}</p></div></div><div><Button kind="secondary" size="sm">Rename</Button><Button kind="danger--tertiary" size="sm" renderIcon={TrashCan} onClick={() => setDeleteOpen(true)}>Delete</Button></div></header>
            <dl className="group-summary"><div><dt>Contacts</dt><dd>{selected.contactIds.length}</dd></div><div><dt>Parent group</dt><dd>{groupList.find((item) => item.id === selected.parentId)?.name ?? 'Top level'}</dd></div><div><dt>Last updated</dt><dd>Today, 10:32 AM</dd></div></dl>
            <div className="section-heading"><div><h2>Assigned contacts</h2><p>{assigned.length} contacts in this group</p></div><Button kind="tertiary" size="sm" renderIcon={UserFollow} onClick={() => setAddContactsOpen(true)}>Add contacts</Button></div>
            <div className="assigned-contacts">{assigned.length ? assigned.map((contact) => <article key={contact.id}><ContactAvatar name={contact.name} /><div><strong>{contact.name}</strong><span>{contact.phoneNumber}</span></div><Button hasIconOnly kind="ghost" size="sm" renderIcon={TrashCan} iconDescription={`Remove ${contact.name}`} onClick={() => removeContactMutation.mutate({ groupId: selected.id, contactId: contact.id })} /></article>) : <EmptyState title="No contacts assigned" description="Add contacts to make this group available for messaging." actionLabel="Add contacts" onAction={() => setAddContactsOpen(true)} />}</div>
          </>}
        </section>
      </div>
      <ComposedModal open={createOpen} onClose={() => setCreateOpen(false)} size="sm"><ModalHeader title="Create group" closeModal={() => setCreateOpen(false)} /><ModalBody><div className="form-stack"><TextInput id="new-group-name" labelText="Group name" value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} /><TextArea id="new-group-description" labelText="Description" value={newGroupDescription} onChange={(event) => setNewGroupDescription(event.target.value)} /><Dropdown id="new-group-parent" titleText="Parent group (optional)" label="Top level" items={[{ id: '', name: 'Top level' }, ...groupList]} itemToString={(item) => item?.name ?? ''} selectedItem={[{ id: '', name: 'Top level' }, ...groupList].find((group) => group.id === newParentId) ?? { id: '', name: 'Top level' }} onChange={({ selectedItem }) => setNewParentId(selectedItem?.id ?? '')} /></div></ModalBody><ModalFooter><Button kind="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button><Button disabled={createMutation.isPending || newGroupName.trim().length < 2} onClick={createGroup}>{createMutation.isPending ? 'Creating' : 'Create group'}</Button></ModalFooter></ComposedModal>
      <ComposedModal open={addContactsOpen} onClose={() => setAddContactsOpen(false)} size="sm"><ModalHeader title={`Add contacts to ${selected?.name ?? 'group'}`} closeModal={() => setAddContactsOpen(false)} /><ModalBody><Search id="add-contact-search" labelText="Search contacts" placeholder="Search contacts" /><div className="contact-picker">{(contactsQuery.data ?? []).filter((contact) => !selected?.contactIds.includes(contact.id)).map((contact) => <label key={contact.id}><Checkbox id={`pick-${contact.id}`} labelText="" hideLabel checked={pickedContactIds.includes(contact.id)} onChange={() => togglePickedContact(contact.id)} /><ContactAvatar name={contact.name} size="sm" /><span><strong>{contact.name}</strong><small>{contact.phoneNumber}</small></span></label>)}</div></ModalBody><ModalFooter><Button kind="secondary" onClick={() => setAddContactsOpen(false)}>Cancel</Button><Button disabled={!selected || !pickedContactIds.length || addContactsMutation.isPending} onClick={() => selected && addContactsMutation.mutate({ groupId: selected.id, contactIds: pickedContactIds })}>Add contacts</Button></ModalFooter></ComposedModal>
      <ConfirmModal open={deleteOpen} title={`Delete ${selected?.name ?? 'group'}?`} message="The contacts will not be deleted, but this group and its subgroup relationship will be removed." confirmLabel={deleteMutation.isPending ? 'Deleting' : 'Delete group'} danger onClose={() => deleteMutation.isPending ? undefined : setDeleteOpen(false)} onConfirm={() => selected && deleteMutation.mutate(selected.id)} />
      {notice && <ToastNotification className="app-toast" kind="success" title={notice} timeout={3000} onClose={() => setNotice(null)} />}
    </>
  );
}

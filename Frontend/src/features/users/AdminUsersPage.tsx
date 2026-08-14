import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { Button, Dropdown, OverflowMenu, OverflowMenuItem, Search, TextInput, ToastNotification, Toggle } from '@carbon/react';
import { Add, CheckmarkFilled, Key, UserMultiple, WarningFilled } from '../../components/common/icons';
import { EmptyState, ErrorState, LoadingSkeleton, MetricCard, PageHeader, SidePanelForm, StatusTag } from '../../components/common';
import { backendAdminUserService } from '../../services/backendApi';
import { useAuthStore } from '../../store/appStore';
import type { PlatformUser } from '../../types';
import { formatUsd } from '../wallet/format';

const roles: Array<'owner' | 'admin' | 'manager' | 'agent' | 'viewer'> = ['owner', 'admin', 'manager', 'agent', 'viewer'];
const statuses: Array<'All statuses' | 'active' | 'inactive'> = ['All statuses', 'active', 'inactive'];

function roleLabel(role: string) {
  return role === 'owner' ? 'Tenant Owner' : role.charAt(0).toUpperCase() + role.slice(1);
}

export default function AdminUsersPage() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<(typeof statuses)[number]>('All statuses');
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<PlatformUser | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<PlatformUser | null>(null);
  const [notice, setNotice] = useState('');
  const [createForm, setCreateForm] = useState({ name: '', email: '', password: '', role: 'agent', workspaceId: '', workspaceName: '' });
  const [editForm, setEditForm] = useState({ name: '', role: 'agent', status: 'active' as 'active' | 'inactive', isPlatformAdmin: false });
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const usersQuery = useQuery({ queryKey: ['admin-users'], queryFn: backendAdminUserService.getUsers, enabled: currentUser?.isPlatformAdmin === true, refetchInterval: 20_000 });

  const refreshUsers = () => queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  const createMutation = useMutation({
    mutationFn: backendAdminUserService.createUser,
    onSuccess: async () => {
      setCreateOpen(false);
      await refreshUsers();
      setNotice('User created successfully.');
    },
  });
  const updateMutation = useMutation({
    mutationFn: ({ userId, changes }: { userId: string; changes: { name?: string; role?: string; status?: 'active' | 'inactive'; isPlatformAdmin?: boolean } }) => backendAdminUserService.updateUser(userId, changes),
    onSuccess: async () => {
      setEditTarget(null);
      await refreshUsers();
      setNotice('User updated successfully.');
    },
  });
  const passwordMutation = useMutation({
    mutationFn: ({ userId, password }: { userId: string; password: string }) => backendAdminUserService.resetPassword(userId, password),
    onSuccess: () => {
      setPasswordTarget(null);
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Temporary password saved.');
    },
  });

  const users = useMemo(() => (usersQuery.data?.users ?? []).filter((user) => {
    const matchesSearch = `${user.name} ${user.email} ${user.workspaceName} ${user.role}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (statusFilter === 'All statuses' || user.status === statusFilter);
  }), [search, statusFilter, usersQuery.data?.users]);

  if (!currentUser?.isPlatformAdmin) return <Navigate to="/dashboard" replace />;
  if (usersQuery.isLoading) return <><PageHeader title="User Management" /><LoadingSkeleton rows={8} /></>;
  if (usersQuery.isError || !usersQuery.data) return <ErrorState onRetry={() => void usersQuery.refetch()} />;

  const allUsers = usersQuery.data.users;
  const activeUsers = allUsers.filter((user) => user.status === 'active').length;
  const adminUsers = allUsers.filter((user) => user.isPlatformAdmin).length;
  const workspaceOptions = [{ id: 'new', name: 'Create new workspace', userCount: 0 }, ...usersQuery.data.workspaces];
  const selectedWorkspace = workspaceOptions.find((workspace) => workspace.id === createForm.workspaceId) ?? workspaceOptions[0];
  const createValid = createForm.name.trim().length >= 2
    && /^\S+@\S+\.\S+$/.test(createForm.email)
    && createForm.password.length >= 8
    && (selectedWorkspace.id !== 'new' || createForm.workspaceName.trim().length >= 2);
  const passwordValid = newPassword.length >= 8 && newPassword === confirmPassword;

  const openCreate = () => {
    createMutation.reset();
    setCreateForm({ name: '', email: '', password: '', role: 'agent', workspaceId: usersQuery.data.workspaces[0]?.id ?? 'new', workspaceName: '' });
    setCreateOpen(true);
  };
  const openEdit = (user: PlatformUser) => {
    updateMutation.reset();
    setEditForm({ name: user.name, role: user.role, status: user.status, isPlatformAdmin: user.isPlatformAdmin });
    setEditTarget(user);
  };
  const openPassword = (user: PlatformUser) => {
    passwordMutation.reset();
    setNewPassword('');
    setConfirmPassword('');
    setPasswordTarget(user);
  };

  return (
    <>
      <PageHeader title="User Management" actions={<Button size="sm" renderIcon={Add} onClick={openCreate}>Add user</Button>} />
      <div className="page-content admin-users-page">
        <section className="admin-users-summary">
          <MetricCard label="Registered users" value={allUsers.length.toLocaleString()} caption={`${usersQuery.data.workspaces.length} workspaces`} icon={UserMultiple} />
          <MetricCard label="Active users" value={activeUsers.toLocaleString()} caption={`${allUsers.length - activeUsers} suspended`} icon={CheckmarkFilled} tone="green" />
          <MetricCard label="Platform admins" value={adminUsers.toLocaleString()} caption="Global administration access" icon={Key} tone="blue" />
        </section>
        <section className="surface admin-users-card">
          <div className="section-heading"><div><h2>Platform users</h2><p>Create accounts, assign workspaces and roles, suspend access, or reset passwords.</p></div></div>
          <div className="admin-users-toolbar"><Search id="admin-user-search" labelText="Search users" placeholder="Search name, email, workspace, or role" value={search} onChange={(event) => setSearch(event.target.value)} /><Dropdown id="admin-user-status" titleText="Status" label="Filter by status" hideLabel items={statuses} selectedItem={statusFilter} onChange={({ selectedItem }) => selectedItem && setStatusFilter(selectedItem)} /></div>
          {users.length === 0 ? <EmptyState title="No users found" description="No registered users match the current search and status filter." /> : <div className="compact-table-wrap"><table className="compact-table admin-users-table"><thead><tr><th>User</th><th>Workspace</th><th>Role</th><th>Usage</th><th>Wallet</th><th>Last login</th><th>Status</th><th aria-label="Actions" /></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><span>{user.email}</span>{user.isPlatformAdmin && <small className="admin-users-platform-badge">Platform admin</small>}</td><td>{user.workspaceName}</td><td>{roleLabel(user.role)}</td><td className="admin-users-usage"><span>{user.sessionCount} sessions</span><small>{user.messageCount} messages</small></td><td>{formatUsd(user.walletBalanceUsd)}</td><td>{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}</td><td><StatusTag status={user.status} /></td><td><OverflowMenu size="sm" flipped aria-label={`Manage ${user.name}`}><OverflowMenuItem itemText="Edit user" onClick={() => openEdit(user)} /><OverflowMenuItem itemText="Reset password" onClick={() => openPassword(user)} /><OverflowMenuItem isDelete={user.status === 'active'} disabled={user.id === currentUser.id || updateMutation.isPending} itemText={user.status === 'active' ? 'Suspend user' : 'Activate user'} onClick={() => updateMutation.mutate({ userId: user.id, changes: { status: user.status === 'active' ? 'inactive' : 'active' } })} /></OverflowMenu></td></tr>)}</tbody></table></div>}
        </section>
      </div>

      <SidePanelForm open={createOpen} title="Add platform user" description="Create a login in an existing workspace or start a new workspace." submitLabel={createMutation.isPending ? 'Creating' : 'Create user'} busy={createMutation.isPending} onClose={() => setCreateOpen(false)} onSubmit={() => createValid && createMutation.mutate({ name: createForm.name.trim(), email: createForm.email.trim(), password: createForm.password, role: createForm.role, ...(selectedWorkspace.id === 'new' ? { workspaceName: createForm.workspaceName.trim() } : { tenantId: selectedWorkspace.id }) })}>
        <TextInput id="create-user-name" labelText="Full name" value={createForm.name} onChange={(event) => setCreateForm((form) => ({ ...form, name: event.target.value }))} />
        <TextInput id="create-user-email" type="email" labelText="Email address" value={createForm.email} onChange={(event) => setCreateForm((form) => ({ ...form, email: event.target.value }))} />
        <TextInput id="create-user-password" type="password" labelText="Temporary password" helperText="At least 8 characters. Share it securely with the user." value={createForm.password} onChange={(event) => setCreateForm((form) => ({ ...form, password: event.target.value }))} />
        <Dropdown id="create-user-role" titleText="Role" label="Choose role" items={roles} itemToString={(role) => roleLabel(role ?? '')} selectedItem={createForm.role as (typeof roles)[number]} onChange={({ selectedItem }) => selectedItem && setCreateForm((form) => ({ ...form, role: selectedItem }))} />
        <Dropdown id="create-user-workspace" titleText="Workspace" label="Choose workspace" items={workspaceOptions} itemToString={(workspace) => workspace ? `${workspace.name}${workspace.id === 'new' ? '' : ` (${workspace.userCount} users)`}` : ''} selectedItem={selectedWorkspace} onChange={({ selectedItem }) => selectedItem && setCreateForm((form) => ({ ...form, workspaceId: selectedItem.id }))} />
        {selectedWorkspace.id === 'new' && <TextInput id="create-workspace-name" labelText="New workspace name" value={createForm.workspaceName} onChange={(event) => setCreateForm((form) => ({ ...form, workspaceName: event.target.value }))} />}
        {!createValid && <div className="admin-form-hint"><WarningFilled size={14} />Complete all fields and use a password with at least 8 characters.</div>}
      </SidePanelForm>

      <SidePanelForm open={Boolean(editTarget)} title="Edit user" description={editTarget ? `${editTarget.email} · ${editTarget.workspaceName}` : ''} submitLabel={updateMutation.isPending ? 'Saving' : 'Save changes'} busy={updateMutation.isPending} onClose={() => setEditTarget(null)} onSubmit={() => editTarget && editForm.name.trim().length >= 2 && updateMutation.mutate({ userId: editTarget.id, changes: { name: editForm.name.trim(), role: editForm.role, status: editForm.status, isPlatformAdmin: editForm.isPlatformAdmin } })}>
        <TextInput id="edit-user-name" labelText="Full name" value={editForm.name} onChange={(event) => setEditForm((form) => ({ ...form, name: event.target.value }))} />
        <Dropdown id="edit-user-role" titleText="Workspace role" label="Choose role" items={roles} itemToString={(role) => roleLabel(role ?? '')} selectedItem={editForm.role as (typeof roles)[number]} onChange={({ selectedItem }) => selectedItem && setEditForm((form) => ({ ...form, role: selectedItem }))} />
        <Dropdown id="edit-user-status" titleText="Account status" label="Choose status" items={['active', 'inactive'] as Array<'active' | 'inactive'>} selectedItem={editForm.status} disabled={editTarget?.id === currentUser.id} onChange={({ selectedItem }) => selectedItem && setEditForm((form) => ({ ...form, status: selectedItem }))} />
        <Toggle id="edit-platform-admin" labelText="Platform administrator" labelA="No global access" labelB="Global access" toggled={editForm.isPlatformAdmin} disabled={editTarget?.id === currentUser.id} onToggle={(isPlatformAdmin) => setEditForm((form) => ({ ...form, isPlatformAdmin }))} />
      </SidePanelForm>

      <SidePanelForm open={Boolean(passwordTarget)} title="Reset password" description={passwordTarget ? `Set a temporary password for ${passwordTarget.name}.` : ''} submitLabel={passwordMutation.isPending ? 'Saving' : 'Reset password'} busy={passwordMutation.isPending} onClose={() => setPasswordTarget(null)} onSubmit={() => passwordTarget && passwordValid && passwordMutation.mutate({ userId: passwordTarget.id, password: newPassword })}>
        <TextInput id="reset-user-password" type="password" labelText="New temporary password" value={newPassword} invalid={Boolean(newPassword) && newPassword.length < 8} invalidText="Use at least 8 characters" onChange={(event) => setNewPassword(event.target.value)} />
        <TextInput id="confirm-user-password" type="password" labelText="Confirm temporary password" value={confirmPassword} invalid={Boolean(confirmPassword) && confirmPassword !== newPassword} invalidText="Passwords do not match" onChange={(event) => setConfirmPassword(event.target.value)} />
      </SidePanelForm>

      {notice && <ToastNotification className="app-toast" kind="success" title={notice} timeout={2_600} onClose={() => setNotice('')} />}
      {(createMutation.isError || updateMutation.isError || passwordMutation.isError) && <ToastNotification className="app-toast" kind="error" title="User management action failed" subtitle={(createMutation.error ?? updateMutation.error ?? passwordMutation.error) instanceof Error ? (createMutation.error ?? updateMutation.error ?? passwordMutation.error)?.message : 'Try again.'} timeout={0} onClose={() => { createMutation.reset(); updateMutation.reset(); passwordMutation.reset(); }} />}
    </>
  );
}

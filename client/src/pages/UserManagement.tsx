import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCreateManagedUser, useUpdateManagedUser, useUsers } from '../hooks';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Card, { CardHeader } from '../components/ui/Card';
import Input from '../components/ui/Input';
import Table from '../components/ui/Table';
import type { AppPage, ManagedUser, UserRole } from '@pump/shared';

const PAGE_OPTIONS: Array<{ id: AppPage; label: string }> = [
  { id: 'payments', label: 'Payment Collector' },
  { id: 'fuel-rates', label: 'Fuel Rates' },
  { id: 'contractors', label: 'Contractors' },
  { id: 'products', label: 'Product Sales' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'iocl', label: 'IOCL Inventory' },
  { id: 'reports', label: 'Reports' },
  { id: 'users', label: 'User Management' },
];

const ALL_PAGES = PAGE_OPTIONS.map((page) => page.id);

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const { data: users = [], isLoading } = useUsers();
  const createUser = useCreateManagedUser();
  const updateUser = useUpdateManagedUser();
  const { notify } = useToast();
  const [editing, setEditing] = useState<number | null>(null);
  const [form, setForm] = useState({
    username: '',
    name: '',
    password: '',
    role: 'salesman' as UserRole,
    permissions: ['payments', 'products', 'expenses', 'iocl'] as AppPage[],
  });

  const isEditing = editing !== null;

  function resetForm() {
    setEditing(null);
    setForm({ username: '', name: '', password: '', role: 'salesman', permissions: ['payments', 'products', 'expenses', 'iocl'] });
  }

  function togglePermission(page: AppPage) {
    setForm((current) => ({
      ...current,
      permissions: current.permissions.includes(page)
        ? current.permissions.filter((item) => item !== page)
        : [...current.permissions, page],
    }));
  }

  function startEdit(account: ManagedUser) {
    setEditing(account.id);
    setForm({
      username: account.username,
      name: account.name,
      password: '',
      role: account.role,
      permissions: account.role === 'admin' ? ALL_PAGES : account.permissions ?? [],
    });
  }

  function submit() {
    if (!form.name.trim() || (!isEditing && (!form.username.trim() || !form.password))) {
      notify('Name, username and password are required for a new account', 'error');
      return;
    }
    if (form.password && form.password.length < 8) {
      notify('Password must be at least 8 characters', 'error');
      return;
    }
    const permissions = form.role === 'admin' ? ALL_PAGES : form.permissions;
    if (isEditing) {
      updateUser.mutate({
        id: editing,
        body: {
          name: form.name,
          role: form.role,
          permissions,
          ...(form.password ? { password: form.password } : {}),
        },
      }, {
        onSuccess: () => { notify('User updated', 'success'); resetForm(); },
        onError: (error) => notify((error as Error).message, 'error'),
      });
      return;
    }
    createUser.mutate({
      username: form.username,
      name: form.name,
      password: form.password,
      role: form.role,
      permissions,
    }, {
      onSuccess: () => { notify('User created', 'success'); resetForm(); },
      onError: (error) => notify((error as Error).message, 'error'),
    });
  }

  function toggleActive(account: ManagedUser) {
    updateUser.mutate({ id: account.id, body: { active: !account.active } }, {
      onSuccess: () => notify(`Account ${account.active ? 'deactivated' : 'activated'}`, 'success'),
      onError: (error) => notify((error as Error).message, 'error'),
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title={isEditing ? `Edit ${form.username}` : 'Create User'}
          subtitle="Assign a role and select which pages the account can access. Admins have access to every page."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {!isEditing && <Input label="Username *" autoComplete="off" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} />}
          <Input label="Full Name *" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <Input
            label={isEditing ? 'New Password (optional)' : 'Password *'}
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            placeholder={isEditing ? 'Leave blank to keep current password' : 'At least 8 characters'}
          />
          <div>
            <label className="label" htmlFor="user-role">Role</label>
            <select id="user-role" className="input" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as UserRole })}>
              <option value="salesman">Salesman</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>

        {form.role !== 'admin' && (
          <fieldset className="mt-5">
            <legend className="label">Page access</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {PAGE_OPTIONS.map((page) => (
                <label key={page.id} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-sm text-ink-700">
                  <input
                    type="checkbox"
                    checked={form.permissions.includes(page.id)}
                    onChange={() => togglePermission(page.id)}
                    className="h-4 w-4 accent-orange-600"
                  />
                  {page.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {form.role === 'admin' && <p className="mt-4 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">Admin has full access to every page and all user controls.</p>}

        <div className="mt-5 flex justify-end gap-3">
          {isEditing && <Button variant="secondary" onClick={resetForm}>Cancel</Button>}
          <Button onClick={submit} loading={createUser.isPending || updateUser.isPending}>
            {isEditing ? 'Save Changes' : 'Create User'}
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title="User Accounts" subtitle={isLoading ? 'Loading accounts…' : `${users.length} account(s)`} />
        <Table
          columns={[
            { key: 'name', header: 'Name' },
            { key: 'username', header: 'Username' },
            { key: 'role', header: 'Role', render: (account: ManagedUser) => <span className="badge-blue capitalize">{account.role}</span> },
            { key: 'permissions', header: 'Page Access', render: (account: ManagedUser) => account.role === 'admin' ? 'All pages' : (account.permissions ?? []).map((page) => PAGE_OPTIONS.find((option) => option.id === page)?.label ?? page).join(', ') || 'No pages' },
            { key: 'active', header: 'Status', render: (account: ManagedUser) => <span className={account.active ? 'badge-green' : 'badge-amber'}>{account.active ? 'Active' : 'Inactive'}</span> },
            { key: 'actions', header: 'Actions', render: (account: ManagedUser) => (
              <div className="flex gap-2">
                <Button variant="secondary" className="px-3 py-1 text-xs" onClick={() => startEdit(account)}>Edit</Button>
                <Button
                  variant={account.active ? 'danger' : 'secondary'}
                  className="px-3 py-1 text-xs"
                  disabled={account.id === currentUser?.id}
                  onClick={() => toggleActive(account)}
                >
                  {account.active ? 'Deactivate' : 'Activate'}
                </Button>
              </div>
            ) },
          ]}
          data={users}
          emptyMessage="No users created"
        />
      </Card>
    </div>
  );
}

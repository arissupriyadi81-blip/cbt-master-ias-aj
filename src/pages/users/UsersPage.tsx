import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Edit2, KeyRound, Plus, Power, Trash2 } from 'lucide-react';
import { DataTable, type TableColumn } from '../../components/common/DataTable';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { formatRoleLabel, type StaffRole, type UserProfile } from '../../types';

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('Semua');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [formState, setFormState] = useState({
    full_name: '',
    email: '',
    username: '',
    role: 'operator' as StaffRole,
    unit: 'Semua Unit' as const,
    password: '',
    is_active: true,
  });

  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ users: UserProfile[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengguna.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchesRole = roleFilter === 'Semua' || u.role === roleFilter;
      const matchesQuery =
        !q ||
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q);
      return matchesRole && matchesQuery;
    });
  }, [users, search, roleFilter]);

  const openCreate = () => {
    setEditing(null);
    setFormState({
      full_name: '',
      email: '',
      username: '',
      role: 'operator',
      unit: 'Semua Unit',
      password: '',
      is_active: true,
    });
    setFormOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditing(u);
    setFormState({
      full_name: u.full_name,
      email: u.email,
      username: u.username,
      role: u.role === 'administrator' ? 'administrator' : 'operator',
      unit: 'Semua Unit',
      password: '',
      is_active: u.is_active,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/users/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            full_name: formState.full_name,
            email: formState.email,
            username: formState.username,
            role: formState.role,
            unit: formState.unit,
            is_active: formState.is_active,
          }),
        });
        showToast('Data pengguna diperbarui', 'success');
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify(formState),
        });
        showToast('Pengguna baru ditambahkan', 'success');
      }
      setFormOpen(false);
      fetchUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengguna', 'error');
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      showToast(
        `Akun ${u.full_name} ${u.is_active ? 'dinonaktifkan' : 'diaktifkan'}`,
        'success',
      );
      fetchUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status akun', 'error');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiFetch(`/api/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ new_password: newPassword }),
      });
      showToast(`Kata sandi ${resetTarget.full_name} berhasil direset`, 'success');
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mereset kata sandi', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Pengguna ${deleteTarget.full_name} dihapus`, 'success');
      setDeleteTarget(null);
      fetchUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus pengguna', 'error');
    }
  };

  const columns: TableColumn<UserProfile>[] = [
    {
      key: 'name',
      header: 'Nama & Email',
      render: (u) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-slate-100">{u.full_name}</p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'username',
      header: 'Username',
      render: (u) => <span className="font-mono text-xs">{u.username}</span>,
    },
    {
      key: 'role',
      header: 'Role & Unit',
      render: (u) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">
          {formatRoleLabel(u.role)} · Semua Unit
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status Akun',
      render: (u) => (
        <span
          className={`text-xs font-semibold ${
            u.is_active
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          {u.is_active ? 'Aktif' : 'Nonaktif'}
        </span>
      ),
    },
    {
      key: 'last_login',
      header: 'Terakhir Login',
      render: (u) => (
        <span className="text-xs text-slate-500 tabular-nums">
          {u.last_login_at ? new Date(u.last_login_at).toLocaleString('id-ID') : 'Belum pernah'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (u) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(u)}
            aria-label={`Edit ${u.full_name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setResetTarget(u);
              setNewPassword('');
            }}
            aria-label={`Reset kata sandi ${u.full_name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleToggleActive(u)}
            aria-label={`${u.is_active ? 'Nonaktifkan' : 'Aktifkan'} ${u.full_name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Power className="w-3.5 h-3.5" />
          </button>
          {u.id !== currentUser?.id && (
            <button
              type="button"
              onClick={() => setDeleteTarget(u)}
              aria-label={`Hapus ${u.full_name}`}
              className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Pengelolaan Pengguna Aplikasi
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola akun Administrator dan Operator Soal dengan akses penuh ke Semua Unit.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-emerald-700 hover:bg-emerald-800 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Pengguna</span>
        </button>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(u) => u.id}
        loading={loading}
        error={error}
        onRetry={fetchUsers}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama, email, atau username..."
        filters={
          <select
            aria-label="Filter Role Pengguna"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="Semua">Semua Role</option>
            <option value="administrator">Administrator</option>
            <option value="operator">Operator Soal</option>
          </select>
        }
      />

      {/* Add/Edit User Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
      >
        <form id="user-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                value={formState.full_name}
                onChange={(e) => setFormState({ ...formState, full_name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input
                type="email"
                required
                value={formState.email}
                onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Username</label>
              <input
                type="text"
                required
                value={formState.username}
                onChange={(e) => setFormState({ ...formState, username: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="usr-role" className="block text-xs font-medium mb-1">
                Role
              </label>
              <select
                id="usr-role"
                value={formState.role}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    role: e.target.value as StaffRole,
                  })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="administrator">Administrator</option>
                <option value="operator">Operator Soal</option>
              </select>
            </div>
            <div>
              <label htmlFor="usr-unit" className="block text-xs font-medium mb-1">
                Cakupan Unit
              </label>
              <input
                id="usr-unit"
                type="text"
                readOnly
                value="Semua Unit"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 cursor-not-allowed"
              />
            </div>
            {!editing && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">
                  Kata Sandi Awal (min. 8 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={formState.password}
                  onChange={(e) => setFormState({ ...formState, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Kata Sandi: ${resetTarget?.full_name || ''}`}
        size="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">
              Kata Sandi Baru (minimal 8 karakter)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Reset Kata Sandi
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Pengguna"
        description={`Apakah Anda yakin ingin menghapus akun ${deleteTarget?.full_name}? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Hapus Pengguna"
      />
    </div>
  );
}

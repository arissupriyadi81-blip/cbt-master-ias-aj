import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Plus, Save, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import type { AcademicYear, SchoolProfile, Semester } from '../../types';

export function SchoolProfilePage() {
  const { refreshBrand } = useAuth();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [newYearName, setNewYearName] = useState('');

  useEffect(() => {
    apiFetch<{
      school_profile: SchoolProfile;
      academic_years: AcademicYear[];
      semesters: Semester[];
    }>('/api/school-profile')
      .then((res) => {
        setProfile(res.school_profile);
        setAcademicYears(res.academic_years);
        setSemesters(res.semesters);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal memuat profil instansi', 'error');
      })
      .finally(() => setLoading(false));
  }, [showToast]);

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    if (file.size > 1024 * 1024) {
      showToast('Ukuran logo maksimal 1 MB', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfile({ ...profile, logo_url: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const res = await apiFetch<{
        school_profile: SchoolProfile;
        academic_years: AcademicYear[];
        semesters: Semester[];
      }>('/api/school-profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });
      setProfile(res.school_profile);
      setAcademicYears(res.academic_years);
      setSemesters(res.semesters);
      await refreshBrand();
      showToast('Profil instansi berhasil disimpan', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan profil', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddYear = async () => {
    if (!newYearName.trim()) return;
    try {
      const res = await apiFetch<{
        academic_years: AcademicYear[];
        semesters: Semester[];
      }>('/api/academic-years', {
        method: 'POST',
        body: JSON.stringify({ name: newYearName.trim() }),
      });
      setAcademicYears(res.academic_years);
      setSemesters(res.semesters);
      setNewYearName('');
      showToast('Tahun ajaran ditambahkan', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah tahun ajaran', 'error');
    }
  };

  if (loading || !profile) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
        <div className="h-48 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  const availableSemesters = semesters.filter(
    (s) => s.academic_year_id === profile.active_academic_year_id,
  );

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Identitas Sekolah &amp; Aplikasi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Identitas ini ditampilkan pada halaman login, sidebar, dan laporan hasil ujian.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>

        {/* Logo Upload & Preview */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={profile.logo_url}
              alt={profile.school_name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Logo Instansi
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Unggah Logo (PNG/JPG)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              <input
                type="url"
                value={profile.logo_url}
                onChange={(e) => setProfile({ ...profile, logo_url: e.target.value })}
                placeholder="Atau masukkan URL logo"
                aria-label="URL Logo Instansi"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-64"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Disarankan rasio 1:1 dengan ukuran maksimal 1 MB.
            </p>
          </div>
        </div>

        {/* Form Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="sp-school-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Nama Instansi / Sekolah
            </label>
            <input
              id="sp-school-name"
              type="text"
              required
              value={profile.school_name}
              onChange={(e) => setProfile({ ...profile, school_name: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="sp-app-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Nama Aplikasi
            </label>
            <input
              id="sp-app-name"
              type="text"
              required
              value={profile.app_name}
              onChange={(e) => setProfile({ ...profile, app_name: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="sp-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Email Instansi
            </label>
            <input
              id="sp-email"
              type="email"
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="sp-phone"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Nomor Telepon
            </label>
            <input
              id="sp-phone"
              type="text"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="sp-website"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Website
            </label>
            <input
              id="sp-website"
              type="url"
              value={profile.website}
              onChange={(e) => setProfile({ ...profile, website: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sp-ay"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Tahun Ajaran Aktif
              </label>
              <select
                id="sp-ay"
                value={profile.active_academic_year_id}
                onChange={(e) => {
                  const nextAy = e.target.value;
                  const firstSem = semesters.find((s) => s.academic_year_id === nextAy);
                  setProfile({
                    ...profile,
                    active_academic_year_id: nextAy,
                    active_semester_id: firstSem?.id || profile.active_semester_id,
                  });
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {academicYears.map((ay) => (
                  <option key={ay.id} value={ay.id}>
                    {ay.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="sp-sem"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Semester Aktif
              </label>
              <select
                id="sp-sem"
                value={profile.active_semester_id}
                onChange={(e) => setProfile({ ...profile, active_semester_id: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {availableSemesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="sp-address"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Alamat Instansi
            </label>
            <textarea
              id="sp-address"
              rows={2}
              value={profile.address}
              onChange={(e) => setProfile({ ...profile, address: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="sp-sysinfo"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Informasi Sistem Aplikasi
            </label>
            <textarea
              id="sp-sysinfo"
              rows={2}
              value={profile.system_info}
              onChange={(e) => setProfile({ ...profile, system_info: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
      </div>

      {/* Add Academic Year Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Tambah Tahun Ajaran Baru
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
          Semester Ganjil dan Genap akan dibuat otomatis untuk tahun ajaran baru.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={newYearName}
            onChange={(e) => setNewYearName(e.target.value)}
            placeholder="Contoh: 2027/2028"
            aria-label="Nama Tahun Ajaran Baru"
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-56"
          />
          <button
            type="button"
            onClick={handleAddYear}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Tahun Ajaran</span>
          </button>
        </div>
      </div>
    </form>
  );
}

import { useEffect, useState } from 'react';
import { Download, Trash2, ShieldCheck, Save } from 'lucide-react';
import { usePrefs } from '../contexts/PrefsContext';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { TEXT_MODELS } from '../lib/models';
import MemoryPanel from '../components/MemoryPanel';
import Spinner from '../components/Spinner';

export default function SettingsPage() {
  const { t, lang, setLang, theme, setTheme, lite, setLite } = usePrefs();
  const { user, isGuest, profile, updateProfile, refreshProfile } = useAuth();
  const { model, setModel } = useWorkspace();
  const { push } = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(profile?.display_name || '');
  }, [profile]);

  const save = async (patch: Record<string, unknown>, message = t('settings.saved')) => {
    if (isGuest) {
      push('Sign in to save preferences to your account (they already apply on this device).', 'info');
      return;
    }
    setBusy(true);
    try {
      await updateProfile(patch as never);
      push(message, 'success');
    } catch (err) {
      push((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportData = async () => {
    try {
      const data = await api('/api/profile?export=1');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zerak-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      push((err as Error).message, 'error');
    }
  };

  const deleteAll = async () => {
    if (!window.confirm(t('settings.deleteConfirm'))) return;
    try {
      await api('/api/profile', { method: 'DELETE' });
      await refreshProfile();
      push('All your data was deleted.', 'success');
      window.location.reload();
    } catch (err) {
      push((err as Error).message, 'error');
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold">{t('settings.title')}</h1>
          <p className="text-sm text-muted">{t('app.tagline')}</p>
        </div>

        <section className="card p-5">
          <h2 className="mb-3 font-display font-semibold">{t('settings.account')}</h2>
          {user ? (
            <div className="space-y-3">
              <div className="text-sm">
                <span className="text-muted">{t('auth.email')}: </span>
                <span className="font-medium">{user.email}</span>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1">
                  <label className="mb-1 block text-xs text-muted" htmlFor="display-name">
                    Name
                  </label>
                  <input id="display-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
                </div>
                <button type="button" className="btn btn-primary" onClick={() => save({ display_name: name })} disabled={busy}>
                  {busy ? <Spinner /> : <Save className="size-4" />}
                  {t('common.save')}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">{t('nav.guestNote')}</p>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3 font-display font-semibold">{t('settings.appearance')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs text-muted">{t('settings.language')}</div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setLang('en'); save({ language: 'en' }); }} className={`chip ${lang === 'en' ? 'chip-active' : ''}`}>
                  English
                </button>
                <button type="button" onClick={() => { setLang('ar'); save({ language: 'ar' }); }} className={`chip ${lang === 'ar' ? 'chip-active' : ''}`}>
                  العربية
                </button>
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-xs text-muted">{t('settings.theme')}</div>
              <div className="flex gap-2">
                {(['dark', 'light', 'system'] as const).map((th) => (
                  <button
                    key={th}
                    type="button"
                    onClick={() => { setTheme(th); save({ theme: th }); }}
                    className={`chip ${theme === th ? 'chip-active' : ''}`}
                  >
                    {t(`settings.theme.${th}` as 'settings.theme.dark')}
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/50 p-3">
                <span>
                  <span className="block text-sm font-medium">{t('settings.lite')}</span>
                  <span className="text-xs text-muted">{t('settings.liteNote')}</span>
                </span>
                <input
                  type="checkbox"
                  checked={lite}
                  onChange={(e) => { setLite(e.target.checked); save({ lite_mode: e.target.checked }); }}
                  className="size-4 accent-[var(--gold)]"
                />
              </label>
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-3 font-display font-semibold">{t('settings.defaultModel')}</h2>
          <select
            className="select"
            value={model}
            onChange={(e) => { setModel(e.target.value); save({ default_model: e.target.value }); }}
          >
            {TEXT_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.note}
              </option>
            ))}
          </select>
        </section>

        <section className="card overflow-hidden">
          <div className="h-[420px]">
            <MemoryPanel onClose={() => {}} />
          </div>
        </section>

        <section className="card p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-gold" />
            <div>
              <h2 className="font-display font-semibold">{t('settings.freeTitle')}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">{t('settings.freeBody')}</p>
            </div>
          </div>
        </section>

        {user && (
          <section className="card p-5">
            <h2 className="mb-3 font-display font-semibold">Privacy</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={exportData} className="btn btn-ghost">
                <Download className="size-4" />
                {t('settings.export')}
              </button>
              <button type="button" onClick={deleteAll} className="btn btn-danger">
                <Trash2 className="size-4" />
                {t('settings.deleteAll')}
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

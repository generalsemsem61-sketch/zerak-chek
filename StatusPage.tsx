import { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import { usePrefs } from '../contexts/PrefsContext';
import Spinner from '../components/Spinner';

interface Provider {
  name: string;
  ok: boolean;
  detail: string;
  ms: number;
  limit: string;
}

export default function StatusPage() {
  const { t } = usePrefs();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [checkedAt, setCheckedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status check failed');
      setProviders(data.providers || []);
      setCheckedAt(data.checkedAt || '');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
              <Activity className="size-5 text-gold" />
              {t('status.title')}
            </h1>
            <p className="text-sm text-muted">{t('status.subtitle')}</p>
          </div>
          <button type="button" onClick={load} className="btn btn-ghost" disabled={loading}>
            {loading ? <Spinner /> : <RefreshCw className="size-4" />}
            {t('status.refresh')}
          </button>
        </div>

        <div className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold">{t('status.freeBadge')}</div>

        {error && <div className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{error}</div>}

        <div className="space-y-3">
          {providers.map((p) => (
            <div key={p.name} className="card flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                {p.ok ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
                ) : (
                  <XCircle className="mt-0.5 size-5 shrink-0 text-danger" />
                )}
                <div>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-muted">{p.detail}</div>
                  <div className="mt-1 text-[11px] text-muted">
                    {t('status.limit')}: {p.limit}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`chip ${p.ok ? 'border-success/40 text-success' : 'border-danger/40 text-danger'}`}>
                  {p.ok ? t('status.online') : t('status.offline')}
                </span>
                <span className="text-xs text-muted">{p.ms} ms</span>
              </div>
            </div>
          ))}
          {loading && providers.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted">
              <Spinner />
              {t('common.loading')}
            </div>
          )}
        </div>

        {checkedAt && (
          <p className="text-xs text-muted">
            {t('status.lastChecked')}: {new Date(checkedAt).toLocaleString()}
          </p>
        )}
      </div>
    </div>
  );
}

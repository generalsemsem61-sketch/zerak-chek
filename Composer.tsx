import { useEffect, useRef } from 'react';
import { ArrowUp, Square, Clock } from 'lucide-react';
import { usePrefs } from '../contexts/PrefsContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import Spinner from './Spinner';

export default function Composer() {
  const { t } = usePrefs();
  const { sendMessage, streaming, stopGeneration, cooldown, status } = useWorkspace();
  const ref = useRef<HTMLTextAreaElement>(null);
  const draftKey = 'zerak.draft';

  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved && ref.current) ref.current.value = saved;
    } catch { /* ignore */ }
  }, []);

  const autoSize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  const submit = async () => {
    const el = ref.current;
    if (!el) return;
    const text = el.value.trim();
    if (!text || streaming || cooldown > 0) return;
    el.value = '';
    el.style.height = 'auto';
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
    await sendMessage(text);
  };

  const busy = streaming;

  return (
    <div className="border-t border-line bg-surface/60 px-3 py-3 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        {cooldown > 0 && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-gold/40 bg-gold/10 px-3 py-1.5 text-xs text-gold">
            <Clock className="size-3.5" />
            {t('chat.rateLimited')} {cooldown}
            {t('chat.seconds')}
          </div>
        )}
        {busy && status.state !== 'idle' && (
          <div className="mb-2 flex items-center gap-2 text-xs text-muted">
            <Spinner className="size-3" />
            <span>
              {status.state === 'queued'
                ? t('chat.queued')
                : status.state === 'pending'
                ? t('chat.continuePending')
                : t('chat.generating')}
              {status.queue ? ` · #${status.queue}` : ''}
              {status.eta ? ` · ${status.eta}s` : ''}
            </span>
          </div>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface-2/60 p-2 focus-within:border-accent">
          <textarea
            ref={ref}
            rows={1}
            dir="auto"
            placeholder={t('chat.placeholder')}
            aria-label={t('chat.placeholder')}
            className="max-h-[220px] min-h-[42px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-relaxed outline-none placeholder:text-muted"
            onInput={(e) => {
              autoSize();
              try { localStorage.setItem(draftKey, (e.target as HTMLTextAreaElement).value); } catch { /* ignore */ }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          {busy ? (
            <button type="button" onClick={stopGeneration} className="btn btn-ghost h-10 px-3" aria-label={t('chat.stop')}>
              <Square className="size-4 text-danger" />
              <span className="hidden sm:inline">{t('chat.stop')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={cooldown > 0}
              className="btn btn-primary h-10 px-3"
              aria-label={t('chat.send')}
            >
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-center text-[11px] text-muted">{t('chat.disclaimer')}</p>
      </div>
    </div>
  );
}

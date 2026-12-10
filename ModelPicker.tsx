import { useState } from 'react';
import { ChevronDown, Cpu, Zap } from 'lucide-react';
import { TEXT_MODELS } from '../lib/models';
import { usePrefs } from '../contexts/PrefsContext';

export default function ModelPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  const current = TEXT_MODELS.find((m) => m.id === value) || TEXT_MODELS[0];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="btn btn-ghost text-xs"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Cpu className="size-3.5 text-accent" />
        <span className="max-w-[9rem] truncate">{current.label}</span>
        <ChevronDown className="size-3.5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute end-0 z-30 mt-1 w-80 max-w-[90vw] rounded-xl border border-line bg-surface p-1.5 shadow-xl" role="listbox">
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{t('chat.model')}</div>
            {TEXT_MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="option"
                aria-selected={m.id === value}
                onClick={() => { onChange(m.id); setOpen(false); }}
                className={`flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-start text-sm transition ${
                  m.id === value ? 'bg-surface-2 text-fg' : 'text-muted hover:bg-surface-2/60 hover:text-fg'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{m.label}</span>
                  <span className="chip text-[10px]">{m.badge}</span>
                </div>
                <div className="text-[11px] text-muted">{m.note}</div>
                <div className="flex items-center gap-2 text-[10px] text-accent">
                  <Zap className="size-3" />
                  {m.speed}
                  {m.streaming === 'native' ? ` · ${t('chat.streamNative')}` : ''}
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

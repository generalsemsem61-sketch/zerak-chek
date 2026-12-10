import { useState } from 'react';
import { Brain, Plus, Trash2, X } from 'lucide-react';
import { usePrefs } from '../contexts/PrefsContext';
import { useWorkspace } from '../contexts/WorkspaceContext';

export default function MemoryPanel({ onClose }: { onClose: () => void }) {
  const { t } = usePrefs();
  const { memories, memoryEnabled, setMemoryEnabled, addMemory, updateMemory, deleteMemory } = useWorkspace();
  const [value, setValue] = useState('');

  const submit = async () => {
    if (!value.trim()) return;
    await addMemory(value);
    setValue('');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2 font-display font-semibold">
          <Brain className="size-4 text-gold" />
          {t('chat.memory')}
        </div>
        <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label={t('common.close')}>
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <label className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/60 p-3 text-sm">
          <span>{memoryEnabled ? t('chat.memoryOn') : t('chat.memoryOff')}</span>
          <input
            type="checkbox"
            checked={memoryEnabled}
            onChange={(e) => setMemoryEnabled(e.target.checked)}
            className="size-4 accent-[var(--gold)]"
          />
        </label>
        <p className="mb-3 text-xs text-muted">{t('settings.memoryNote')}</p>

        <div className="mb-3 flex gap-2">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder={t('settings.memoryPlaceholder')}
            className="input text-sm"
            maxLength={240}
            dir="auto"
          />
          <button type="button" onClick={submit} className="btn btn-gold px-3" aria-label={t('settings.memoryAdd')}>
            <Plus className="size-4" />
          </button>
        </div>

        {memories.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted">{t('settings.memoryEmpty')}</p>
        ) : (
          <ul className="space-y-2">
            {memories.map((m) => (
              <li key={m.id} className="flex items-start gap-2 rounded-xl border border-line bg-surface-2/50 p-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={m.enabled}
                  onChange={(e) => updateMemory(m.id, { enabled: e.target.checked })}
                  className="mt-1 size-4 accent-[var(--gold)]"
                  aria-label={m.content}
                />
                <span className={`flex-1 break-words ${m.enabled ? '' : 'text-muted line-through'}`} dir="auto">
                  {m.content}
                </span>
                <button type="button" onClick={() => deleteMemory(m.id)} className="text-muted hover:text-danger" aria-label={t('nav.delete')}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

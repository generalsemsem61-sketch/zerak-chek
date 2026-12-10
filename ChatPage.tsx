import { useEffect, useMemo, useRef, useState } from 'react';
import { Brain, Sparkles, Code2, Calculator, Languages, FileText, PenLine, PanelRightOpen } from 'lucide-react';
import MessageItem from '../components/MessageItem';
import Composer from '../components/Composer';
import ModelPicker from '../components/ModelPicker';
import MemoryPanel from '../components/MemoryPanel';
import Spinner from '../components/Spinner';
import { usePrefs } from '../contexts/PrefsContext';
import { useWorkspace } from '../contexts/WorkspaceContext';

export default function ChatPage() {
  const { t } = usePrefs();
  const {
    messages, loadingMessages, streaming, status, model, setModel, responseLength, setResponseLength,
    memoryEnabled, memories, regenerate, editMessage, deleteMessage, sendMessage,
  } = useWorkspace();
  const [memoryOpen, setMemoryOpen] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const visible = useMemo(() => messages.slice(-80), [messages]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [visible, streaming]);

  const onScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const suggestions = [
    { icon: PenLine, label: t('chat.suggest.write'), text: t('chat.suggest.write') },
    { icon: Code2, label: t('chat.suggest.code'), text: 'Write a Python function that validates an email address and explain it briefly.' },
    { icon: Calculator, label: t('chat.suggest.math'), text: 'Solve step by step: a train travels 120 km in 1.5 hours, then 180 km in 2 hours. What is its average speed?' },
    { icon: Languages, label: t('chat.suggest.translate'), text: 'Translate this to Arabic and explain the tone: "Knowledge is a treasure that follows its owner everywhere."' },
    { icon: FileText, label: t('chat.suggest.summarize'), text: 'Summarize the main ideas of the water cycle in 5 bullet points.' },
  ];

  const lengths: Array<'short' | 'medium' | 'long'> = ['short', 'medium', 'long'];

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 sm:px-6">
          <ModelPicker value={model} onChange={setModel} />
          <div className="hidden items-center gap-1 sm:flex" role="group" aria-label={t('chat.responseLength')}>
            {lengths.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setResponseLength(l)}
                className={`chip ${responseLength === l ? 'chip-active' : ''}`}
              >
                {t(`chat.${l}` as 'chat.short')}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => setMemoryOpen((o) => !o)}
            className={`btn btn-ghost text-xs ${memoryEnabled && memories.length ? 'border-gold/50 text-gold' : ''}`}
          >
            <Brain className="size-3.5" />
            {t('chat.memory')}
            {memories.length > 0 && <span className="text-[10px]">({memories.length})</span>}
          </button>
          <button type="button" onClick={() => setMemoryOpen(true)} className="btn btn-ghost px-2 xl:hidden" aria-label={t('chat.memory')}>
            <PanelRightOpen className="size-4" />
          </button>
        </div>

        <div ref={scrollerRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
          <div className="mx-auto w-full max-w-3xl space-y-6">
            {loadingMessages ? (
              <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted">
                <Spinner />
                {t('common.loading')}
              </div>
            ) : visible.length === 0 ? (
              <div className="py-10 text-center">
                <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl border border-gold/40 bg-gradient-to-br from-[#17306b] to-[#0a1a3f]">
                  <Sparkles className="size-7 text-gold" />
                </div>
                <h1 className="font-display text-2xl font-bold sm:text-3xl">
                  <span className="gold-gradient-text">ZERAK</span> GPT
                </h1>
                <p className="mt-1 text-sm text-muted">{t('chat.emptySub')}</p>
                <div className="mx-auto mt-6 grid max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
                  {suggestions.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => sendMessage(s.text)}
                      className="flex items-center gap-2.5 rounded-xl border border-line bg-surface/70 px-3.5 py-3 text-start text-sm text-muted transition hover:border-accent/60 hover:text-fg"
                    >
                      <s.icon className="size-4 shrink-0 text-accent" />
                      <span className="truncate">{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              visible.map((m, i) => (
                <MessageItem
                  key={m.id}
                  message={m}
                  isStreaming={streaming && i === visible.length - 1 && m.role === 'assistant'}
                  isLast={i === visible.length - 1}
                  onRegenerate={regenerate}
                  onEdit={editMessage}
                  onDelete={deleteMessage}
                />
              ))
            )}

            {status.dropped ? (
              <p className="text-center text-xs text-muted">{t('chat.contextNote')}</p>
            ) : null}
          </div>
        </div>

        <Composer />
      </div>

      {memoryOpen && (
        <div className="fixed inset-0 z-40 flex justify-end xl:static xl:z-auto">
          <div className="absolute inset-0 bg-black/50 xl:hidden" onClick={() => setMemoryOpen(false)} />
          <aside className="relative z-10 w-80 max-w-[88vw] border-s border-line bg-surface xl:w-80">
            <MemoryPanel onClose={() => setMemoryOpen(false)} />
          </aside>
        </div>
      )}
    </div>
  );
}

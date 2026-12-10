import { useState } from 'react';
import { Check, Copy, Pencil, RefreshCw, Trash2, AlertCircle, Zap } from 'lucide-react';
import Markdown from './Markdown';
import Spinner from './Spinner';
import type { Message } from '../lib/types';
import { usePrefs } from '../contexts/PrefsContext';
import { TEXT_MODELS } from '../lib/models';

interface Props {
  message: Message;
  isStreaming: boolean;
  isLast: boolean;
  onRegenerate: (id: string) => void;
  onEdit: (id: string, content: string) => void;
  onDelete: (id: string) => void;
}

export default function MessageItem({ message, isStreaming, isLast, onRegenerate, onEdit, onDelete }: Props) {
  const { t } = usePrefs();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const isUser = message.role === 'user';
  const modelInfo = TEXT_MODELS.find((m) => m.id === message.model);
  const errorText = (message.meta && (message.meta.error as string)) || '';

  const copy = () => {
    navigator.clipboard?.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (isUser) {
    return (
      <div className="group flex justify-end">
        <div className="max-w-[85%] sm:max-w-[75%]">
          {editing ? (
            <div className="card p-3">
              <textarea
                className="textarea min-h-24"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                dir="auto"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="btn btn-ghost" onClick={() => { setEditing(false); setDraft(message.content); }}>
                  {t('chat.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => { setEditing(false); onEdit(message.id, draft); }}
                  disabled={!draft.trim()}
                >
                  {t('chat.saveEdit')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-2xl rounded-ee-md border border-line bg-surface-2 px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap break-words" dir="auto">
                {message.content}
              </div>
              <div className="mt-1 flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
                <button type="button" onClick={copy} className="btn btn-ghost px-2 py-1 text-xs" aria-label={t('chat.copy')}>
                  {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                </button>
                <button type="button" onClick={() => setEditing(true)} className="btn btn-ghost px-2 py-1 text-xs" aria-label={t('chat.edit')}>
                  <Pencil className="size-3.5" />
                </button>
                <button type="button" onClick={() => onDelete(message.id)} className="btn btn-ghost px-2 py-1 text-xs" aria-label={t('chat.delete')}>
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="group">
      <div className="mb-1.5 flex items-center gap-2 text-xs text-muted">
        <span className="inline-flex size-5 items-center justify-center rounded-md bg-gradient-to-br from-[#f7df95] to-[#a5760b] text-[10px] font-bold text-[#1a1204]">
          Z
        </span>
        <span className="font-medium text-fg">ZERAK</span>
        {modelInfo && (
          <span className="chip" title={modelInfo.note}>
            {modelInfo.label}
          </span>
        )}
        {message.meta && message.meta.stream === 'native' && (
          <span className="inline-flex items-center gap-1 text-[11px] text-accent">
            <Zap className="size-3" />
            {t('chat.streamNative')}
          </span>
        )}
      </div>

      <div className="ps-0 sm:ps-7">
        {message.content ? (
          <Markdown content={message.content} streaming={isStreaming} />
        ) : isStreaming ? (
          <div className="flex items-center gap-2 text-sm text-muted">
            <Spinner />
            <span>{t('chat.thinking')}</span>
          </div>
        ) : null}

        {message.status === 'partial' && !isStreaming && message.content && (
          <p className="mt-2 text-xs text-muted">{t('chat.stopped')}</p>
        )}

        {message.status === 'error' && (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="flex-1">
              <div className="font-medium">{t('chat.errorTitle')}</div>
              <div className="text-xs opacity-90 break-words">{errorText}</div>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => onRegenerate(message.id)}>
              <RefreshCw className="size-3.5" />
              {t('chat.retry')}
            </button>
          </div>
        )}

        {!isStreaming && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <button type="button" onClick={copy} className="btn btn-ghost px-2 py-1 text-xs">
              {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
              <span className="hidden sm:inline">{copied ? t('chat.copied') : t('chat.copy')}</span>
            </button>
            <button type="button" onClick={() => onRegenerate(message.id)} className="btn btn-ghost px-2 py-1 text-xs">
              <RefreshCw className="size-3.5" />
              <span className="hidden sm:inline">{t('chat.regenerate')}</span>
            </button>
            <button type="button" onClick={() => onDelete(message.id)} className="btn btn-ghost px-2 py-1 text-xs" aria-label={t('chat.delete')}>
              <Trash2 className="size-3.5" />
            </button>
            {isLast && message.status === 'complete' && (
              <span className="ms-2 text-[11px] text-muted">{t('chat.disclaimer')}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

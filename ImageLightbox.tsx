import { useEffect, useState } from 'react';
import { Download, Heart, Trash2, X, Copy, Check, Sparkles } from 'lucide-react';
import type { ImageRecord } from '../lib/types';
import { usePrefs } from '../contexts/PrefsContext';
import { downloadBlob, fetchImageBlob } from '../lib/imageEngine';

interface Props {
  image: ImageRecord | null;
  onClose: () => void;
  onFavorite: (id: string) => void;
  onDelete: (id: string) => void;
  onReuse?: (image: ImageRecord) => void;
}

export default function ImageLightbox({ image, onClose, onFavorite, onDelete, onReuse }: Props) {
  const { t } = usePrefs();
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!image) return null;

  const download = async () => {
    setDownloading(true);
    try {
      const blob = await fetchImageBlob(image.url);
      const ext = blob.type.split('/')[1] || 'png';
      downloadBlob(blob, `zerak-${image.id.slice(0, 8)}.${ext}`);
    } catch {
      window.open(image.url, '_blank', 'noopener');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-surface" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <div className="truncate text-sm font-medium">
            {image.mode || 'generate'} · {image.model || image.provider || 'AI'}
            {image.width && image.height ? ` · ${image.width}×${image.height}` : ''}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label={t('common.close')}>
            <X className="size-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black/40 p-3">
          <img src={image.url} alt={image.prompt || 'Generated image'} className="max-h-[62vh] w-auto max-w-full rounded-lg object-contain" />
        </div>

        <div className="flex flex-col gap-3 border-t border-line p-4">
          {image.prompt && (
            <p className="max-h-24 overflow-y-auto text-sm text-muted" dir="auto">
              {image.prompt}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={download} className="btn btn-gold" disabled={downloading}>
              <Download className="size-4" />
              {downloading ? t('studio.downloading') : t('studio.download')}
            </button>
            <button
              type="button"
              onClick={() => { navigator.clipboard?.writeText(image.prompt || ''); setCopied(true); setTimeout(() => setCopied(false), 1400); }}
              className="btn btn-ghost"
              disabled={!image.prompt}
            >
              {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
              {copied ? t('chat.copied') : t('chat.copy')}
            </button>
            {onReuse && (
              <button type="button" onClick={() => onReuse(image)} className="btn btn-ghost">
                <Sparkles className="size-4" />
                {t('studio.reuse')}
              </button>
            )}
            <button type="button" onClick={() => onFavorite(image.id)} className="btn btn-ghost">
              <Heart className={`size-4 ${image.favorite ? 'fill-current text-gold' : ''}`} />
              {t('studio.favorite')}
            </button>
            <div className="flex-1" />
            <button type="button" onClick={() => { onDelete(image.id); onClose(); }} className="btn btn-danger">
              <Trash2 className="size-4" />
              {t('studio.delete')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

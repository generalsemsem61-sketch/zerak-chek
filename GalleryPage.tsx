import { useMemo, useState } from 'react';
import { Heart, LayoutGrid } from 'lucide-react';
import { usePrefs } from '../contexts/PrefsContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import ImageLightbox from '../components/ImageLightbox';
import type { ImageRecord } from '../lib/types';

export default function GalleryPage() {
  const { t } = usePrefs();
  const { images, toggleFavorite, deleteImage } = useWorkspace();
  const [filter, setFilter] = useState<'all' | 'fav'>('all');
  const [active, setActive] = useState<ImageRecord | null>(null);

  const list = useMemo(() => (filter === 'fav' ? images.filter((i) => i.favorite) : images), [images, filter]);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
              <LayoutGrid className="size-5 text-gold" />
              {t('gallery.title')}
            </h1>
            <p className="text-sm text-muted">{t('gallery.subtitle')}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setFilter('all')} className={`chip ${filter === 'all' ? 'chip-active' : ''}`}>
              {t('gallery.all')} ({images.length})
            </button>
            <button type="button" onClick={() => setFilter('fav')} className={`chip ${filter === 'fav' ? 'chip-active' : ''}`}>
              <Heart className="size-3" />
              {t('gallery.favorites')}
            </button>
          </div>
        </div>

        {list.length === 0 ? (
          <div className="card p-10 text-center text-sm text-muted">{t('gallery.empty')}</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((img) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setActive(img)}
                className="group relative overflow-hidden rounded-xl border border-line bg-surface text-start"
              >
                <img src={img.url} alt={img.prompt || ''} loading="lazy" className="aspect-square w-full object-cover transition group-hover:scale-[1.02]" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2 text-[11px] text-white opacity-0 transition group-hover:opacity-100">
                  <div className="truncate">{img.prompt || img.mode}</div>
                  <div className="opacity-75">{img.model || img.provider}</div>
                </div>
                {img.favorite && <Heart className="absolute end-2 top-2 size-4 fill-current text-gold" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <ImageLightbox
        image={active}
        onClose={() => setActive(null)}
        onFavorite={toggleFavorite}
        onDelete={deleteImage}
      />
    </div>
  );
}

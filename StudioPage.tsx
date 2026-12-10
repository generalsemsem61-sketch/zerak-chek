import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download, Heart, Image as ImageIcon, Layers, Loader2, Sparkles, Upload, Wand2, X, Clock,
  ZoomIn, Eraser, Type, Expand, Palette, RefreshCw, Cpu,
} from 'lucide-react';
import { usePrefs } from '../contexts/PrefsContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError, newRequestId } from '../lib/api';
import {
  applyMaskBlend, blobToBase64, compositeOnBackground, downloadBlob, fetchImageBlob, fitForUpload,
  generateDirect, loadImage, padForOutpaint, removeBackground, renderTextLayers, smartResize,
  type TextLayer,
} from '../lib/imageEngine';
import { ASPECT_RATIOS, HORDE_IMAGE_MODELS, IMAGE_ENGINES, IMAGE_STYLES, RESOLUTIONS } from '../lib/models';
import type { ImageRecord } from '../lib/types';
import ImageLightbox from '../components/ImageLightbox';
import MaskCanvas from '../components/MaskCanvas';
import Spinner from '../components/Spinner';

type Mode = 'generate' | 'edit' | 'inpaint' | 'outpaint' | 'background' | 'upscale' | 'text';

const COOLDOWN_KEY = 'zerak.image.cooldown';

export default function StudioPage() {
  const { t, lang } = usePrefs();
  const { images, addImage, toggleFavorite, deleteImage } = useWorkspace();
  const { push } = useToast();

  const [mode, setMode] = useState<Mode>('generate');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [style, setStyle] = useState('photorealistic');
  const [aspect, setAspect] = useState(ASPECT_RATIOS[0].id);
  const [resolution, setResolution] = useState(RESOLUTIONS[1].id);
  const [seed, setSeed] = useState('');
  const [engine, setEngine] = useState<'flux' | 'pollinations' | 'horde'>('flux');
  const [hordeModel, setHordeModel] = useState(HORDE_IMAGE_MODELS[0].id);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [queueInfo, setQueueInfo] = useState<{ queue?: number; eta?: number } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [result, setResult] = useState<ImageRecord | null>(null);
  const [lightbox, setLightbox] = useState<ImageRecord | null>(null);
  const [source, setSource] = useState<{ url: string; blob: Blob | null; name: string } | null>(null);
  const [maskBlob, setMaskBlob] = useState<Blob | null>(null);
  const [layers, setLayers] = useState<TextLayer[]>([]);
  const [bgColor, setBgColor] = useState('#0a1a3f');
  const [upscaleFactor, setUpscaleFactor] = useState(2);
  const [enhancing, setEnhancing] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------------------- cooldown
  useEffect(() => {
    const tick = () => {
      try {
        const until = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
        setCooldown(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
      } catch { /* ignore */ }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const startCooldown = useCallback((seconds: number) => {
    try { localStorage.setItem(COOLDOWN_KEY, String(Date.now() + seconds * 1000)); } catch { /* ignore */ }
    setCooldown(seconds);
  }, []);

  const dims = useMemo(() => {
    const ratio = ASPECT_RATIOS.find((r) => r.id === aspect) || ASPECT_RATIOS[0];
    const res = RESOLUTIONS.find((r) => r.id === resolution) || RESOLUTIONS[1];
    return { width: Math.round((ratio.width * res.scale) / 8) * 8, height: Math.round((ratio.height * res.scale) / 8) * 8 };
  }, [aspect, resolution]);

  // ------------------------------------------------------------- helpers
  const saveBlob = useCallback(
    async (blob: Blob, meta: Partial<ImageRecord>): Promise<ImageRecord> => {
      const fitted = await fitForUpload(blob);
      const base64 = await blobToBase64(fitted);
      const res = await api<{ url: string; image: ImageRecord | null }>('/api/images', {
        method: 'POST',
        body: { imageBase64: base64, ...meta },
      });
      const record: ImageRecord =
        res.image || {
          id: crypto.randomUUID(),
          url: res.url,
          created_at: new Date().toISOString(),
          ...meta,
        };
      await addImage(record);
      setResult(record);
      return record;
    },
    [addImage]
  );

  const sourceBase64 = useCallback(async () => {
    if (!source) throw new Error(t('studio.source'));
    const blob = source.blob || (await fetchImageBlob(source.url));
    const fitted = await fitForUpload(blob);
    return blobToBase64(fitted);
  }, [source, t]);

  const pickSource = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      push('Please choose an image file (JPEG, PNG, WebP or GIF).', 'error');
      return;
    }
    if (file.size > 4.5 * 1024 * 1024) {
      push('Images must be smaller than 4.5 MB.', 'error');
      return;
    }
    setStatusText(t('studio.uploading'));
    try {
      const base64 = await blobToBase64(file);
      const res = await api<{ url: string }>('/api/upload', { method: 'POST', body: { fileBase64: base64, fileName: file.name } });
      setSource({ url: res.url, blob: file, name: file.name });
      setMaskBlob(null);
    } catch (err) {
      push((err as Error).message, 'error');
    } finally {
      setStatusText('');
    }
  }, [push, t]);

  const useAsSource = useCallback(async (img: ImageRecord) => {
    try {
      const blob = await fetchImageBlob(img.url);
      setSource({ url: img.url, blob, name: 'gallery image' });
      setMaskBlob(null);
      if (img.prompt) setPrompt(img.prompt);
    } catch {
      push('Could not load that image as a source.', 'error');
    }
  }, [push]);

  // ------------------------------------------------------------- actions
  const run = useCallback(
    async (fn: () => Promise<void>) => {
      if (busy) return;
      setBusy(true);
      setQueueInfo(null);
      const started = Date.now();
      const timer = setInterval(() => setStatusText((s) => s), 500);
      try {
        await fn();
      } catch (err) {
        const e = err as ApiError & { retryAfter?: number };
        if (e?.retryAfter) startCooldown(Number(e.retryAfter));
        if (e?.name !== 'AbortError') push(e?.message || t('common.error'), 'error', 8000);
      } finally {
        clearInterval(timer);
        setBusy(false);
        setStatusText('');
        setQueueInfo(null);
        void started;
      }
    },
    [busy, push, startCooldown, t]
  );

  const generate = () =>
    run(async () => {
      if (!prompt.trim()) throw new Error(t('studio.prompt'));
      const seedValue = seed.trim() === '' ? Math.floor(Math.random() * 1e9) : Number(seed);
      const requestId = newRequestId();

      if (engine === 'horde') {
        setStatusText(t('studio.queueNote'));
        const sub = await api<{ jobId: string; secret: string }>('/api/image-generate', {
          method: 'POST',
          body: { prompt, negativePrompt, style, width: dims.width, height: dims.height, seed: seedValue, provider: 'horde', hordeModel, requestId },
        });
        const controller = new AbortController();
        abortRef.current = controller;
        const deadline = Date.now() + 20 * 60 * 1000;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 4000));
          const st = await fetch(`/api/image-generate?job=${encodeURIComponent(sub.jobId)}&secret=${encodeURIComponent(sub.secret)}`, {
            signal: controller.signal,
          }).then((r) => r.json());
          if (st.status === 'done') {
            const record: ImageRecord = st.image || {
              id: crypto.randomUUID(), url: st.url, prompt, style, mode: 'generate', provider: 'horde',
              created_at: new Date().toISOString(),
            };
            await addImage(record);
            setResult(record);
            return;
          }
          if (st.status === 'error') throw new Error(st.error || 'The community GPU job failed');
          setQueueInfo({ queue: st.queue, eta: st.eta });
        }
        throw new Error('The community GPU queue did not finish in 20 minutes. Please try again.');
      }

      // Fast keyless path: try the selected engine, then the other one, then the browser
      // (each user has their own IP quota when the request comes from their device).
      const order: Array<'flux' | 'pollinations'> = engine === 'flux' ? ['flux', 'pollinations'] : ['pollinations', 'flux'];
      let lastErr: unknown = null;
      for (const provider of order) {
        try {
          setStatusText(t('studio.generating'));
          const res = await api<{ url: string; image: ImageRecord | null; seed: number; model: string }>('/api/image-generate', {
            method: 'POST',
            body: {
              prompt, negativePrompt, style, width: dims.width, height: dims.height, seed: seedValue,
              provider, requestId: newRequestId(),
            },
          });
          const record: ImageRecord = res.image || {
            id: crypto.randomUUID(), url: res.url, prompt, negative_prompt: negativePrompt, style,
            mode: 'generate', provider, model: res.model, width: dims.width, height: dims.height,
            seed: String(res.seed), created_at: new Date().toISOString(),
          };
          await addImage(record);
          setResult(record);
          if (provider === 'pollinations') startCooldown(45);
          return;
        } catch (err) {
          lastErr = err;
          if ((err as ApiError).status === 409) throw err;
        }
      }

      try {
        setStatusText(t('studio.generating'));
        const blob = await generateDirect({
          prompt, negativePrompt, width: dims.width, height: dims.height, seed: seedValue, style,
        });
        await saveBlob(blob, {
          prompt, negative_prompt: negativePrompt, style, mode: 'generate', provider: 'pollinations',
          model: 'sana', width: dims.width, height: dims.height, seed: String(seedValue),
        });
        startCooldown(45);
      } catch (err) {
        throw lastErr || err;
      }
    });

  const editImage = (editMode: 'edit' | 'variation' | 'bgswap' | 'outpaint' | 'inpaint') =>
    run(async () => {
      if (!source) throw new Error(t('studio.source'));
      setStatusText(t('studio.generating'));
      let imageBase64 = await sourceBase64();
      let sourceUrl = source.url;
      let outpaintPad: { padX: number; padY: number } | null = null;

      if (editMode === 'outpaint') {
        const srcBlob = source.blob || (await fetchImageBlob(source.url));
        const padded = await padForOutpaint(srcBlob, 0.35);
        outpaintPad = { padX: padded.padX, padY: padded.padY };
        imageBase64 = await blobToBase64(await fitForUpload(padded.blob));
      }

      const res = await api<{ url: string; image: ImageRecord | null; model: string }>('/api/image-edit', {
        method: 'POST',
        body: {
          mode: editMode,
          imageBase64,
          prompt,
          negativePrompt,
          seed: seed.trim() === '' ? undefined : Number(seed),
          requestId: newRequestId(),
          sourceUrl,
        },
      });

      if (editMode === 'inpaint' && maskBlob) {
        const original = source.blob || (await fetchImageBlob(source.url));
        const edited = await fetchImageBlob(res.url);
        const blended = await applyMaskBlend(original, edited, maskBlob);
        await saveBlob(blended, { prompt, mode: 'inpaint', provider: 'huggingface-space', model: res.model, source_url: source.url });
        return;
      }

      const record: ImageRecord = res.image || {
        id: crypto.randomUUID(), url: res.url, prompt, mode: editMode, provider: 'huggingface-space',
        model: res.model, created_at: new Date().toISOString(),
      };
      await addImage(record);
      setResult(record);
      void outpaintPad;
    });

  const removeBg = () =>
    run(async () => {
      if (!source) throw new Error(t('studio.source'));
      setStatusText(t('studio.removeBg'));
      const blob = source.blob || (await fetchImageBlob(source.url));
      const cut = await removeBackground(blob);
      await saveBlob(cut, { prompt: 'background removed', mode: 'bg-remove', provider: 'local', model: 'U2-Net (onnx, on device)', source_url: source.url });
    });

  const compositeBg = () =>
    run(async () => {
      if (!source) throw new Error(t('studio.source'));
      setStatusText(t('studio.replaceBg'));
      const blob = source.blob || (await fetchImageBlob(source.url));
      const cut = await removeBackground(blob);
      const composed = await compositeOnBackground(cut, { color: bgColor });
      await saveBlob(composed, { prompt: `background colour ${bgColor}`, mode: 'bg-color', provider: 'local', model: 'U2-Net + Canvas', source_url: source.url });
    });

  const upscale = () =>
    run(async () => {
      if (!source) throw new Error(t('studio.source'));
      setStatusText(t('studio.upscale'));
      const imageBase64 = await sourceBase64();
      const res = await api<{ url: string; image: ImageRecord | null; model: string }>('/api/image-edit', {
        method: 'POST',
        body: {
          mode: 'upscale', imageBase64, prompt, negativePrompt, upscaleFactor,
          seed: seed.trim() === '' ? 42 : Number(seed), requestId: newRequestId(), sourceUrl: source.url,
        },
      });
      const record: ImageRecord = res.image || {
        id: crypto.randomUUID(), url: res.url, prompt, mode: 'upscale', provider: 'huggingface-space',
        model: res.model, created_at: new Date().toISOString(),
      };
      await addImage(record);
      setResult(record);
    });

  const instantResize = () =>
    run(async () => {
      if (!source) throw new Error(t('studio.source'));
      setStatusText(t('studio.smartResize'));
      const blob = source.blob || (await fetchImageBlob(source.url));
      const out = await smartResize(blob, upscaleFactor);
      await saveBlob(out, { prompt: `resized x${upscaleFactor} (no AI)`, mode: 'resize', provider: 'local', model: 'bicubic + unsharp', source_url: source.url });
    });

  const addTextLayer = () => {
    setLayers((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        text: lang === 'ar' ? 'نص عربي' : 'Sample text',
        color: '#ffffff',
        size: 0.12,
        x: 0.5,
        y: 0.5,
        font: lang === 'ar' ? 'arabic' : 'display',
        weight: 700,
        stroke: true,
        bg: false,
      },
    ]);
  };

  const renderText = () =>
    run(async () => {
      if (!source) throw new Error(t('studio.source'));
      setStatusText(t('studio.textContent'));
      const blob = source.blob || (await fetchImageBlob(source.url));
      const out = await renderTextLayers(blob, layers);
      await saveBlob(out, { prompt: layers.map((l) => l.text).join(' | '), mode: 'text-overlay', provider: 'local', model: 'Canvas text engine', source_url: source.url });
    });

  const enhancePrompt = async () => {
    if (!prompt.trim() || enhancing) return;
    setEnhancing(true);
    try {
      const res = await api<{ prompt: string }>('/api/enhance', { method: 'POST', body: { prompt } });
      setPrompt(res.prompt);
      push(t('settings.saved'), 'success');
    } catch (err) {
      push((err as Error).message, 'error');
    } finally {
      setEnhancing(false);
    }
  };

  const downloadResult = async (img: ImageRecord) => {
    try {
      const blob = await fetchImageBlob(img.url);
      downloadBlob(blob, `zerak-${img.id.slice(0, 8)}.${blob.type.split('/')[1] || 'png'}`);
    } catch {
      window.open(img.url, '_blank', 'noopener');
    }
  };

  const modes: Array<{ id: Mode; icon: typeof ImageIcon; label: string }> = [
    { id: 'generate', icon: Sparkles, label: t('studio.mode.generate') },
    { id: 'edit', icon: Wand2, label: t('studio.mode.edit') },
    { id: 'inpaint', icon: Eraser, label: t('studio.mode.inpaint') },
    { id: 'outpaint', icon: Expand, label: t('studio.mode.outpaint') },
    { id: 'background', icon: Palette, label: t('studio.mode.background') },
    { id: 'upscale', icon: ZoomIn, label: t('studio.mode.upscale') },
    { id: 'text', icon: Type, label: t('studio.mode.text') },
  ];

  const needsSource = mode !== 'generate';
  const history = useMemo(() => images.slice(0, 12), [images]);

  return (
    <div className="h-full overflow-y-auto px-3 py-4 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold">{t('studio.title')}</h1>
            <p className="text-sm text-muted">{t('studio.subtitle')}</p>
          </div>
          {cooldown > 0 && (
            <span className="chip border-gold/50 text-gold">
              <Clock className="size-3" />
              {t('studio.limitNote')} · {cooldown}
              {t('common.seconds')}
            </span>
          )}
        </div>

        <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`btn ${mode === m.id ? 'btn-gold' : 'btn-ghost'} shrink-0 text-xs`}
            >
              <m.icon className="size-4" />
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
          {/* ---------------- controls ---------------- */}
          <div className="card space-y-4 p-4">
            {needsSource && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs text-muted">
                  <span>{t('studio.source')}</span>
                  {source && (
                    <button type="button" onClick={() => setSource(null)} className="text-muted hover:text-danger">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void pickSource(file);
                    e.target.value = '';
                  }}
                />
                {source ? (
                  <div className="overflow-hidden rounded-xl border border-line">
                    <img src={source.url} alt={source.name} className="max-h-48 w-full object-contain bg-black/30" />
                    <div className="flex items-center justify-between px-2 py-1 text-[11px] text-muted">
                      <span className="truncate">{source.name}</span>
                      <button type="button" className="text-accent hover:underline" onClick={() => fileRef.current?.click()}>
                        {t('studio.upload')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-ghost w-full border-dashed py-6">
                    <Upload className="size-4" />
                    {t('studio.upload')}
                  </button>
                )}
                <p className="mt-1 text-[11px] text-muted">
                  {t('studio.fromGallery')}: {t('studio.open')} → {t('studio.apply')}
                </p>
              </div>
            )}

            {mode !== 'text' && mode !== 'upscale' && mode !== 'background' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs text-muted" htmlFor="prompt">
                    {t('studio.prompt')}
                  </label>
                  <button type="button" onClick={enhancePrompt} disabled={enhancing || !prompt.trim()} className="text-xs text-gold hover:underline disabled:opacity-50">
                    {enhancing ? t('studio.enhancing') : `✨ ${t('studio.enhance')}`}
                  </button>
                </div>
                <textarea
                  id="prompt"
                  className="textarea min-h-24"
                  dir="auto"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={mode === 'generate' ? t('studio.promptPlaceholder') : t('studio.editPlaceholder')}
                />
              </div>
            )}

            {mode === 'generate' && (
              <>
                <div>
                  <label className="mb-1 block text-xs text-muted" htmlFor="negative">
                    {t('studio.negative')}
                  </label>
                  <input
                    id="negative"
                    className="input"
                    dir="auto"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder={t('studio.negativePlaceholder')}
                  />
                </div>
                <div>
                  <div className="mb-1.5 text-xs text-muted">{t('studio.style')}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {IMAGE_STYLES.map((s) => (
                      <button key={s.id} type="button" onClick={() => setStyle(s.id)} className={`chip ${style === s.id ? 'chip-active' : ''}`}>
                        {lang === 'ar' ? s.ar : s.en}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1.5 text-xs text-muted">{t('studio.aspect')}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {ASPECT_RATIOS.map((r) => (
                        <button key={r.id} type="button" onClick={() => setAspect(r.id)} className={`chip ${aspect === r.id ? 'chip-active' : ''}`}>
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-xs text-muted">{t('studio.resolution')}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {RESOLUTIONS.map((r) => (
                        <button key={r.id} type="button" onClick={() => setResolution(r.id)} className={`chip ${resolution === r.id ? 'chip-active' : ''}`}>
                          {r.label}
                        </button>
                      ))}
                    </div>
                    <div className="mt-1 text-[11px] text-muted">
                      {dims.width}×{dims.height}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted" htmlFor="seed">
                    {t('studio.seed')}
                  </label>
                  <input
                    id="seed"
                    className="input"
                    inputMode="numeric"
                    value={seed}
                    onChange={(e) => setSeed(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder={t('studio.seedRandom')}
                  />
                </div>
                <div>
                  <div className="mb-1.5 text-xs text-muted">{t('studio.engine')}</div>
                  <div className="grid gap-1.5">
                    {IMAGE_ENGINES.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setEngine(e.id as 'flux' | 'pollinations' | 'horde')}
                        className={`rounded-xl border p-2.5 text-start text-xs ${engine === e.id ? 'border-gold bg-gold/10' : 'border-line'}`}
                      >
                        <div className="font-medium">{e.label}</div>
                        <div className="text-muted">{e.detail}</div>
                      </button>
                    ))}
                  </div>
                  {engine === 'horde' && (
                    <select className="select mt-2 text-xs" value={hordeModel} onChange={(e) => setHordeModel(e.target.value)}>
                      {HORDE_IMAGE_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  )}
                </div>
              </>
            )}

            {mode === 'inpaint' && source && (
              <MaskCanvas imageUrl={source.url} onMaskChange={setMaskBlob} />
            )}

            {mode === 'background' && (
              <div className="space-y-3">
                <p className="text-xs text-muted">{t('studio.bgModelNote')}</p>
                <button type="button" className="btn btn-gold w-full" onClick={removeBg} disabled={busy || !source}>
                  <Eraser className="size-4" />
                  {t('studio.removeBg')}
                </button>
                <div className="space-y-2 rounded-xl border border-line p-3">
                  <div className="text-xs text-muted">{t('studio.replaceBg')}</div>
                  <button type="button" className="btn btn-primary w-full" onClick={() => editImage('bgswap')} disabled={busy || !source || !prompt.trim()}>
                    <Wand2 className="size-4" />
                    {t('studio.replaceBg')} (AI)
                  </button>
                  <div className="flex items-center gap-2">
                    <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="h-9 w-12 rounded border border-line bg-transparent" />
                    <button type="button" className="btn btn-ghost flex-1" onClick={compositeBg} disabled={busy || !source}>
                      {t('studio.bgColor')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mode === 'upscale' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  {[2, 4].map((f) => (
                    <button key={f} type="button" onClick={() => setUpscaleFactor(f)} className={`chip ${upscaleFactor === f ? 'chip-active' : ''}`}>
                      {f}×
                    </button>
                  ))}
                </div>
                <button type="button" className="btn btn-gold w-full" onClick={upscale} disabled={busy || !source}>
                  <ZoomIn className="size-4" />
                  {t('studio.upscale')} ({upscaleFactor}×)
                </button>
                <button type="button" className="btn btn-ghost w-full" onClick={instantResize} disabled={busy || !source}>
                  <RefreshCw className="size-4" />
                  {t('studio.smartResize')}
                </button>
              </div>
            )}

            {mode === 'text' && (
              <div className="space-y-3">
                <p className="text-xs text-muted">{t('studio.exactTextNote')}</p>
                <button type="button" onClick={addTextLayer} className="btn btn-ghost w-full" disabled={!source}>
                  <Type className="size-4" />
                  {t('studio.addText')}
                </button>
                {layers.map((layer, idx) => (
                  <div key={layer.id} className="space-y-2 rounded-xl border border-line p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted">#{idx + 1}</span>
                      <button type="button" onClick={() => setLayers((prev) => prev.filter((l) => l.id !== layer.id))} className="text-xs text-danger">
                        {t('studio.removeLayer')}
                      </button>
                    </div>
                    <input
                      className="input"
                      dir="auto"
                      value={layer.text}
                      onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, text: e.target.value } : l)))}
                      placeholder={t('studio.textContent')}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-muted">
                        {t('studio.textColor')}
                        <input
                          type="color"
                          value={layer.color}
                          onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, color: e.target.value } : l)))}
                          className="mt-1 h-8 w-full rounded border border-line bg-transparent"
                        />
                      </label>
                      <label className="text-xs text-muted">
                        {t('studio.textSize')}
                        <input
                          type="range"
                          min={0.03}
                          max={0.4}
                          step={0.01}
                          value={layer.size}
                          onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, size: Number(e.target.value) } : l)))}
                          className="mt-2 w-full"
                        />
                      </label>
                      <label className="text-xs text-muted">
                        {t('studio.textPosition')} X
                        <input
                          type="range"
                          min={0.05}
                          max={0.95}
                          step={0.01}
                          value={layer.x}
                          onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, x: Number(e.target.value) } : l)))}
                          className="mt-2 w-full"
                        />
                      </label>
                      <label className="text-xs text-muted">
                        {t('studio.textPosition')} Y
                        <input
                          type="range"
                          min={0.05}
                          max={0.95}
                          step={0.01}
                          value={layer.y}
                          onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, y: Number(e.target.value) } : l)))}
                          className="mt-2 w-full"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                      <select
                        className="select w-auto text-xs"
                        value={layer.font}
                        onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, font: e.target.value as TextLayer['font'] } : l)))}
                      >
                        <option value="display">Sora</option>
                        <option value="arabic">Cairo (Arabic)</option>
                        <option value="sans">Inter</option>
                        <option value="mono">Mono</option>
                      </select>
                      <label className="flex items-center gap-1">
                        <input type="checkbox" checked={layer.stroke} onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, stroke: e.target.checked } : l)))} />
                        outline
                      </label>
                      <label className="flex items-center gap-1">
                        <input type="checkbox" checked={layer.bg} onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, bg: e.target.checked } : l)))} />
                        plate
                      </label>
                    </div>
                  </div>
                ))}
                {layers.length > 0 && (
                  <button type="button" className="btn btn-gold w-full" onClick={renderText} disabled={busy || !source}>
                    <Type className="size-4" />
                    {t('studio.apply')}
                  </button>
                )}
              </div>
            )}

            {/* primary action */}
            {mode === 'generate' && (
              <button type="button" className="btn btn-gold w-full py-3" onClick={generate} disabled={busy || !prompt.trim() || cooldown > 0}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {busy ? t('studio.generating') : t('studio.generate')}
              </button>
            )}
            {(mode === 'edit' || mode === 'outpaint' || mode === 'inpaint') && (
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-gold flex-1 py-3"
                  onClick={() => editImage(mode as 'edit' | 'outpaint' | 'inpaint')}
                  disabled={busy || !source || (mode !== 'outpaint' && !prompt.trim())}
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
                  {t('studio.apply')}
                </button>
                {mode === 'edit' && (
                  <button type="button" className="btn btn-ghost py-3" onClick={() => editImage('variation')} disabled={busy || !source}>
                    <Layers className="size-4" />
                    {t('studio.variation')}
                  </button>
                )}
              </div>
            )}

            {busy && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/50 px-3 py-2 text-xs text-muted">
                <span className="flex items-center gap-2">
                  <Spinner className="size-3" />
                  {statusText || t('studio.generating')}
                  {queueInfo?.queue !== undefined ? ` · #${queueInfo.queue}` : ''}
                  {queueInfo?.eta ? ` · ${queueInfo.eta}s` : ''}
                </span>
                {engine === 'horde' && (
                  <button type="button" className="text-danger hover:underline" onClick={() => abortRef.current?.abort()}>
                    {t('studio.cancel')}
                  </button>
                )}
              </div>
            )}

            <p className="flex items-start gap-1.5 text-[11px] text-muted">
              <Cpu className="mt-0.5 size-3.5 shrink-0 text-accent" />
              {t('settings.freeBody')}
            </p>
          </div>

          {/* ---------------- preview ---------------- */}
          <div className="space-y-4">
            <div className="card flex min-h-[320px] flex-col items-center justify-center p-4">
              {result ? (
                <>
                  <img
                    src={result.url}
                    alt={result.prompt || ''}
                    className="max-h-[52vh] w-auto max-w-full rounded-xl object-contain"
                  />
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => downloadResult(result)} className="btn btn-gold">
                      <Download className="size-4" />
                      {t('studio.download')}
                    </button>
                    <button type="button" onClick={() => setLightbox(result)} className="btn btn-ghost">
                      <ImageIcon className="size-4" />
                      {t('studio.open')}
                    </button>
                    <button type="button" onClick={() => useAsSource(result)} className="btn btn-ghost">
                      <Upload className="size-4" />
                      {t('studio.source')}
                    </button>
                    <button type="button" onClick={() => toggleFavorite(result.id)} className="btn btn-ghost">
                      <Heart className={`size-4 ${result.favorite ? 'fill-current text-gold' : ''}`} />
                    </button>
                  </div>
                  {result.prompt && (
                    <p className="mt-2 max-w-2xl text-center text-xs text-muted" dir="auto">
                      {result.prompt}
                    </p>
                  )}
                </>
              ) : (
                <div className="py-16 text-center text-sm text-muted">
                  <Sparkles className="mx-auto mb-3 size-8 text-gold" />
                  {t('studio.empty')}
                </div>
              )}
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{t('studio.history')}</div>
              {history.length === 0 ? (
                <p className="text-xs text-muted">{t('studio.empty')}</p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {history.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setResult(img)}
                      className={`overflow-hidden rounded-lg border ${result?.id === img.id ? 'border-gold' : 'border-line'}`}
                    >
                      <img src={img.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ImageLightbox
        image={lightbox}
        onClose={() => setLightbox(null)}
        onFavorite={toggleFavorite}
        onDelete={deleteImage}
        onReuse={(img) => { setLightbox(null); void useAsSource(img); setMode('edit'); }}
      />
    </div>
  );
}

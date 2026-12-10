// Browser-side image engine.
// Everything here is real processing: keyless text-to-image, an open ONNX
// segmentation model for background removal, and Canvas text rendering
// (which shapes Arabic correctly because it uses the platform text engine).
import type { ImageRecord } from './types';

export function loadImage(src: string | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      reject(new Error('Could not load the image'));
    };
    img.src = url;
  });
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality = 0.95): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas export failed'))), type, quality);
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function fetchImageBlob(url: string): Promise<Blob> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`Image download failed (${res.status})`);
  return res.blob();
}

export async function blobToImageRecordInput(blob: Blob) {
  const img = await loadImage(blob);
  return { width: img.naturalWidth, height: img.naturalHeight };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Keep the payload under the 4.5 MB API limit while preserving full resolution. */
export async function fitForUpload(blob: Blob, maxBytes = 4.2 * 1024 * 1024): Promise<Blob> {
  if (blob.size <= maxBytes) return blob;
  const img = await loadImage(blob);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  let quality = 0.92;
  let out = await canvasToBlob(canvas, 'image/jpeg', quality);
  while (out.size > maxBytes && quality > 0.5) {
    quality -= 0.08;
    out = await canvasToBlob(canvas, 'image/jpeg', quality);
  }
  return out;
}

// ---------------------------------------------------------------- generation

export interface DirectGenOptions {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  style?: string;
}

const STYLE_SUFFIX: Record<string, string> = {
  photorealistic: 'photorealistic, shot on a full-frame camera, natural light, sharp focus, 50mm lens, highly detailed',
  cinematic: 'cinematic film still, dramatic lighting, anamorphic lens, shallow depth of field, color graded, 35mm',
  anime: 'anime illustration, clean line art, cel shading, vibrant colors, studio quality key visual',
  '3d': '3D render, octane render, physically based materials, soft global illumination, subsurface scattering',
  fantasy: 'epic fantasy illustration, painterly detail, volumetric light, magical atmosphere, concept art',
  artistic: 'fine art painting, expressive brush strokes, rich texture, gallery quality composition',
  minimal: 'minimalist flat design, clean vector shapes, generous negative space, limited palette',
  product: 'studio product photography, seamless backdrop, softbox lighting, crisp reflections',
};

/**
 * Generate directly from the browser. Pollinations' keyless tier allows one image
 * every 45 seconds per IP, so doing this client-side gives every user their own limit.
 */
export async function generateDirect(opts: DirectGenOptions): Promise<Blob> {
  const suffix = opts.style && STYLE_SUFFIX[opts.style] ? `, ${STYLE_SUFFIX[opts.style]}` : '';
  const full = `${opts.prompt}${suffix}`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(full)}?width=${opts.width}&height=${opts.height}&seed=${opts.seed}&nologo=true&model=sana`;
  const res = await fetch(url, { mode: 'cors' });
  if (res.status === 402 || res.status === 429) {
    const retry = Number(res.headers.get('retry-after')) || 45;
    const err = new Error(`The free image service allows 1 image every 45 seconds per IP. Try again in ${retry}s.`);
    (err as Error & { retryAfter?: number }).retryAfter = retry;
    throw err;
  }
  if (!res.ok) throw new Error(`Image service returned ${res.status}`);
  const blob = await res.blob();
  if (blob.size < 1000) throw new Error('Image service returned an empty image');
  return blob;
}

// ------------------------------------------------------- background removal

let sessionPromise: Promise<import('onnxruntime-web').InferenceSession> | null = null;

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import('onnxruntime-web/wasm');
      ort.env.wasm.numThreads = 1;
      const res = await fetch('/models/u2netp.onnx');
      if (!res.ok) throw new Error('Could not download the background-removal model');
      const model = await res.arrayBuffer();
      return ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    })();
  }
  return sessionPromise;
}

export async function removeBackground(source: Blob | string): Promise<Blob> {
  const img = await loadImage(source);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const SIZE = 320;

  const small = document.createElement('canvas');
  small.width = SIZE;
  small.height = SIZE;
  const sctx = small.getContext('2d')!;
  sctx.drawImage(img, 0, 0, SIZE, SIZE);
  const pixels = sctx.getImageData(0, 0, SIZE, SIZE).data;

  const input = new Float32Array(3 * SIZE * SIZE);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  for (let i = 0; i < SIZE * SIZE; i++) {
    for (let c = 0; c < 3; c++) {
      input[c * SIZE * SIZE + i] = (pixels[i * 4 + c] / 255 - mean[c]) / std[c];
    }
  }

  const session = await getSession();
  const ort = await import('onnxruntime-web/wasm');
  const tensor = new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]);
  const result = await session.run({ [session.inputNames[0]]: tensor });
  const output = result[session.outputNames[0]];
  const mask = output.data as Float32Array;

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < min) min = mask[i];
    if (mask[i] > max) max = mask[i];
  }
  const range = max - min || 1;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = SIZE;
  maskCanvas.height = SIZE;
  const mctx = maskCanvas.getContext('2d')!;
  const maskData = mctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < mask.length; i++) {
    const v = Math.max(0, Math.min(255, ((mask[i] - min) / range) * 255));
    maskData.data[i * 4] = v;
    maskData.data[i * 4 + 1] = v;
    maskData.data[i * 4 + 2] = v;
    maskData.data[i * 4 + 3] = 255;
  }
  mctx.putImageData(maskData, 0, 0);

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const octx = out.getContext('2d')!;
  octx.drawImage(img, 0, 0, W, H);
  const outData = octx.getImageData(0, 0, W, H);
  const scaled = document.createElement('canvas');
  scaled.width = W;
  scaled.height = H;
  const sc = scaled.getContext('2d')!;
  sc.imageSmoothingEnabled = true;
  sc.imageSmoothingQuality = 'high';
  sc.drawImage(maskCanvas, 0, 0, W, H);
  const alpha = sc.getImageData(0, 0, W, H).data;
  for (let i = 0; i < W * H; i++) {
    outData.data[i * 4 + 3] = alpha[i * 4];
  }
  octx.putImageData(outData, 0, 0);
  return canvasToBlob(out, 'image/png');
}

/** Composite a transparent foreground over a background (colour, gradient or image). */
export async function compositeOnBackground(
  foreground: Blob,
  background: { color?: string; image?: Blob | string }
): Promise<Blob> {
  const fg = await loadImage(foreground);
  const W = fg.naturalWidth;
  const H = fg.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  if (background.image) {
    const bg = await loadImage(background.image);
    const scale = Math.max(W / bg.naturalWidth, H / bg.naturalHeight);
    const dw = bg.naturalWidth * scale;
    const dh = bg.naturalHeight * scale;
    ctx.drawImage(bg, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = background.color || '#ffffff';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.drawImage(fg, 0, 0, W, H);
  return canvasToBlob(canvas, 'image/png');
}

// -------------------------------------------------------------- text overlay

export interface TextLayer {
  id: string;
  text: string;
  color: string;
  size: number; // relative to image height, 0.02 - 0.5
  x: number; // 0..1
  y: number; // 0..1
  font: 'sans' | 'display' | 'arabic' | 'mono';
  weight: number;
  stroke: boolean;
  bg: boolean;
}

const FONT_STACKS: Record<TextLayer['font'], string> = {
  sans: '"Inter", "Segoe UI", system-ui, sans-serif',
  display: '"Sora", "Segoe UI", system-ui, sans-serif',
  arabic: '"Cairo", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

export async function renderTextLayers(source: Blob | string, layers: TextLayer[]): Promise<Blob> {
  const img = await loadImage(source);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, W, H);
  await document.fonts?.ready?.catch(() => {});

  for (const layer of layers) {
    if (!layer.text) continue;
    const px = Math.max(8, Math.round(layer.size * H));
    ctx.font = `${layer.weight || 700} ${px}px ${FONT_STACKS[layer.font] || FONT_STACKS.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Canvas uses the platform shaping engine, so Arabic joins and RTL order are correct.
    const isRtl = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFF]/.test(layer.text);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    const x = layer.x * W;
    const y = layer.y * H;
    if (layer.bg) {
      const metrics = ctx.measureText(layer.text);
      const w = metrics.width + px * 0.6;
      const h = px * 1.4;
      ctx.fillStyle = 'rgba(6, 13, 31, 0.72)';
      const r = Math.min(px * 0.25, 24);
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, r);
      ctx.fill();
    }
    if (layer.stroke) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, px * 0.12);
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.strokeText(layer.text, x, y);
    }
    ctx.fillStyle = layer.color || '#ffffff';
    ctx.fillText(layer.text, x, y);
  }
  return canvasToBlob(canvas, 'image/png');
}

// ------------------------------------------------------------- editing utils

/** Pad an image so an edit model can paint new pixels around it (outpainting). */
export async function padForOutpaint(source: Blob | string, padRatio = 0.35): Promise<{ blob: Blob; padX: number; padY: number }> {
  const img = await loadImage(source);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const padX = Math.round(W * padRatio);
  const padY = Math.round(H * padRatio);
  const canvas = document.createElement('canvas');
  canvas.width = W + padX * 2;
  canvas.height = H + padY * 2;
  const ctx = canvas.getContext('2d')!;
  // Fill the border with a blurred, stretched copy so the model sees a plausible continuation.
  ctx.filter = 'blur(24px) brightness(0.92)';
  ctx.drawImage(img, -padX * 0.5, -padY * 0.5, canvas.width + padX, canvas.height + padY);
  ctx.filter = 'none';
  ctx.drawImage(img, padX, padY, W, H);
  return { blob: await canvasToBlob(canvas, 'image/jpeg', 0.92), padX, padY };
}

/** Keep only the masked area of the edited image; everything else stays original. */
export async function applyMaskBlend(original: Blob | string, edited: Blob | string, mask: Blob): Promise<Blob> {
  const [orig, edit, m] = await Promise.all([loadImage(original), loadImage(edited), loadImage(mask)]);
  const W = orig.naturalWidth;
  const H = orig.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(edit, 0, 0, W, H);
  const editedData = ctx.getImageData(0, 0, W, H);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = W;
  maskCanvas.height = H;
  const mctx = maskCanvas.getContext('2d')!;
  mctx.drawImage(m, 0, 0, W, H);
  const maskData = mctx.getImageData(0, 0, W, H).data;

  const origCanvas = document.createElement('canvas');
  origCanvas.width = W;
  origCanvas.height = H;
  const octx = origCanvas.getContext('2d')!;
  octx.drawImage(orig, 0, 0, W, H);
  const origData = octx.getImageData(0, 0, W, H);

  for (let i = 0; i < W * H; i++) {
    const a = maskData[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) {
      editedData.data[i * 4 + c] = Math.round(editedData.data[i * 4 + c] * a + origData.data[i * 4 + c] * (1 - a));
    }
    editedData.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(editedData, 0, 0);
  return canvasToBlob(canvas, 'image/png');
}

/** Honest, non-AI resize: bicubic scaling with a light unsharp mask. */
export async function smartResize(source: Blob | string, scale: number): Promise<Blob> {
  const img = await loadImage(source);
  const W = Math.round(img.naturalWidth * scale);
  const H = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, W, H);
  // unsharp mask
  const blurred = document.createElement('canvas');
  blurred.width = W;
  blurred.height = H;
  const bctx = blurred.getContext('2d')!;
  bctx.filter = `blur(${Math.max(1, W / 400)}px)`;
  bctx.drawImage(canvas, 0, 0);
  ctx.globalAlpha = 0.35;
  ctx.globalCompositeOperation = 'difference';
  ctx.drawImage(blurred, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  return canvasToBlob(canvas, 'image/png');
}

export async function imageRecordFromBlob(blob: Blob, extra: Partial<ImageRecord> = {}): Promise<ImageRecord> {
  const img = await loadImage(blob);
  return {
    id: crypto.randomUUID(),
    url: '',
    width: img.naturalWidth,
    height: img.naturalHeight,
    created_at: new Date().toISOString(),
    ...extra,
  } as ImageRecord;
}

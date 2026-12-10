import { useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import { usePrefs } from '../contexts/PrefsContext';

interface Props {
  imageUrl: string;
  onMaskChange: (blob: Blob | null) => void;
  brushSize?: number;
}

/** Paint the region to change. The mask is exported as a transparent PNG. */
export default function MaskCanvas({ imageUrl, onMaskChange, brushSize = 42 }: Props) {
  const { t } = usePrefs();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [brush, setBrush] = useState(brushSize);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      setSize({ w: img.naturalWidth, h: img.naturalHeight });
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      onMaskChange(null);
    };
    img.src = imageUrl;
  }, [imageUrl, onMaskChange]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  };

  const paint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const { x, y } = pos(e);
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    ctx.fillStyle = 'rgba(255, 80, 80, 0.85)';
    ctx.beginPath();
    ctx.arc(x, y, (brush * scale) / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const exportMask = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(canvas, 0, 0);
    const data = ctx.getImageData(0, 0, out.width, out.height);
    for (let i = 0; i < data.data.length; i += 4) {
      const a = data.data[i + 3];
      data.data[i] = 255;
      data.data[i + 1] = 255;
      data.data[i + 2] = 255;
      data.data[i + 3] = a > 20 ? 255 : 0;
    }
    ctx.putImageData(data, 0, 0);
    out.toBlob((b) => onMaskChange(b), 'image/png');
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    onMaskChange(null);
  };

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border border-line bg-black/30">
        <img src={imageUrl} alt="" className="block w-full select-none opacity-90" />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
          onPointerDown={(e) => {
            drawing.current = true;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            paint(e);
          }}
          onPointerMove={(e) => { if (drawing.current) paint(e); }}
          onPointerUp={() => { drawing.current = false; void exportMask(); }}
          onPointerCancel={() => { drawing.current = false; }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-muted">
          {t('studio.brush')}
          <input type="range" min={8} max={120} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
        </label>
        <button type="button" onClick={clear} className="btn btn-ghost text-xs">
          <Eraser className="size-3.5" />
          {t('studio.clearMask')}
        </button>
        <span className="text-[11px] text-muted">
          {size.w}×{size.h}
        </span>
      </div>
      <p className="text-xs text-muted">{t('studio.maskHint')}</p>
    </div>
  );
}

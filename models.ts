export interface TextModelInfo {
  id: string;
  label: string;
  provider: 'horde' | 'pollinations';
  speed: string;
  streaming: 'native' | 'progressive';
  note: string;
  badge: string;
}

// Mirrors server/models.js. Free, keyless models only.
export const TEXT_MODELS: TextModelInfo[] = [
  {
    id: 'auto',
    label: 'Auto — best free model',
    provider: 'horde',
    speed: 'fast',
    streaming: 'progressive',
    note: 'Picks the first online community model.',
    badge: 'Recommended',
  },
  {
    id: 'qwen4-35b',
    label: 'Qwen 4 35B A3B',
    provider: 'horde',
    speed: 'fast',
    streaming: 'progressive',
    note: 'Open weights. Follows instructions well.',
    badge: 'Open weights',
  },
  {
    id: 'gemma-4-31b',
    label: 'Gemma 4 31B',
    provider: 'horde',
    speed: 'fast',
    streaming: 'progressive',
    note: 'Open weights. Strong Arabic and English.',
    badge: 'Open weights',
  },
  {
    id: 'qwen3.8-flash',
    label: 'Qwen 3.8 Flash',
    provider: 'horde',
    speed: 'medium',
    streaming: 'progressive',
    note: 'Open weights. Fast general model, longer queue.',
    badge: 'Open weights',
  },
  {
    id: 'llama-3.2-3b',
    label: 'Llama 3.2 3B Instruct',
    provider: 'horde',
    speed: 'very fast',
    streaming: 'progressive',
    note: 'Small and quick, less depth.',
    badge: 'Open weights',
  },
  {
    id: 'luna-stream',
    label: 'GPT-6 Luna (live streaming)',
    provider: 'pollinations',
    speed: 'fast',
    streaming: 'native',
    note: 'Keyless Pollinations model. 1 reply per 45 s per IP.',
    badge: 'Live tokens',
  },
];

export const IMAGE_ENGINES = [
  {
    id: 'flux',
    label: 'FLUX.1 schnell',
    detail: 'Open weights (Apache-2.0) on a free community GPU · ~5 s',
  },
  {
    id: 'pollinations',
    label: 'NVIDIA Sana',
    detail: 'Keyless Pollinations API · 1 image per 45 s per IP',
  },
  {
    id: 'horde',
    label: 'Community GPU queue',
    detail: 'AI Horde SD / SDXL open weights · free, but queued',
  },
];

export const ASPECT_RATIOS = [
  { id: '1:1', label: '1:1', width: 1024, height: 1024 },
  { id: '16:9', label: '16:9', width: 1280, height: 720 },
  { id: '9:16', label: '9:16', width: 720, height: 1280 },
  { id: '4:3', label: '4:3', width: 1152, height: 864 },
  { id: '3:4', label: '3:4', width: 864, height: 1152 },
  { id: '3:2', label: '3:2', width: 1248, height: 832 },
];

export const RESOLUTIONS = [
  { id: 'sd', label: 'SD · 768', scale: 0.75 },
  { id: 'hd', label: 'HD · 1024', scale: 1 },
  { id: 'fhd', label: 'FHD · 1536', scale: 1.5 },
];

export const IMAGE_STYLES = [
  { id: 'none', en: 'None', ar: 'بدون' },
  { id: 'photorealistic', en: 'Photorealistic', ar: 'واقعي' },
  { id: 'cinematic', en: 'Cinematic', ar: 'سينمائي' },
  { id: 'anime', en: 'Anime', ar: 'أنمي' },
  { id: '3d', en: '3D render', ar: 'ثلاثي الأبعاد' },
  { id: 'fantasy', en: 'Fantasy', ar: 'فانتازيا' },
  { id: 'artistic', en: 'Artistic', ar: 'فني' },
  { id: 'minimal', en: 'Minimal', ar: 'بسيط' },
  { id: 'product', en: 'Product', ar: 'منتج' },
];

export const HORDE_IMAGE_MODELS = [
  { id: 'AlbedoBase XL (SDXL)', label: 'AlbedoBase XL (SDXL)' },
  { id: 'Juggernaut XL', label: 'Juggernaut XL (SDXL)' },
  { id: 'AbsoluteReality', label: 'AbsoluteReality (SD 1.5)' },
  { id: 'Deliberate Inpainting', label: 'Deliberate (SD 1.5)' },
  { id: 'Realistic Vision Inpainting', label: 'Realistic Vision (SD 1.5)' },
  { id: 'Anything v3', label: 'Anything v3 (anime)' },
  { id: 'DreamLikeSamKuvshinov', label: 'DreamLike Sam Kuvshinov' },
];

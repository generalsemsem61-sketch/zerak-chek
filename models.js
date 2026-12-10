// Free, keyless model registry (verified live against the providers on 2026-12-09).
// Pollinations "classic" keyless API currently exposes exactly one text model
// (openai-fast / GPT-6 Luna) and one image model (sana).
// AI Horde (community GPUs) exposes open-weight text + image models anonymously.

export const TEXT_MODELS = [
  {
    id: 'auto',
    label: 'Auto — best free model available',
    provider: 'horde',
    horde: [
      'Qwen/Qwen4-35B-A3B',
      'koboldcpp/gemma-4-31B-it-heretic',
      'Qwen/Qwen3.8-Flash-Next',
      'koboldcpp/Llama-3.2-3B-Instruct',
    ],
    speed: 'fast',
    streaming: 'progressive',
    note: 'Picks the first online community model. Free, no key.',
  },
  {
    id: 'qwen4-35b',
    label: 'Qwen 4 35B A3B (open weights)',
    provider: 'horde',
    horde: ['Qwen/Qwen4-35B-A3B', 'koboldcpp/gemma-4-31B-it-heretic'],
    speed: 'fast',
    streaming: 'progressive',
    note: 'Community GPU. Follows instructions well.',
  },
  {
    id: 'gemma-4-31b',
    label: 'Gemma 4 31B (open weights)',
    provider: 'horde',
    horde: ['koboldcpp/gemma-4-31B-it-heretic', 'Qwen/Qwen4-35B-A3B'],
    speed: 'fast',
    streaming: 'progressive',
    note: 'Community GPU. Strong multilingual (Arabic/English) assistant.',
  },
  {
    id: 'qwen3.8-flash',
    label: 'Qwen 3.8 Flash (open weights)',
    provider: 'horde',
    horde: ['Qwen/Qwen3.8-Flash-Next', 'Qwen/Qwen4-35B-A3B'],
    speed: 'medium',
    streaming: 'progressive',
    note: 'Community GPU. Fast general model, queue can be longer.',
  },
  {
    id: 'llama-3.2-3b',
    label: 'Llama 3.2 3B Instruct (open weights)',
    provider: 'horde',
    horde: ['koboldcpp/Llama-3.2-3B-Instruct', 'koboldcpp/gemma-4-31B-it-heretic'],
    speed: 'very fast',
    streaming: 'progressive',
    note: 'Small model, quickest replies, less depth.',
  },
  {
    id: 'luna-stream',
    label: 'GPT-6 Luna (live token streaming)',
    provider: 'pollinations',
    pollinations: 'openai-fast',
    speed: 'fast',
    streaming: 'native',
    note: 'Keyless Pollinations model. Free tier allows 1 reply per 45 seconds per IP.',
  },
];

export function getTextModel(id) {
  return TEXT_MODELS.find((m) => m.id === id) || TEXT_MODELS[0];
}

// Style presets are prompt engineering only - the underlying weights are unchanged.
export const IMAGE_STYLES = {
  none: '',
  photorealistic: 'photorealistic, shot on a full-frame camera, natural light, sharp focus, 50mm lens, highly detailed',
  cinematic: 'cinematic film still, dramatic lighting, anamorphic lens, shallow depth of field, color graded, 35mm',
  anime: 'anime illustration, clean line art, cel shading, vibrant colors, studio quality key visual',
  '3d': '3D render, octane render, physically based materials, soft global illumination, subsurface scattering',
  fantasy: 'epic fantasy illustration, painterly detail, volumetric light, magical atmosphere, concept art',
  artistic: 'fine art painting, expressive brush strokes, rich texture, gallery quality composition',
  minimal: 'minimalist flat design, clean vector shapes, generous negative space, limited palette',
  product: 'studio product photography, seamless backdrop, softbox lighting, crisp reflections',
};

export const STYLE_IDS = Object.keys(IMAGE_STYLES);

// AI Horde image models (free, anonymous, but queued on community GPUs).
export const HORDE_IMAGE_MODELS = [
  { id: 'AlbedoBase XL (SDXL)', label: 'AlbedoBase XL (SDXL 1.0, open weights)' },
  { id: 'Juggernaut XL', label: 'Juggernaut XL (SDXL finetune)' },
  { id: 'AbsoluteReality', label: 'AbsoluteReality (SD 1.5)' },
  { id: 'Deliberate Inpainting', label: 'Deliberate (SD 1.5)' },
  { id: 'Realistic Vision Inpainting', label: 'Realistic Vision (SD 1.5)' },
  { id: 'Anything v3', label: 'Anything v3 (anime, SD 1.5)' },
  { id: 'DreamLikeSamKuvshinov', label: 'DreamLike Sam Kuvshinov (SD 1.5)' },
];

export const HORDE_TEXT_URL = 'https://aihorde.net/api/v2';
export const HORDE_IMAGE_URL = 'https://aihorde.net/api/v2';
export const POLLINATIONS_TEXT_URL = 'https://text.pollinations.ai/openai';
export const POLLINATIONS_IMAGE_URL = 'https://image.pollinations.ai/prompt';
export const KONTEXT_SPACE = 'https://black-forest-labs-flux-1-kontext-dev.hf.space';
export const FINEGRAIN_SPACE = 'https://finegrain-finegrain-image-enhancer.hf.space';
export const FLUX_SCHNELL_SPACE = 'https://black-forest-labs-flux-1-schnell.hf.space';

export function hordeHeaders() {
  return {
    'Content-Type': 'application/json',
    // Anonymous key is the documented keyless value. A free personal key can be set
    // server-side (AI_HORDE_API_KEY) to get better queue priority - never paid.
    apikey: process.env.AI_HORDE_API_KEY || '0000000000',
    'Client-Agent': 'zerak-gpt:1.0:free-tier',
    'User-Agent': 'zerak-gpt/1.0 (+free-tier)',
  };
}

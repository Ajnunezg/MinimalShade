import type { EffectSpec, ShaderControlSpec, ShaderPreset, ShaderStudioState, Vec3 } from '../types';

export const CONTROL_COUNT = 32;
export const STUDIO_COLOR_COUNT = 8;

const pct = (value: number) => `${Math.round(value * 100)}%`;
const scalar = (value: number) => `${value.toFixed(2)}×`;
const signed = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
const stops = (value: number) => `${value.toFixed(2)} stops`;

export const STUDIO_COLOR_LABELS = [
  'Shadow ink',
  'Base color',
  'Mid tone',
  'Highlight',
  'Rim color',
  'Glow color',
  'Metal tint',
  'Edge accent'
] as const;

export const BASE_CONTROLS: readonly ShaderControlSpec[] = [
  {
    id: 'intensity',
    uniformIndex: 0,
    label: 'Effect intensity',
    description: 'Master amount for the active kernel: pushes color, energy, and final presence without recompiling the shader.',
    kind: 'range',
    view: 'basic',
    group: 'material',
    min: 0.15,
    max: 1.85,
    step: 0.01,
    default: 1,
    valueLabel: scalar
  },
  {
    id: 'motion-speed',
    uniformIndex: 1,
    label: 'Motion speed',
    description: 'Scales shader time before it reaches GLSL, so every animated preset can be slowed to editorial calm or pushed into launch energy.',
    kind: 'range',
    view: 'basic',
    group: 'motion',
    min: 0,
    max: 2.4,
    step: 0.01,
    default: 1,
    valueLabel: scalar
  },
  {
    id: 'world-scale',
    uniformIndex: 2,
    label: 'World scale',
    description: 'Zooms the shader coordinate system shared by all kernels. Lower values feel macro and molten; higher values reveal fine structure.',
    kind: 'range',
    view: 'basic',
    group: 'motion',
    min: 0.55,
    max: 1.85,
    step: 0.01,
    default: 1,
    valueLabel: scalar
  },
  {
    id: 'contrast',
    uniformIndex: 3,
    label: 'Contrast curve',
    description: 'Final filmic contrast applied after the shader pass, useful for brand marks that need stronger silhouette separation.',
    kind: 'range',
    view: 'basic',
    group: 'finish',
    min: 0.55,
    max: 1.75,
    step: 0.01,
    default: 1,
    valueLabel: scalar
  },
  {
    id: 'glow-bloom',
    uniformIndex: 4,
    label: 'Glow / bloom',
    description: 'Bounded bloom lift from bright pixels: glow, aura, neon spill, and glossy material presence.',
    kind: 'range',
    view: 'basic',
    group: 'light',
    min: 0,
    max: 1.8,
    step: 0.01,
    default: 0.22,
    valueLabel: pct
  },
  {
    id: 'film-grain',
    uniformIndex: 5,
    label: 'Micro grain',
    description: 'Animated dither/grain finish that prevents flat gradients and gives exported stills a photographic skin.',
    kind: 'range',
    view: 'ultra',
    group: 'finish',
    min: 0,
    max: 0.22,
    step: 0.002,
    default: 0.012,
    valueLabel: (value) => `${Math.round(value * 1000)}‰`
  },
  {
    id: 'saturation',
    uniformIndex: 6,
    label: 'Saturation',
    description: 'Final perceptual saturation. Pull it down for luxury/editorial; push it up for social/video thumbnails.',
    kind: 'range',
    view: 'basic',
    group: 'color',
    min: 0,
    max: 1.95,
    step: 0.01,
    default: 1,
    valueLabel: scalar
  },
  {
    id: 'hue-phase',
    uniformIndex: 7,
    label: 'Hue phase',
    description: 'Rotates the final color basis while preserving luminance, making brand tint exploration instant.',
    kind: 'range',
    view: 'basic',
    group: 'color',
    min: -0.5,
    max: 0.5,
    step: 0.005,
    default: 0,
    valueLabel: signed
  },
  {
    id: 'edge-energy',
    uniformIndex: 8,
    label: 'Edge energy',
    description: 'Boosts contour/rim vocabulary in the shared post pass and exposes more silhouette structure after cutout.',
    kind: 'range',
    view: 'basic',
    group: 'light',
    min: 0,
    max: 1.8,
    step: 0.01,
    default: 0.42,
    valueLabel: pct
  },
  {
    id: 'detail-softness',
    uniformIndex: 9,
    label: 'Detail softness',
    description: 'Softens or sharpens the final response. Pair with world scale for macro pearl versus fine electric detail.',
    kind: 'range',
    view: 'ultra',
    group: 'material',
    min: 0,
    max: 1.4,
    step: 0.01,
    default: 0.5,
    valueLabel: pct
  },
  {
    id: 'pointer-reactivity',
    uniformIndex: 10,
    label: 'Pointer reactivity',
    description: 'Controls how much the live pointer modulates the final light field; keep low for background loops, high for interactive websites.',
    kind: 'range',
    view: 'ultra',
    group: 'motion',
    min: 0,
    max: 1.5,
    step: 0.01,
    default: 0.55,
    valueLabel: pct
  },
  {
    id: 'background-mix',
    uniformIndex: 11,
    label: 'Background mix',
    description: 'Composites the selected solid color or shader background behind cut-out subjects and subtly into field-only kernels.',
    kind: 'range',
    view: 'basic',
    group: 'background',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0.72,
    valueLabel: pct
  },
  {
    id: 'matte-threshold',
    uniformIndex: 12,
    label: 'Matte threshold',
    description: 'Fine-tunes alpha/luminance subject extraction for opaque JPGs and browser/FAL cutouts.',
    kind: 'range',
    view: 'basic',
    group: 'subject',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0,
    valueLabel: pct
  },
  {
    id: 'matte-feather',
    uniformIndex: 13,
    label: 'Matte feather',
    description: 'Expands or tightens subject edges after upload/cutout so brand marks can be crisp and portraits can stay soft.',
    kind: 'range',
    view: 'basic',
    group: 'subject',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0,
    valueLabel: pct
  },
  {
    id: 'background-scale',
    uniformIndex: 14,
    label: 'Background scale',
    description: 'Scales procedural shader backgrounds independently from the foreground kernel.',
    kind: 'range',
    view: 'ultra',
    group: 'background',
    min: 0.5,
    max: 2,
    step: 0.01,
    default: 1,
    valueLabel: scalar
  },
  {
    id: 'vignette',
    uniformIndex: 15,
    label: 'Vignette / focus falloff',
    description: 'Art-directed edge falloff for hero sections, thumbnails, and wallpaper loops.',
    kind: 'range',
    view: 'basic',
    group: 'finish',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0.42,
    valueLabel: pct
  },
  {
    id: 'material-gloss',
    uniformIndex: 16,
    label: 'Material gloss',
    description: 'Specular skin over chrome, glass, pearl, and object relight materials.',
    kind: 'range',
    view: 'ultra',
    group: 'material',
    min: 0,
    max: 1.8,
    step: 0.01,
    default: 0.45,
    valueLabel: pct
  },
  {
    id: 'metallic-mirror',
    uniformIndex: 17,
    label: 'Metallic mirror',
    description: 'Mixes the output toward the metal tint color with luminance-preserving chrome behavior.',
    kind: 'range',
    view: 'ultra',
    group: 'material',
    min: 0,
    max: 1.4,
    step: 0.01,
    default: 0.18,
    valueLabel: pct
  },
  {
    id: 'refraction-bend',
    uniformIndex: 18,
    label: 'Refraction bend',
    description: 'Bends background/material sampling with local contrast for glass, liquid, heat, and pearl reads.',
    kind: 'range',
    view: 'ultra',
    group: 'material',
    min: 0,
    max: 1.5,
    step: 0.01,
    default: 0.22,
    valueLabel: pct
  },
  {
    id: 'anisotropy',
    uniformIndex: 19,
    label: 'Anisotropy',
    description: 'Adds directional brushed/specular streak behavior for metal, silk, ink, and plasma kernels.',
    kind: 'range',
    view: 'ultra',
    group: 'material',
    min: 0,
    max: 1.5,
    step: 0.01,
    default: 0.2,
    valueLabel: pct
  },
  {
    id: 'fluidity',
    uniformIndex: 20,
    label: 'Fluidity / viscosity',
    description: 'Shared coordinate-flow deformation: lower reads dense/mineral, higher reads smoke/liquid.',
    kind: 'range',
    view: 'ultra',
    group: 'motion',
    min: 0,
    max: 1.8,
    step: 0.01,
    default: 0.38,
    valueLabel: pct
  },
  {
    id: 'turbulence',
    uniformIndex: 21,
    label: 'Turbulence amount',
    description: 'Injects controllable noise warp into the shared UV system so every shader gets a real field knob.',
    kind: 'range',
    view: 'ultra',
    group: 'motion',
    min: 0,
    max: 1.8,
    step: 0.01,
    default: 0.28,
    valueLabel: pct
  },
  {
    id: 'grain-scale',
    uniformIndex: 22,
    label: 'Grain scale',
    description: 'Size/frequency of dither and granular finish, independent from grain strength.',
    kind: 'range',
    view: 'ultra',
    group: 'finish',
    min: 0.2,
    max: 4,
    step: 0.01,
    default: 1,
    valueLabel: scalar
  },
  {
    id: 'color-band-sharpness',
    uniformIndex: 23,
    label: 'Color band sharpness',
    description: 'Controls how hard the palette ramp snaps between actual color anchors.',
    kind: 'range',
    view: 'ultra',
    group: 'color',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0.25,
    valueLabel: pct
  },
  {
    id: 'palette-warp',
    uniformIndex: 24,
    label: 'Palette warp',
    description: 'Warps the color ramp before lookup for oil-slick, aurora, thermal, and material streak variation.',
    kind: 'range',
    view: 'ultra',
    group: 'color',
    min: 0,
    max: 1.4,
    step: 0.01,
    default: 0.18,
    valueLabel: pct
  },
  {
    id: 'custom-color-strength',
    uniformIndex: 25,
    label: 'Actual color override',
    description: 'Blends every shader toward the eight editable Studio color chips. Set to 100% for literal brand/material colors.',
    kind: 'range',
    view: 'basic',
    group: 'color',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0.55,
    valueLabel: pct
  },
  {
    id: 'accent-split',
    uniformIndex: 26,
    label: 'Accent split',
    description: 'Pushes rim/glow/edge colors apart for chromatic glass, heat maps, aurora, and social hero art.',
    kind: 'range',
    view: 'ultra',
    group: 'color',
    min: 0,
    max: 1.3,
    step: 0.01,
    default: 0.18,
    valueLabel: pct
  },
  {
    id: 'shadow-crush',
    uniformIndex: 27,
    label: 'Shadow crush',
    description: 'Dark-end density control for premium black, smoky depth, and stronger object silhouette.',
    kind: 'range',
    view: 'ultra',
    group: 'finish',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0.18,
    valueLabel: stops
  },
  {
    id: 'highlight-rolloff',
    uniformIndex: 28,
    label: 'Highlight rolloff',
    description: 'Controls bright-end compression: soft porcelain, hard chrome, or electric clipping.',
    kind: 'range',
    view: 'ultra',
    group: 'light',
    min: 0,
    max: 1.6,
    step: 0.01,
    default: 0.45,
    valueLabel: pct
  },
  {
    id: 'rim-light',
    uniformIndex: 29,
    label: 'Rim light',
    description: 'Uses the editable rim/edge colors to add silhouette lighting around subjects and local shader contours.',
    kind: 'range',
    view: 'ultra',
    group: 'light',
    min: 0,
    max: 1.8,
    step: 0.01,
    default: 0.32,
    valueLabel: pct
  },
  {
    id: 'mask-expansion',
    uniformIndex: 30,
    label: 'Mask expansion',
    description: 'Grows or shrinks the computed subject mask after thresholding, useful for halos, stickers, and product cutouts.',
    kind: 'range',
    view: 'ultra',
    group: 'subject',
    min: -0.5,
    max: 0.5,
    step: 0.01,
    default: 0,
    valueLabel: signed
  },
  {
    id: 'background-parallax',
    uniformIndex: 31,
    label: 'Background parallax',
    description: 'Offsets shader backgrounds against pointer and refraction so the subject sits in a real material scene.',
    kind: 'range',
    view: 'ultra',
    group: 'background',
    min: 0,
    max: 1.2,
    step: 0.01,
    default: 0.25,
    valueLabel: pct
  }
];

const SIGNATURE_LABELS: Record<string, Partial<Record<number, Pick<ShaderControlSpec, 'label' | 'description'>>>> = {
  'logo-liquid-metal': {
    0: { label: 'Mercury pressure', description: 'How hard the chrome stripes bite into the uploaded mark.' },
    4: { label: 'Specular bloom', description: 'Chrome highlight lift for launch-card shine.' },
    8: { label: 'Stripe edge energy', description: 'Extra rim pressure around logo contours.' }
  },
  'asset-pulse-border': {
    0: { label: 'Pulse amplitude', description: 'Master pulse strength around the live silhouette.' },
    4: { label: 'Neon spill', description: 'Outer glow carried beyond the subject edge.' },
    8: { label: 'Border thickness feel', description: 'Perceived contour energy for arbitrary logos/text.' }
  },
  'asset-gem-smoke': {
    0: { label: 'Smoke density', description: 'How thick the colored vapor feels inside and outside the subject.' },
    9: { label: 'Vapor softness', description: 'Balances cloudy softness against gem-like detail.' }
  },
  'image-heatmap': {
    0: { label: 'Thermal drive', description: 'Intensity of heat waves and contour energy.' },
    7: { label: 'Thermal hue phase', description: 'Shifts the false-color ramp while preserving luminance order.' }
  },
  'field-thin-film-iridescence': {
    7: { label: 'Interference phase', description: 'Rotates the spectral thin-film response.' },
    2: { label: 'Film thickness scale', description: 'Zooms the thickness bands for soap-bubble versus oil-slick reads.' }
  },
  'field-caustic-lattice': {
    2: { label: 'Caustic cell scale', description: 'Controls the apparent size of folded light cells.' },
    4: { label: 'Photon bloom', description: 'Brightness lift for lattice focal points.' }
  },
  'voltaic-plasma': {
    0: { label: 'Plasma charge', description: 'Master energy through the dielectric-breakdown channels.' },
    4: { label: 'Arc bloom', description: 'Glow around raymarched plasma filaments.' }
  },
  'nacre-iridescence': {
    7: { label: 'Spectral phase', description: 'Hue rotation that preserves the nacre luminance shell.' },
    2: { label: 'Shell groove scale', description: 'Macro/micro control over the nacre interference field.' }
  }
};

export function defaultControlValues(): number[] {
  const values = Array.from({ length: CONTROL_COUNT }, (_, index) => BASE_CONTROLS.find((control) => control.uniformIndex === index)?.default ?? 0);
  return values;
}

export function createStudioState(preset: ShaderPreset): ShaderStudioState {
  return {
    controls: defaultControlValues(),
    palette: clonePalette(preset.palette),
    backgroundMode: 'none',
    backgroundColor: [0.015, 0.012, 0.028],
    backgroundPresetId: 'field-mercury-sheet'
  };
}

export function clonePalette(palette: readonly [Vec3, Vec3, Vec3, Vec3]): Vec3[] {
  const base = palette.map((color) => [color[0], color[1], color[2]] as Vec3);
  const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] * (1 - t) + b[0] * t,
    a[1] * (1 - t) + b[1] * t,
    a[2] * (1 - t) + b[2] * t
  ];
  const lift = (color: Vec3, amount: number): Vec3 => [
    Math.max(0, Math.min(1, color[0] + amount)),
    Math.max(0, Math.min(1, color[1] + amount)),
    Math.max(0, Math.min(1, color[2] + amount))
  ];
  return [
    base[0],
    base[1],
    base[2],
    base[3],
    mix(base[2], base[3], 0.68),
    lift(base[3], 0.1),
    mix(base[0], base[1], 0.58),
    mix(base[1], base[3], 0.5)
  ];
}

export function controlsForPreset(preset: ShaderPreset, effect?: EffectSpec | null): ShaderControlSpec[] {
  const signature = SIGNATURE_LABELS[preset.id] ?? {};
  const category = effect?.category ?? (preset.tags.includes('logo') ? 'logo' : preset.tags.includes('image') ? 'image' : preset.tags.includes('object') ? 'object' : 'effect');
  return BASE_CONTROLS.map((control) => {
    const override = signature[control.uniformIndex];
    const tunedDefault = defaultForCategory(control, category);
    return {
      ...control,
      ...override,
      default: tunedDefault ?? control.default
    };
  });
}

function defaultForCategory(control: ShaderControlSpec, category: EffectSpec['category'] | 'field' | 'logo' | 'image' | 'object'): number | null {
  if (control.id === 'matte-threshold' && (category === 'image' || category === 'asset')) return 0.06;
  if (control.id === 'matte-feather' && category === 'logo') return 0.02;
  if (control.id === 'background-mix' && category === 'effect') return 0.35;
  if (control.id === 'glow-bloom' && category === 'logo') return 0.34;
  return null;
}

export function resetControlsForPreset(preset: ShaderPreset, effect?: EffectSpec | null): number[] {
  const values = defaultControlValues();
  for (const control of controlsForPreset(preset, effect)) values[control.uniformIndex] = control.default;
  return values;
}

export function vec3ToHex(color: Vec3): string {
  return `#${color.map((channel) => Math.round(Math.max(0, Math.min(1, channel)) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function hexToVec3(hex: string): Vec3 {
  const normalized = hex.trim().replace(/^#/, '');
  const full = normalized.length === 3 ? normalized.split('').map((ch) => ch + ch).join('') : normalized.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function formatControlValue(control: ShaderControlSpec, value: number): string {
  return control.valueLabel ? control.valueLabel(value) : String(value);
}

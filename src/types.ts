export type Vec3 = readonly [number, number, number];

export interface ShaderUniformSpec {
  name: string;
  type: 'float' | 'vec2' | 'vec3' | 'vec4' | 'sampler2D';
  description: string;
}

export type ShaderControlView = 'basic' | 'ultra';
export type ShaderControlKind = 'range' | 'toggle';
export type BackgroundMode = 'none' | 'color' | 'shader';
export type CutoutProvider = 'mediapipe-local' | 'saliency-local' | 'fal-birefnet';

export interface ShaderControlSpec {
  id: string;
  uniformIndex: number;
  label: string;
  description: string;
  kind: ShaderControlKind;
  view: ShaderControlView;
  group: 'motion' | 'material' | 'light' | 'color' | 'subject' | 'background' | 'finish';
  min: number;
  max: number;
  step: number;
  default: number;
  valueLabel?: (value: number) => string;
}

export interface ShaderStudioState {
  controls: number[];
  palette: Vec3[];
  backgroundMode: BackgroundMode;
  backgroundColor: Vec3;
  backgroundPresetId: string | null;
}

export interface ShaderPreset {
  id: string;
  name: string;
  tagline: string;
  description: string;
  fragmentShader: string;
  palette: readonly [Vec3, Vec3, Vec3, Vec3];
  seed: number;
  uniforms: ShaderUniformSpec[];
  tags: string[];
  controls?: ShaderControlSpec[];
  referenceImage?: string;
  referencePrompt?: string;
  researchNotes?: string[];
}

export type EffectCategory = 'asset' | 'image' | 'logo' | 'object' | 'effect';
export type AssetKind = 'image' | 'logo' | 'object' | 'none';

export interface EffectSpec {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: EffectCategory;
  assetKind: AssetKind;
  usesAsset: boolean;
  preset: ShaderPreset;
  referenceImage?: string;
  referencePrompt?: string;
  researchNotes?: string[];
}

export interface CompiledShaderBrief {
  preset: ShaderPreset;
  prompt: string;
  imaginePrompt: string;
  rationale: string[];
}

export interface WebGLStatus {
  ok: boolean;
  message: string;
  compileMs: number;
}

export interface PerfSnapshot {
  fps: number;
  frame: number;
  compileMs: number;
  resolutionScale: number;
}

export interface HermesImageResult {
  ok: boolean;
  image?: string;
  raw?: string;
  error?: string;
}

export interface HermesShaderResult {
  ok: boolean;
  preset?: ShaderPreset;
  raw?: string;
  error?: string;
}

export interface FalCutoutResult {
  ok: boolean;
  imageDataUrl?: string;
  imageUrl?: string;
  maskUrl?: string;
  model?: string;
  raw?: unknown;
  error?: string;
}

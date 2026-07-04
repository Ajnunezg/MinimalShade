export type Vec3 = readonly [number, number, number];

export interface ShaderUniformSpec {
  name: string;
  type: 'float' | 'vec2' | 'vec3' | 'vec4' | 'sampler2D';
  description: string;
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

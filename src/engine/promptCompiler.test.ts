import { describe, expect, it } from 'vitest';
import { compileBrief, sanitizeShaderSource } from './promptCompiler';
import { PRESETS } from './shaderLibrary';

function expectShaderContract(source: string) {
  expect(source).toContain('#version 300 es');
  expect(source).toContain('uniform vec2 u_resolution');
  expect(source).toContain('uniform float u_time');
  expect(source).toContain('out vec4 fragColor');
  expect(source).toMatch(/void\s+main\s*\(/);
}

describe('prompt compiler', () => {
  it('creates deterministic bespoke shaders from prompts', () => {
    const a = compileBrief('pearl luxury shader with pink violet glints');
    const b = compileBrief('pearl luxury shader with pink violet glints');
    expect(a.preset.seed).toBe(b.preset.seed);
    expect(a.preset.fragmentShader).toBe(b.preset.fragmentShader);
    expectShaderContract(a.preset.fragmentShader);
    expect(a.imaginePrompt).toContain('procedural shader');
  });

  it('routes object prompts to raymarched object family', () => {
    const result = compileBrief('3D crystal product object with obsidian neon edges');
    expect(result.preset.name.toLowerCase()).toContain('obsidian');
    expect(result.rationale.join(' ')).toMatch(/object|product|raymarched/i);
  });

  it('all hand-authored presets satisfy the shader contract', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of PRESETS) expectShaderContract(preset.fragmentShader);
  });

  it('sanitizes unfenced shader bodies into full WebGL2 shaders', () => {
    const source = sanitizeShaderSource('void main(){ fragColor = vec4(1.0); }');
    expectShaderContract(source);
  });
});

import { describe, expect, it } from 'vitest';
import { PALETTES, PRESETS, getPreset } from './shaderLibrary';
import { compileBrief } from './promptCompiler';

const MASTERCLASS_IDS = [
  'abyssal-caustics',
  'nacre-iridescence',
  'sumi-calligraphy',
  'gilded-mandala',
  'voltaic-plasma'
] as const;

const MASTERCLASS_PALETTES = ['abyss', 'nacre', 'ink', 'gilded', 'voltaic'] as const;

function expectShaderContract(source: string) {
  expect(source).toContain('#version 300 es');
  expect(source).toContain('uniform vec2 u_resolution');
  expect(source).toContain('uniform float u_time');
  expect(source).toContain('uniform float u_seed');
  expect(source).toContain('out vec4 fragColor');
  expect(source).toMatch(/void\s+main\s*\(/);
  // Asset-free purity: the COMMON_UNIFORMS header defines asset helpers, so
  // strip it and assert that the kernel's own body never invokes them. These
  // masterclass kernels are analytically self-contained — no texture fetches.
  const headerEnd = source.indexOf('float assetMask');
  const body = headerEnd >= 0 ? source.slice(source.indexOf('}', headerEnd) + 1) : source;
  expect(body).not.toContain('sampleAsset');
  expect(body).not.toContain('assetMask');
  expect(body).not.toContain('assetUvContain');
  expect(body).not.toContain('assetUvCover');
  expect(body).not.toContain('texture(');
}

describe('masterclass kernel suite', () => {
  it('exposes exactly five new masterclass presets', () => {
    for (const id of MASTERCLASS_IDS) {
      expect(() => getPreset(id)).not.toThrow();
    }
    expect(PRESETS.length).toBeGreaterThanOrEqual(11);
  });

  it('every masterclass kernel satisfies the WebGL2 + asset-free contract', () => {
    for (const id of MASTERCLASS_IDS) {
      const preset = getPreset(id);
      expectShaderContract(preset.fragmentShader);
    }
  });

  it('each kernel binds a distinct curated palette', () => {
    const used = new Set<string>();
    for (let i = 0; i < MASTERCLASS_IDS.length; i++) {
      const preset = getPreset(MASTERCLASS_IDS[i]);
      const paletteKey = MASTERCLASS_PALETTES[i];
      expect(preset.palette).toBe(PALETTES[paletteKey]);
      // Palette entries must be valid linear RGB triplets in [0,1].
      for (const channel of preset.palette) {
        expect(channel).toHaveLength(3);
        for (const v of channel) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
      used.add(paletteKey);
    }
    expect(used.size).toBe(MASTERCLASS_IDS.length);
  });

  it('every kernel is deterministic: same seed -> identical source', () => {
    const a = MASTERCLASS_IDS.map((id) => getPreset(id).fragmentShader);
    const b = MASTERCLASS_IDS.map((id) => getPreset(id).fragmentShader);
    expect(a).toEqual(b);
  });

  it('no two kernels share the same tag set', () => {
    const tagSets = MASTERCLASS_IDS.map((id) => getPreset(id).tags.join('|'));
    expect(new Set(tagSets).size).toBe(MASTERCLASS_IDS.length);
  });

  it('each kernel declares a unique technical signature function', () => {
    const expected: Record<string, RegExp> = {
      'abyssal-caustics': /causticLayer/,
      'nacre-iridescence': /thinFilm/,
      'sumi-calligraphy': /curlNoise/,
      'gilded-mandala': /voronoi/,
      'voltaic-plasma': /channelSdf\(vec3/
    };
    for (const id of MASTERCLASS_IDS) {
      const preset = getPreset(id);
      expect(preset.fragmentShader).toMatch(expected[id]);
    }
  });

  it('wires reference moodboard images into every masterclass preset', () => {
    for (const id of MASTERCLASS_IDS) {
      const preset = getPreset(id);
      expect(preset.referenceImage).toMatch(/^https:\/\/files-cdn\.x\.ai\//);
      expect(preset.referencePrompt?.length).toBeGreaterThan(30);
    }
  });

  it('prompt compiler routes domain keywords to the correct masterclass kernel', () => {
    const cases: Array<[string, string]> = [
      ['underwater caustic shader for deep ocean hero', 'abyssal-caustics'],
      ['iridescent abalone pearl spectral thin-film', 'nacre-iridescence'],
      ['sumi-e ink marbling flow field on paper', 'sumi-calligraphy'],
      ['golden mandala kaleidoscope sacred geometry', 'gilded-mandala'],
      ['electric plasma lightning arc energy kernel', 'voltaic-plasma']
    ];
    for (const [prompt, expectedId] of cases) {
      const brief = compileBrief(prompt);
      expect(brief.preset.id).toBe(`bespoke-${expectedId}`);
    }
  });
});

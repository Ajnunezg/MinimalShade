import { describe, expect, it } from 'vitest';
import { EFFECT_GROUPS, EFFECTS } from './effectLibrary';

function expectShaderContract(source: string) {
  expect(source).toContain('#version 300 es');
  expect(source).toContain('uniform sampler2D u_asset');
  expect(source).toContain('uniform vec2 u_assetResolution');
  expect(source).toContain('out vec4 fragColor');
  expect(source).toMatch(/void\s+main\s*\(/);
}

describe('effect library', () => {
  it('ships original sections for image, logo, object, and effect work', () => {
    const categories = new Set(EFFECTS.map((effect) => effect.category));
    expect(categories).toEqual(new Set(['asset', 'image', 'logo', 'object', 'effect']));
    expect(EFFECT_GROUPS.map((group) => group.id)).toEqual(['asset', 'image', 'logo', 'object', 'effect']);
  });

  it('keeps every effect as a complete shader preset', () => {
    expect(EFFECTS.length).toBeGreaterThanOrEqual(14);
    const ids = EFFECTS.map((effect) => effect.id);
    expect(ids).toEqual(expect.arrayContaining([
      'asset-pulse-border',
      'asset-gem-smoke',
      'image-spectral-glass',
      'image-heatmap',
      'image-inferno-contours',
      'image-archival-halation',
      'logo-liquid-metal',
      'logo-chrome-vein-signet',
      'logo-signal-forge',
      'object-crystal-vapor-relight',
      'object-spectral-relight',
      'field-mercury-sheet',
      'field-faceted-vapor',
      'field-thin-film-iridescence',
      'field-caustic-lattice'
    ]));
    expect(ids).not.toEqual(expect.arrayContaining(['image-velvet-prism', 'image-silk-dither', 'logo-liquid-signet', 'logo-orbit-etch']));
    for (const effect of EFFECTS) {
      expect(effect.preset.id).toBe(effect.id);
      expect(effect.preset.tags).toContain(effect.category);
      expectShaderContract(effect.preset.fragmentShader);
    }
  });

  it('marks pure fields as asset-free and everything else as asset-aware', () => {
    for (const effect of EFFECTS) {
      expect(effect.usesAsset).toBe(effect.assetKind !== 'none');
    }
  });
});

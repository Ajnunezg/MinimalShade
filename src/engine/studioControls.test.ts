import { describe, expect, it } from 'vitest';
import { EFFECTS } from './effectLibrary';
import { PRESETS } from './shaderLibrary';
import { CONTROL_COUNT, controlsForPreset, defaultControlValues, hexToVec3, resetControlsForPreset, vec3ToHex } from './studioControls';

describe('studio shader controls', () => {
  it('exposes a complete 32-lane control ABI with stable uniform indices', () => {
    const controls = controlsForPreset(EFFECTS[0].preset, EFFECTS[0]);
    expect(controls).toHaveLength(CONTROL_COUNT);
    expect(new Set(controls.map((control) => control.uniformIndex)).size).toBe(CONTROL_COUNT);
    expect(controls.map((control) => control.uniformIndex).sort((a, b) => a - b)).toEqual(Array.from({ length: CONTROL_COUNT }, (_, index) => index));
    expect(controls.some((control) => control.view === 'basic')).toBe(true);
    expect(controls.some((control) => control.view === 'ultra')).toBe(true);
  });

  it('keeps every default inside its slider range', () => {
    for (const preset of PRESETS) {
      const values = resetControlsForPreset(preset, null);
      const controls = controlsForPreset(preset, null);
      expect(values).toHaveLength(CONTROL_COUNT);
      for (const control of controls) {
        const value = values[control.uniformIndex];
        expect(value).toBeGreaterThanOrEqual(control.min);
        expect(value).toBeLessThanOrEqual(control.max);
      }
    }
  });

  it('adds signature labels for hero effects without changing the ABI', () => {
    const liquidMetal = EFFECTS.find((effect) => effect.id === 'logo-liquid-metal');
    expect(liquidMetal).toBeTruthy();
    const controls = controlsForPreset(liquidMetal!.preset, liquidMetal);
    expect(controls.find((control) => control.uniformIndex === 0)?.label).toBe('Mercury pressure');
    expect(defaultControlValues()).toHaveLength(CONTROL_COUNT);
  });

  it('round-trips palette colors through hex strings', () => {
    expect(vec3ToHex([1, 0.25, 0])).toBe('#ff4000');
    const color = hexToVec3('#8080ff');
    expect(color[0]).toBeCloseTo(128 / 255, 4);
    expect(color[1]).toBeCloseTo(128 / 255, 4);
    expect(color[2]).toBeCloseTo(1, 4);
  });
});

import { describe, expect, it } from 'vitest';
import { makeMetalNotes, makeReactThreeFiberSnippet, makeStandaloneHtml } from './exporters';
import { PRESETS } from './shaderLibrary';

describe('exporters', () => {
  const preset = PRESETS[0];

  it('exports a standalone wallpaper html document', () => {
    const html = makeStandaloneHtml(preset);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('webgl2');
    expect(html).toContain(preset.name);
    expect(html).toContain('requestAnimationFrame');
  });

  it('exports a React Three Fiber snippet', () => {
    const snippet = makeReactThreeFiberSnippet(preset);
    expect(snippet).toContain('@react-three/fiber');
    expect(snippet).toContain('shaderMaterial');
    expect(snippet).toContain('u_time');
  });

  it('exports Metal port notes', () => {
    const notes = makeMetalNotes(preset);
    expect(notes).toContain('Metal / Core Image');
    expect(notes).toContain('float2 u_resolution');
    expect(notes).toContain(preset.fragmentShader.slice(0, 30));
  });
});

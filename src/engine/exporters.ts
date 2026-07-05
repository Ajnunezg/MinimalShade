import type { ShaderPreset } from '../types';

function escapeHtml(input: string): string {
  return input.replace(/[&<>'"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]!));
}

export function makeStandaloneHtml(preset: ShaderPreset): string {
  const shaderJson = JSON.stringify(preset.fragmentShader);
  const paletteJson = JSON.stringify(preset.palette);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(preset.name)} · MinimalShade Export</title>
<style>
  html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#05030a;color:white;font-family:-apple-system,BlinkMacSystemFont,Inter,system-ui,sans-serif}
  canvas{display:block;width:100vw;height:100vh}
  .badge{position:fixed;left:18px;bottom:16px;padding:8px 11px;border:1px solid rgba(255,255,255,.18);border-radius:999px;background:rgba(0,0,0,.28);backdrop-filter:blur(16px);font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.72}
</style>
</head>
<body>
<canvas id="shader"></canvas><div class="badge">${escapeHtml(preset.name)}</div>
<script type="module">
const fragmentShader = ${shaderJson};
const palette = ${paletteJson};
const seed = ${JSON.stringify(preset.seed)};
const canvas = document.getElementById('shader');
const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance' });
if (!gl) throw new Error('WebGL2 unavailable');
const vertexShader = '#version 300 es\nprecision highp float;\nconst vec2 verts[3]=vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.));\nout vec2 v_uv;\nvoid main(){vec2 p=verts[gl_VertexID];v_uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
function compile(type, source){ const shader=gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader); if(!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'compile failed'); return shader; }
const program = gl.createProgram();
gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexShader));
gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentShader));
gl.linkProgram(program); if(!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'link failed');
gl.useProgram(program);
const uniforms = { resolution: gl.getUniformLocation(program, 'u_resolution'), mouse: gl.getUniformLocation(program, 'u_mouse'), time: gl.getUniformLocation(program, 'u_time'), seed: gl.getUniformLocation(program, 'u_seed'), p0: gl.getUniformLocation(program, 'u_palette0'), p1: gl.getUniformLocation(program, 'u_palette1'), p2: gl.getUniformLocation(program, 'u_palette2'), p3: gl.getUniformLocation(program, 'u_palette3'), asset: gl.getUniformLocation(program, 'u_asset'), hasAsset: gl.getUniformLocation(program, 'u_hasAsset'), assetResolution: gl.getUniformLocation(program, 'u_assetResolution') };
const texture = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255])); gl.uniform1i(uniforms.asset, 0); gl.uniform1f(uniforms.hasAsset, 0); gl.uniform2f(uniforms.assetResolution, 1, 1);
let mouse = [0.5,0.5]; addEventListener('pointermove', e => { mouse = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; });
function resize(){ const dpr=Math.min(devicePixelRatio||1,2); canvas.width=Math.floor(innerWidth*dpr); canvas.height=Math.floor(innerHeight*dpr); gl.viewport(0,0,canvas.width,canvas.height); }
addEventListener('resize', resize); resize();
const start = performance.now();
function frame(){ const t=(performance.now()-start)/1000; gl.uniform2f(uniforms.resolution, canvas.width, canvas.height); gl.uniform2f(uniforms.mouse, mouse[0], mouse[1]); gl.uniform1f(uniforms.time, t); gl.uniform1f(uniforms.seed, seed); gl.uniform3fv(uniforms.p0, palette[0]); gl.uniform3fv(uniforms.p1, palette[1]); gl.uniform3fv(uniforms.p2, palette[2]); gl.uniform3fv(uniforms.p3, palette[3]); gl.drawArrays(gl.TRIANGLES,0,3); requestAnimationFrame(frame); }
frame();
</script>
</body>
</html>`;
}

export function makeReactThreeFiberSnippet(preset: ShaderPreset): string {
  return `import { useRef } from 'react';
import { shaderMaterial } from '@react-three/drei';
import { extend, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const fragmentShader = ${JSON.stringify(preset.fragmentShader)};
const vertexShader = \`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }\`;

const MinimalShadeMaterial = shaderMaterial({
  u_time: 0,
  u_resolution: new THREE.Vector2(1024, 1024),
  u_mouse: new THREE.Vector2(0.5, 0.5),
  u_seed: ${preset.seed},
  u_palette0: new THREE.Color(${preset.palette[0].join(', ')}),
  u_palette1: new THREE.Color(${preset.palette[1].join(', ')}),
  u_palette2: new THREE.Color(${preset.palette[2].join(', ')}),
  u_palette3: new THREE.Color(${preset.palette[3].join(', ')}),
  u_asset: new THREE.Texture(),
  u_hasAsset: 0,
  u_assetResolution: new THREE.Vector2(1, 1)
}, vertexShader, fragmentShader);
extend({ MinimalShadeMaterial });

export function ${preset.name.replace(/[^A-Za-z0-9]/g, '')}Plane() {
  const ref = useRef<any>();
  useFrame(({ clock, size, pointer }) => {
    ref.current.u_time = clock.elapsedTime;
    ref.current.u_resolution.set(size.width, size.height);
    ref.current.u_mouse.set(pointer.x * 0.5 + 0.5, pointer.y * 0.5 + 0.5);
  });
  return <mesh><planeGeometry args={[2, 2]} /><minimalShadeMaterial ref={ref} /></mesh>;
}`;
}

export function makeMetalNotes(preset: ShaderPreset): string {
  return `# ${preset.name} · Metal / Core Image Port Notes

This export is the GLSL source plus the exact porting contract.

## Uniform contract
- float2 u_resolution
- float2 u_mouse
- float u_time
- float u_seed = ${preset.seed}
- float3 u_palette0..3 = ${JSON.stringify(preset.palette)}
- optional texture2d u_asset + float u_hasAsset + float2 u_assetResolution for upload-aware kernels

## Porting notes
1. Replace GLSL vecN/mat2 with Metal floatN/float2x2.
2. Replace gl_FragCoord.xy with the Core Image destination coordinate or SwiftUI layer pixel position.
3. Keep hash/noise/fbm functions as-is after type rename; they are texture-free and cheap.
4. For a macOS wallpaper, drive u_time from CADisplayLink / TimelineView and clamp render scale to 1.0-1.5 on battery.

## GLSL source
\`\`\`glsl
${preset.fragmentShader}
\`\`\`
`;
}

export function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

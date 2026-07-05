import type { AssetKind, BackgroundMode, PerfSnapshot, ShaderPreset, Vec3, WebGLStatus } from '../types';
import { CONTROL_COUNT, STUDIO_COLOR_COUNT, defaultControlValues } from './studioControls';

const VERTEX_SHADER = `#version 300 es
precision highp float;
const vec2 VERTS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 v_uv;
void main() {
  vec2 p = VERTS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FALLBACK_STUDIO_COMMON = `
uniform sampler2D u_background;
uniform float u_hasBackground;
uniform float u_backgroundMode;
uniform vec3 u_backgroundColor;
uniform vec3 u_palette0;
uniform vec3 u_palette1;
uniform vec3 u_palette2;
uniform vec3 u_palette3;
uniform vec3 u_palette4;
uniform vec3 u_palette5;
uniform vec3 u_palette6;
uniform vec3 u_palette7;
uniform float u_control0;
uniform float u_control1;
uniform float u_control2;
uniform float u_control3;
uniform float u_control4;
uniform float u_control5;
uniform float u_control6;
uniform float u_control7;
uniform float u_control8;
uniform float u_control9;
uniform float u_control10;
uniform float u_control11;
uniform float u_control12;
uniform float u_control13;
uniform float u_control14;
uniform float u_control15;
uniform float u_control16;
uniform float u_control17;
uniform float u_control18;
uniform float u_control19;
uniform float u_control20;
uniform float u_control21;
uniform float u_control22;
uniform float u_control23;
uniform float u_control24;
uniform float u_control25;
uniform float u_control26;
uniform float u_control27;
uniform float u_control28;
uniform float u_control29;
uniform float u_control30;
uniform float u_control31;
float minimalShadeFallbackHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float minimalShadeFallbackLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 minimalShadeFallbackHue(vec3 color, float phase) {
  float angle = phase * 6.2831853;
  float s = sin(angle), c = cos(angle);
  mat3 yiq = mat3(0.299, 0.587, 0.114, 0.596, -0.274, -0.322, 0.211, -0.523, 0.312);
  mat3 rgb = mat3(1.0, 0.956, 0.621, 1.0, -0.272, -0.647, 1.0, -1.106, 1.703);
  vec3 y = yiq * color;
  vec2 iq = vec2(y.y * c - y.z * s, y.y * s + y.z * c);
  return clamp(rgb * vec3(y.x, iq.x, iq.y), 0.0, 4.0);
}
vec4 minimalShadeStudioComposite(vec4 base, vec2 uv) {
  vec2 bend = vec2(minimalShadeFallbackHash(uv * 11.0 + u_control1), minimalShadeFallbackHash(uv.yx * 13.0 - u_control1)) - 0.5;
  vec2 bgUv = (uv + (u_mouse - 0.5) * 0.09 * u_control31 + bend * 0.045 * u_control18 - 0.5) / max(0.1, u_control14) + 0.5;
  vec3 bg = mix(u_backgroundColor, texture(u_background, bgUv).rgb, u_hasBackground * smoothstep(1.5, 2.5, u_backgroundMode));
  vec3 col = mix(base.rgb, bg, smoothstep(0.2, 0.8, u_backgroundMode) * clamp(u_control11, 0.0, 1.0) * 0.24);
  float lum = minimalShadeFallbackLuma(col);
  col = mix(vec3(lum), col, max(0.0, u_control6));
  col = minimalShadeFallbackHue(col, u_control7);
  col = mix(col, mix(mix(u_palette0, u_palette1, lum), mix(u_palette4, u_palette7, lum), smoothstep(0.35, 0.85, lum)), clamp(u_control25, 0.0, 1.0) * 0.42);
  col = (col - 0.5) * max(0.0, u_control3) + 0.5;
  col *= max(0.0, u_control0);
  float edge = length(vec2(dFdx(lum), dFdy(lum))) * 16.0;
  col += mix(u_palette4, u_palette7, edge) * edge * clamp(u_control29, 0.0, 1.8) * 0.08;
  col += u_palette6 * pow(max(lum, 0.0), 4.0) * clamp(u_control16, 0.0, 1.8) * 0.18;
  col = mix(col, vec3(minimalShadeFallbackLuma(col)) * 0.42 + u_palette6 * 0.58, clamp(u_control17, 0.0, 1.4) * 0.22);
  col += pow(max(col - (0.42 - u_control28 * 0.12), vec3(0.0)), vec3(1.65 + u_control28 * 0.8)) * max(0.0, u_control4) * 0.34;
  col = mix(col, u_palette0 + col * col, clamp(u_control27, 0.0, 1.0) * 0.18);
  col += (minimalShadeFallbackHash(gl_FragCoord.xy / max(0.1, mix(24.0, 220.0, clamp(u_control22 / 4.0, 0.0, 1.0))) + floor(u_control1 * 45.0)) - 0.5) * u_control5;
  col *= 1.0 - clamp(u_control15, 0.0, 1.0) * smoothstep(0.52, 1.22, length(uv - 0.5) * 2.0) * 0.44;
  return vec4(clamp(max(col, vec3(0.0)), 0.0, 1.0), base.a);
}`;

type UniformLocations = {
  resolution: WebGLUniformLocation | null;
  mouse: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  seed: WebGLUniformLocation | null;
  palettes: Array<WebGLUniformLocation | null>;
  asset: WebGLUniformLocation | null;
  hasAsset: WebGLUniformLocation | null;
  assetHasTransparency: WebGLUniformLocation | null;
  assetResolution: WebGLUniformLocation | null;
  background: WebGLUniformLocation | null;
  hasBackground: WebGLUniformLocation | null;
  backgroundMode: WebGLUniformLocation | null;
  backgroundColor: WebGLUniformLocation | null;
  controls: Array<WebGLUniformLocation | null>;
};

type ProgramBundle = {
  program: WebGLProgram;
  uniforms: UniformLocations;
  name: string;
  compileMs: number;
};

type TextureSource = HTMLCanvasElement | HTMLImageElement | ImageBitmap;

export class ShaderRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  private foreground: ProgramBundle | null = null;
  private background: ProgramBundle | null = null;
  private animation = 0;
  private start = performance.now();
  private lastFrame = performance.now();
  private frames = 0;
  private fps = 0;
  private compileMs = 0;
  private activePresetId = '';
  private palette: Vec3[];
  private seed: number;
  private controls = defaultControlValues();
  private mouse: [number, number] = [0.5, 0.5];
  private assetTexture: WebGLTexture;
  private backgroundTexture: WebGLTexture;
  private backgroundFramebuffer: WebGLFramebuffer;
  private backgroundColor: Vec3 = [0.015, 0.012, 0.028];
  private backgroundMode: BackgroundMode = 'none';
  private assetResolution: [number, number] = [1, 1];
  private backgroundSize: [number, number] = [1, 1];
  private hasAsset = false;
  private assetHasTransparency = false;
  private motionScale = 1;
  private motionQuery: MediaQueryList | null = null;
  resolutionScale = 1;
  onStatus?: (status: WebGLStatus) => void;
  onPerf?: (perf: PerfSnapshot) => void;

  constructor(canvas: HTMLCanvasElement, preset: ShaderPreset) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      depth: false,
      stencil: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    const assetTexture = gl.createTexture();
    const backgroundTexture = gl.createTexture();
    const backgroundFramebuffer = gl.createFramebuffer();
    if (!assetTexture || !backgroundTexture || !backgroundFramebuffer) throw new Error('Unable to create WebGL texture/framebuffer resources.');
    this.canvas = canvas;
    this.gl = gl;
    this.assetTexture = assetTexture;
    this.backgroundTexture = backgroundTexture;
    this.backgroundFramebuffer = backgroundFramebuffer;
    this.palette = this.clonePalette(preset.palette);
    this.seed = preset.seed;
    this.activePresetId = preset.id;
    this.configureTexture(this.assetTexture, [0, 0, 0, 255]);
    this.configureTexture(this.backgroundTexture, [4, 3, 8, 255]);
    this.configureMotionPreference();
    this.setDemoAsset('object');
    this.setPreset(preset);
    this.attachEvents();
  }

  private clonePalette(palette: readonly Vec3[]): Vec3[] {
    const fallback = [[0.02, 0.02, 0.04], [0.35, 0.35, 0.55], [0.78, 0.55, 1.0], [1.0, 0.35, 0.42], [0.85, 0.4, 1.0], [1.0, 0.72, 0.78], [0.62, 0.58, 0.72], [1.0, 0.82, 0.48]] as Vec3[];
    return Array.from({ length: STUDIO_COLOR_COUNT }, (_, index) => {
      const color = palette[index] ?? fallback[index] ?? fallback[0];
      return [color[0], color[1], color[2]] as Vec3;
    });
  }

  private attachEvents(): void {
    window.addEventListener('resize', () => this.resize());
    this.canvas.addEventListener('pointermove', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse = [
        (event.clientX - rect.left) / Math.max(1, rect.width),
        1 - (event.clientY - rect.top) / Math.max(1, rect.height)
      ];
    });
  }

  private configureTexture(texture: WebGLTexture, rgba: [number, number, number, number]): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  }

  private configureMotionPreference(): void {
    if (!('matchMedia' in window)) return;
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => { this.motionScale = this.motionQuery?.matches ? 0.3 : 1; };
    update();
    this.motionQuery.addEventListener?.('change', update);
  }

  private compile(type: number, source: string): WebGLShader {
    const shader = this.gl.createShader(type);
    if (!shader) throw new Error('Unable to create WebGL shader.');
    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);
    if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
      const log = this.gl.getShaderInfoLog(shader) || 'Unknown shader compile failure.';
      this.gl.deleteShader(shader);
      throw new Error(log);
    }
    return shader;
  }

  private prepareFragmentSource(source: string, wrapForStudio: boolean): string {
    if (!wrapForStudio) return source;
    let prepared = source;
    if (!prepared.includes('minimalShadeStudioComposite')) {
      const outDeclaration = /out\s+vec4\s+fragColor\s*;/;
      if (outDeclaration.test(prepared)) prepared = prepared.replace(outDeclaration, (match) => `${match}\n${FALLBACK_STUDIO_COMMON}`);
      else prepared += `\n${FALLBACK_STUDIO_COMMON}\nout vec4 fragColor;\n`;
    }
    const mainMatch = prepared.match(/void\s+main\s*\(\s*\)\s*\{/);
    if (!mainMatch || mainMatch.index === undefined) return prepared;
    const before = prepared.slice(0, mainMatch.index);
    const after = prepared.slice(mainMatch.index + mainMatch[0].length);
    return `${before}void minimalShadeKernelMain() {${after}\nvoid main() {\n  minimalShadeKernelMain();\n  fragColor = minimalShadeStudioComposite(fragColor, gl_FragCoord.xy / max(u_resolution.xy, vec2(1.0)));\n}\n`;
  }

  private getUniforms(program: WebGLProgram): UniformLocations {
    return {
      resolution: this.gl.getUniformLocation(program, 'u_resolution'),
      mouse: this.gl.getUniformLocation(program, 'u_mouse'),
      time: this.gl.getUniformLocation(program, 'u_time'),
      seed: this.gl.getUniformLocation(program, 'u_seed'),
      palettes: Array.from({ length: STUDIO_COLOR_COUNT }, (_, index) => this.gl.getUniformLocation(program, `u_palette${index}`)),
      asset: this.gl.getUniformLocation(program, 'u_asset'),
      hasAsset: this.gl.getUniformLocation(program, 'u_hasAsset'),
      assetHasTransparency: this.gl.getUniformLocation(program, 'u_assetHasTransparency'),
      assetResolution: this.gl.getUniformLocation(program, 'u_assetResolution'),
      background: this.gl.getUniformLocation(program, 'u_background'),
      hasBackground: this.gl.getUniformLocation(program, 'u_hasBackground'),
      backgroundMode: this.gl.getUniformLocation(program, 'u_backgroundMode'),
      backgroundColor: this.gl.getUniformLocation(program, 'u_backgroundColor'),
      controls: Array.from({ length: CONTROL_COUNT }, (_, index) => this.gl.getUniformLocation(program, `u_control${index}`))
    };
  }

  private buildBundle(preset: ShaderPreset, wrapForStudio: boolean): ProgramBundle {
    const started = performance.now();
    const vertex = this.compile(this.gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = this.compile(this.gl.FRAGMENT_SHADER, this.prepareFragmentSource(preset.fragmentShader, wrapForStudio));
    const program = this.gl.createProgram();
    if (!program) throw new Error('Unable to create WebGL program.');
    this.gl.attachShader(program, vertex);
    this.gl.attachShader(program, fragment);
    this.gl.linkProgram(program);
    this.gl.deleteShader(vertex);
    this.gl.deleteShader(fragment);
    if (!this.gl.getProgramParameter(program, this.gl.LINK_STATUS)) {
      const log = this.gl.getProgramInfoLog(program) || 'Unknown WebGL link failure.';
      this.gl.deleteProgram(program);
      throw new Error(log);
    }
    return { program, uniforms: this.getUniforms(program), name: preset.name, compileMs: performance.now() - started };
  }

  private deleteBundle(bundle: ProgramBundle | null): void {
    if (bundle) this.gl.deleteProgram(bundle.program);
  }

  setPreset(preset: ShaderPreset): WebGLStatus {
    const started = performance.now();
    this.palette = this.clonePalette(preset.palette);
    this.seed = preset.seed;
    this.activePresetId = preset.id;
    try {
      const next = this.buildBundle(preset, true);
      this.deleteBundle(this.foreground);
      this.foreground = next;
      this.compileMs = next.compileMs;
      const status = { ok: true, message: `Compiled ${preset.name} in ${this.compileMs.toFixed(1)}ms`, compileMs: this.compileMs };
      this.onStatus?.(status);
      return status;
    } catch (error) {
      const status = { ok: false, message: error instanceof Error ? error.message : String(error), compileMs: performance.now() - started };
      this.onStatus?.(status);
      return status;
    }
  }

  setBackgroundPreset(preset: ShaderPreset | null): WebGLStatus {
    const started = performance.now();
    if (!preset) {
      this.deleteBundle(this.background);
      this.background = null;
      const status = { ok: true, message: 'Shader background cleared.', compileMs: 0 };
      this.onStatus?.(status);
      return status;
    }
    try {
      const next = this.buildBundle(preset, false);
      this.deleteBundle(this.background);
      this.background = next;
      const status = { ok: true, message: `Compiled background ${preset.name} in ${next.compileMs.toFixed(1)}ms`, compileMs: next.compileMs };
      this.onStatus?.(status);
      return status;
    } catch (error) {
      const status = { ok: false, message: error instanceof Error ? error.message : String(error), compileMs: performance.now() - started };
      this.onStatus?.(status);
      return status;
    }
  }

  setControls(controls: number[]): void {
    this.controls = Array.from({ length: CONTROL_COUNT }, (_, index) => Number.isFinite(controls[index]) ? controls[index] : this.controls[index] ?? 0);
  }

  setControl(index: number, value: number): void {
    if (index < 0 || index >= CONTROL_COUNT || !Number.isFinite(value)) return;
    this.controls[index] = value;
  }

  setPalette(palette: readonly Vec3[]): void {
    this.palette = this.clonePalette(palette);
  }

  setBackgroundColor(color: Vec3): void {
    this.backgroundColor = [color[0], color[1], color[2]];
  }

  setBackgroundMode(mode: BackgroundMode): void {
    this.backgroundMode = mode;
  }

  private detectTransparency(source: TextureSource, width: number, height: number): boolean {
    try {
      const sample = document.createElement('canvas');
      sample.width = Math.min(64, Math.max(1, width));
      sample.height = Math.min(64, Math.max(1, height));
      const ctx = sample.getContext('2d', { willReadFrequently: true });
      if (!ctx) return true;
      ctx.clearRect(0, 0, sample.width, sample.height);
      ctx.drawImage(source, 0, 0, sample.width, sample.height);
      const data = ctx.getImageData(0, 0, sample.width, sample.height).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 250) return true;
      }
      return false;
    } catch {
      // Fail open: alpha-safe masks are better than accidentally treating logos
      // as full opaque rectangles when browser security blocks pixel reads.
      return true;
    }
  }

  setAsset(source: TextureSource, width?: number, height?: number, hasTransparency?: boolean): void {
    const gl = this.gl;
    this.assetResolution = [(width ?? Number(source.width)) || 1, (height ?? Number(source.height)) || 1];
    this.hasAsset = true;
    this.assetHasTransparency = hasTransparency ?? this.detectTransparency(source, this.assetResolution[0], this.assetResolution[1]);
    gl.bindTexture(gl.TEXTURE_2D, this.assetTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  async setAssetFromFile(file: File): Promise<void> {
    if (!file.type.startsWith('image/')) throw new Error('Please choose an image, logo, or object render.');
    try {
      // WebGL's UNPACK_FLIP_Y_WEBGL is ignored for ImageBitmap sources in browsers.
      // Uploaded PNG/JPG/WebP files therefore need to be flipped at decode time so
      // shader UVs (gl_FragCoord bottom-left) render the image upright on screen.
      const bitmap = await createImageBitmap(file, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' });
      const hasTransparency = this.detectTransparency(bitmap, bitmap.width, bitmap.height);
      this.setAsset(bitmap, bitmap.width, bitmap.height, hasTransparency);
      bitmap.close();
      return;
    } catch {
      const url = URL.createObjectURL(file);
      try {
        await this.setAssetFromUrl(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }

  async setAssetFromUrl(url: string): Promise<void> {
    const image = new Image();
    image.decoding = 'async';
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    this.setAsset(image, image.naturalWidth, image.naturalHeight);
  }

  setDemoAsset(kind: AssetKind): void {
    if (kind === 'none') {
      this.hasAsset = false;
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (kind === 'logo') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(255,255,255,.96)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 328px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
      ctx.shadowColor = 'rgba(244,91,105,.72)';
      ctx.shadowBlur = 42;
      ctx.fillText('MS', 512, 516);
      ctx.font = '600 74px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
      ctx.shadowBlur = 18;
      ctx.fillText('MINIMAL', 512, 725);
    } else if (kind === 'image') {
      const bg = ctx.createLinearGradient(120, 120, 920, 920);
      bg.addColorStop(0, '#0b0a17');
      bg.addColorStop(0.45, '#8080ff');
      bg.addColorStop(1, '#f45b69');
      ctx.fillStyle = bg;
      ctx.fillRect(128, 156, 768, 712);
      ctx.globalAlpha = 0.72;
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.2)' : 'rgba(5,3,10,.36)';
        ctx.beginPath();
        ctx.ellipse(256 + i * 73, 330 + Math.sin(i) * 90, 130, 48, i * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.save();
      ctx.translate(512, 530);
      ctx.rotate(-0.08);
      const pearl = ctx.createRadialGradient(-120, -170, 20, 0, 0, 440);
      pearl.addColorStop(0, '#ffffff');
      pearl.addColorStop(0.35, '#d9dbe8');
      pearl.addColorStop(0.64, '#c3d4ef');
      pearl.addColorStop(1, '#6b557b');
      ctx.fillStyle = pearl;
      ctx.beginPath();
      ctx.moveTo(-350, 82);
      ctx.bezierCurveTo(-318, -190, -84, -374, 194, -284);
      ctx.bezierCurveTo(432, -206, 416, 105, 214, 250);
      ctx.bezierCurveTo(42, 374, -305, 320, -350, 82);
      ctx.fill();
      ctx.clip();
      ctx.globalAlpha = 0.46;
      ctx.strokeStyle = '#f45b69';
      ctx.lineWidth = 28;
      for (let i = -3; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(-60 + i * 105, -20 + Math.sin(i) * 70, 126, 54, i * 0.34, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(-250, -70);
      ctx.bezierCurveTo(-124, -235, 112, -258, 260, -100);
      ctx.stroke();
      ctx.restore();
    }
    this.setAsset(canvas, canvas.width, canvas.height, kind !== 'image');
  }

  capturePng(): string {
    this.draw();
    return this.canvas.toDataURL('image/png');
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.resolutionScale;
    const width = Math.max(2, Math.floor(this.canvas.clientWidth * dpr));
    const height = Math.max(2, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.gl.viewport(0, 0, width, height);
    }
    this.ensureBackgroundTarget(width, height);
  }

  private ensureBackgroundTarget(width: number, height: number): void {
    if (this.backgroundSize[0] === width && this.backgroundSize[1] === height) return;
    this.backgroundSize = [width, height];
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.backgroundTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.backgroundFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.backgroundTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  startLoop(): void {
    this.stopLoop();
    const tick = () => {
      this.draw();
      this.animation = requestAnimationFrame(tick);
    };
    this.resize();
    tick();
  }

  stopLoop(): void {
    if (this.animation) cancelAnimationFrame(this.animation);
    this.animation = 0;
  }

  private backgroundModeNumber(): number {
    if (this.backgroundMode === 'shader') return 2;
    if (this.backgroundMode === 'color') return 1;
    return 0;
  }

  private applyUniforms(bundle: ProgramBundle, elapsed: number): void {
    const gl = this.gl;
    const uniforms = bundle.uniforms;
    gl.useProgram(bundle.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.assetTexture);
    if (uniforms.asset) gl.uniform1i(uniforms.asset, 0);
    if (uniforms.hasAsset) gl.uniform1f(uniforms.hasAsset, this.hasAsset ? 1 : 0);
    if (uniforms.assetHasTransparency) gl.uniform1f(uniforms.assetHasTransparency, this.assetHasTransparency ? 1 : 0);
    if (uniforms.assetResolution) gl.uniform2f(uniforms.assetResolution, this.assetResolution[0], this.assetResolution[1]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.backgroundTexture);
    if (uniforms.background) gl.uniform1i(uniforms.background, 1);
    if (uniforms.hasBackground) gl.uniform1f(uniforms.hasBackground, this.background ? 1 : 0);
    if (uniforms.backgroundMode) gl.uniform1f(uniforms.backgroundMode, this.backgroundModeNumber());
    if (uniforms.backgroundColor) gl.uniform3fv(uniforms.backgroundColor, this.backgroundColor);
    if (uniforms.resolution) gl.uniform2f(uniforms.resolution, this.canvas.width, this.canvas.height);
    if (uniforms.mouse) gl.uniform2f(uniforms.mouse, this.mouse[0], this.mouse[1]);
    if (uniforms.time) gl.uniform1f(uniforms.time, elapsed);
    if (uniforms.seed) gl.uniform1f(uniforms.seed, this.seed);
    for (let i = 0; i < uniforms.palettes.length; i++) {
      if (uniforms.palettes[i]) gl.uniform3fv(uniforms.palettes[i], this.palette[i]);
    }
    for (let i = 0; i < uniforms.controls.length; i++) {
      if (uniforms.controls[i]) gl.uniform1f(uniforms.controls[i], this.controls[i] ?? 0);
    }
  }

  private drawBundle(bundle: ProgramBundle, framebuffer: WebGLFramebuffer | null, elapsed: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.applyUniforms(bundle, elapsed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  draw(): void {
    if (!this.foreground) return;
    this.resize();
    const now = performance.now();
    const rawElapsed = (now - this.start) / 1000;
    const elapsed = rawElapsed * this.motionScale * Math.max(0, this.controls[1] ?? 1);
    this.frames++;
    if (now - this.lastFrame > 500) {
      this.fps = (this.frames * 1000) / (now - this.lastFrame);
      this.frames = 0;
      this.lastFrame = now;
      if (this.fps < 42 && this.resolutionScale > 0.62) this.resolutionScale = Math.max(0.62, this.resolutionScale * 0.86);
      else if (this.fps > 58 && this.resolutionScale < 1) this.resolutionScale = Math.min(1, this.resolutionScale * 1.05);
      this.onPerf?.({ fps: this.fps, frame: Math.round(elapsed * this.fps), compileMs: this.compileMs, resolutionScale: this.resolutionScale });
      (window as unknown as { __minimalShadeStatus?: unknown }).__minimalShadeStatus = {
        compiled: true,
        fps: this.fps,
        compileMs: this.compileMs,
        canvas: [this.canvas.width, this.canvas.height],
        asset: this.hasAsset,
        assetHasTransparency: this.assetHasTransparency,
        assetResolution: this.assetResolution,
        backgroundMode: this.backgroundMode,
        background: !!this.background,
        activePresetId: this.activePresetId,
        resolutionScale: this.resolutionScale,
        motionScale: this.motionScale,
        controls: this.controls,
        palette: this.palette,
        time: elapsed
      };
    }

    if (this.backgroundMode === 'shader' && this.background) this.drawBundle(this.background, this.backgroundFramebuffer, elapsed);
    this.drawBundle(this.foreground, null, elapsed);
  }
}

import type { PerfSnapshot, ShaderPreset, WebGLStatus, Vec3 } from '../types';

const VERTEX_SHADER = `#version 300 es
precision highp float;
const vec2 VERTS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 v_uv;
void main() {
  vec2 p = VERTS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

type UniformLocations = {
  resolution: WebGLUniformLocation | null;
  mouse: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  seed: WebGLUniformLocation | null;
  p0: WebGLUniformLocation | null;
  p1: WebGLUniformLocation | null;
  p2: WebGLUniformLocation | null;
  p3: WebGLUniformLocation | null;
};

export class ShaderRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private uniforms: UniformLocations | null = null;
  private animation = 0;
  private start = performance.now();
  private lastFrame = performance.now();
  private frames = 0;
  private fps = 0;
  private compileMs = 0;
  private palette: readonly [Vec3, Vec3, Vec3, Vec3];
  private seed: number;
  private mouse: [number, number] = [0.5, 0.5];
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
    this.canvas = canvas;
    this.gl = gl;
    this.palette = preset.palette;
    this.seed = preset.seed;
    this.setPreset(preset);
    this.attachEvents();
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

  setPreset(preset: ShaderPreset): WebGLStatus {
    const started = performance.now();
    this.palette = preset.palette;
    this.seed = preset.seed;
    try {
      const vertex = this.compile(this.gl.VERTEX_SHADER, VERTEX_SHADER);
      const fragment = this.compile(this.gl.FRAGMENT_SHADER, preset.fragmentShader);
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
      if (this.program) this.gl.deleteProgram(this.program);
      this.program = program;
      this.uniforms = {
        resolution: this.gl.getUniformLocation(program, 'u_resolution'),
        mouse: this.gl.getUniformLocation(program, 'u_mouse'),
        time: this.gl.getUniformLocation(program, 'u_time'),
        seed: this.gl.getUniformLocation(program, 'u_seed'),
        p0: this.gl.getUniformLocation(program, 'u_palette0'),
        p1: this.gl.getUniformLocation(program, 'u_palette1'),
        p2: this.gl.getUniformLocation(program, 'u_palette2'),
        p3: this.gl.getUniformLocation(program, 'u_palette3')
      };
      this.compileMs = performance.now() - started;
      const status = { ok: true, message: `Compiled ${preset.name} in ${this.compileMs.toFixed(1)}ms`, compileMs: this.compileMs };
      this.onStatus?.(status);
      return status;
    } catch (error) {
      const status = { ok: false, message: error instanceof Error ? error.message : String(error), compileMs: performance.now() - started };
      this.onStatus?.(status);
      return status;
    }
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

  draw(): void {
    if (!this.program || !this.uniforms) return;
    this.resize();
    const now = performance.now();
    const elapsed = (now - this.start) / 1000;
    this.frames++;
    if (now - this.lastFrame > 500) {
      this.fps = (this.frames * 1000) / (now - this.lastFrame);
      this.frames = 0;
      this.lastFrame = now;
      this.onPerf?.({ fps: this.fps, frame: Math.round(elapsed * this.fps), compileMs: this.compileMs, resolutionScale: this.resolutionScale });
      (window as unknown as { __minimalShadeStatus?: unknown }).__minimalShadeStatus = {
        compiled: true,
        fps: this.fps,
        compileMs: this.compileMs,
        canvas: [this.canvas.width, this.canvas.height]
      };
    }

    this.gl.useProgram(this.program);
    this.gl.uniform2f(this.uniforms.resolution, this.canvas.width, this.canvas.height);
    this.gl.uniform2f(this.uniforms.mouse, this.mouse[0], this.mouse[1]);
    this.gl.uniform1f(this.uniforms.time, elapsed);
    this.gl.uniform1f(this.uniforms.seed, this.seed);
    this.gl.uniform3fv(this.uniforms.p0, this.palette[0]);
    this.gl.uniform3fv(this.uniforms.p1, this.palette[1]);
    this.gl.uniform3fv(this.uniforms.p2, this.palette[2]);
    this.gl.uniform3fv(this.uniforms.p3, this.palette[3]);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
}

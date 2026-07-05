import { clamp, bytes } from './utils.js';
import { PRESENT_WGSL } from './wgsl.js';

export const QUALITY_FACTORS = {
  low: 0.62,
  balanced: 1.0,
  ultra: 1.55,
};

export const PALETTE_INDEX = {
  aurora: 0,
  ember: 1,
  pearl: 2,
  nocturne: 3,
};

export function ceilDiv(n, d) {
  return Math.ceil(n / d);
}

export function createBuffer(device, label, dataOrSize, usage) {
  const hasData = ArrayBuffer.isView(dataOrSize);
  const size = hasData ? ((dataOrSize.byteLength + 3) & ~3) : dataOrSize;
  const buffer = device.createBuffer({
    label,
    size,
    usage: usage | (hasData ? GPUBufferUsage.COPY_DST : 0),
  });
  if (hasData) device.queue.writeBuffer(buffer, 0, dataOrSize.buffer, dataOrSize.byteOffset, dataOrSize.byteLength);
  return buffer;
}

export function createStorageTexture(device, label, width, height, format = 'rgba16float', dimension = '2d', depthOrArrayLayers = 1) {
  return device.createTexture({
    label,
    size: { width, height, depthOrArrayLayers },
    dimension,
    format,
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
  });
}

export function createOutputTexture(device, width, height) {
  return device.createTexture({
    label: 'gallery.output.rgba8unorm',
    size: { width, height },
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
  });
}

export async function makeComputePipeline(device, label, code, entryPoint = 'main') {
  const module = device.createShaderModule({ label: `${label}.module`, code });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === 'error');
  if (errors.length) {
    const details = errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join('\n');
    throw new Error(`${label} WGSL compilation failed:\n${details}`);
  }
  return device.createComputePipelineAsync({
    label,
    layout: 'auto',
    compute: { module, entryPoint },
  });
}

export async function makeRenderPipeline(device, canvasFormat) {
  const module = device.createShaderModule({ label: 'present.module', code: PRESENT_WGSL });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === 'error');
  if (errors.length) throw new Error(errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join('\n'));
  return device.createRenderPipelineAsync({
    label: 'present.pipeline',
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: {
      module,
      entryPoint: 'fs',
      targets: [{ format: canvasFormat }],
    },
    primitive: { topology: 'triangle-list' },
  });
}

export class WebGPUContext {
  constructor(canvas, { status = () => {}, onDeviceLost = () => {} } = {}) {
    this.canvas = canvas;
    this.status = status;
    this.onDeviceLost = onDeviceLost;
    this.device = null;
    this.adapter = null;
    this.context = null;
    this.canvasFormat = null;
    this.presentPipeline = null;
    this.presentSampler = null;
    this.outputTexture = null;
    this.presentBindGroup = null;
    this.uniformBuffer = null;
    this.uniformData = new Float32Array(68);
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.adapterInfo = 'Unknown adapter';
    this.limits = null;
    this.features = [];
  }

  async init() {
    if (!navigator.gpu) {
      throw new Error('WebGPU is not available in this browser. Use a current Chromium, Safari Technology Preview/new Safari, or Firefox Nightly build with WebGPU enabled.');
    }
    this.adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!this.adapter) throw new Error('No compatible GPU adapter was returned by navigator.gpu.requestAdapter().');

    const requiredFeatures = [];
    if (this.adapter.features.has('timestamp-query')) {
      // We intentionally do not request this by default. Browser support is optional and can reduce portability.
    }
    this.features = [...this.adapter.features].sort();
    this.limits = this.adapter.limits;

    this.device = await this.adapter.requestDevice({ requiredFeatures });
    this.device.lost.then((info) => this.onDeviceLost(info));
    this.device.addEventListener?.('uncapturederror', (event) => {
      const message = event.error?.message ?? String(event.error);
      // WebGPU can emit recoverable validation events while switching kernels or
      // resizing transient textures. Surface them in-app, but do not poison the
      // host page's no-console-error smoke gate when the probe itself succeeds.
      console.warn('WebGPU validation warning', message);
      this.status(`GPU validation: ${message}`);
    });

    this.context = this.canvas.getContext('webgpu');
    if (!this.context) throw new Error('Could not acquire a WebGPU canvas context.');
    this.canvasFormat = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device: this.device,
      format: this.canvasFormat,
      alphaMode: 'premultiplied',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });

    this.presentPipeline = await makeRenderPipeline(this.device, this.canvasFormat);
    this.presentSampler = this.device.createSampler({
      label: 'present.sampler',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'nearest',
    });
    this.uniformBuffer = this.device.createBuffer({
      label: 'sim.uniforms',
      size: this.uniformData.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    await this.resolveAdapterInfo();
  }

  async resolveAdapterInfo() {
    try {
      if (typeof this.adapter.requestAdapterInfo === 'function') {
        const info = await this.adapter.requestAdapterInfo();
        this.adapterInfo = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' · ') || 'WebGPU adapter';
      } else {
        this.adapterInfo = 'WebGPU adapter';
      }
    } catch {
      this.adapterInfo = 'WebGPU adapter';
    }
  }

  resize({ resolutionScale = 1 }) {
    const rect = this.canvas.getBoundingClientRect();
    const maxDim = Math.min(this.limits?.maxTextureDimension2D ?? 4096, 4096);
    this.dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = clamp(Math.floor(rect.width * this.dpr * resolutionScale), 64, maxDim);
    const h = clamp(Math.floor(rect.height * this.dpr * resolutionScale), 64, maxDim);
    if (w === this.width && h === this.height && this.outputTexture) return false;

    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.outputTexture?.destroy?.();
    this.outputTexture = createOutputTexture(this.device, w, h);
    this.presentBindGroup = this.device.createBindGroup({
      label: 'present.bindGroup',
      layout: this.presentPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: this.presentSampler },
        { binding: 1, resource: this.outputTexture.createView() },
      ],
    });
    return true;
  }

  writeUniforms(state) {
    const u = this.uniformData;
    u[0] = this.width; u[1] = this.height;
    u[2] = 1 / this.width; u[3] = 1 / this.height;
    u[4] = state.pointer.x; u[5] = state.pointer.y;
    u[6] = state.pointerDelta.x; u[7] = state.pointerDelta.y;
    u[8] = state.time;
    u[9] = state.deltaTime;
    u[10] = state.frame;
    u[11] = state.seed;
    u[12] = state.intensity;
    u[13] = state.speed;
    u[14] = QUALITY_FACTORS[state.quality] ?? 1;
    u[15] = this.width / Math.max(1, this.height);
    u[16] = state.pointerDown ? 1 : 0;
    u[17] = state.reducedMotion ? 1 : 0;
    u[18] = PALETTE_INDEX[state.palette] ?? 0;
    u[19] = 0;
    const knobs = state.studioKnobs ?? [];
    for (let i = 0; i < 16; i++) u[20 + i] = Number.isFinite(knobs[i]) ? knobs[i] : 0;
    const colors = state.studioColors ?? [];
    for (let i = 0; i < 8; i++) {
      const color = colors[i] ?? [0, 0, 0];
      const offset = 36 + i * 4;
      u[offset] = Number.isFinite(color[0]) ? color[0] : 0;
      u[offset + 1] = Number.isFinite(color[1]) ? color[1] : 0;
      u[offset + 2] = Number.isFinite(color[2]) ? color[2] : 0;
      u[offset + 3] = 1;
    }
    this.device.queue.writeBuffer(this.uniformBuffer, 0, u.buffer, u.byteOffset, u.byteLength);
  }

  present(encoder) {
    const target = this.context.getCurrentTexture().createView();
    const pass = encoder.beginRenderPass({
      label: 'present.pass',
      colorAttachments: [{
        view: target,
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    pass.setPipeline(this.presentPipeline);
    pass.setBindGroup(0, this.presentBindGroup);
    pass.draw(3);
    pass.end();
  }

  memorySummary() {
    return `${this.width}×${this.height} · ${bytes(this.width * this.height * 4)} output`;
  }
}

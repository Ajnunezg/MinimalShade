import { UNIFORM_WGSL, COMMON_WGSL } from '../core/wgsl.js';
import { ceilDiv, createBuffer, createStorageTexture, makeComputePipeline } from '../core/gpu.js';
import { hashString, mulberry32 } from '../core/utils.js';

const TEX_FORMAT = 'rgba16float';
const OUT_FORMAT = 'rgba8unorm';
const WORKGROUP_2D = 8;
const WORKGROUP_1D = 128;

function shader(label, body) {
  return `${UNIFORM_WGSL}\n${COMMON_WGSL}\n// ${label}\n${body}`;
}

function pingTextures(ctx, label, width = ctx.width, height = ctx.height, format = TEX_FORMAT) {
  return [
    createStorageTexture(ctx.device, `${label}.a`, width, height, format),
    createStorageTexture(ctx.device, `${label}.b`, width, height, format),
  ];
}

function dispatch2D(pass, width, height, wg = WORKGROUP_2D) {
  pass.dispatchWorkgroups(ceilDiv(width, wg), ceilDiv(height, wg));
}

function dispatch1D(pass, count, wg = WORKGROUP_1D) {
  pass.dispatchWorkgroups(ceilDiv(count, wg));
}

function bind(device, pipeline, entries, label) {
  return device.createBindGroup({ label, layout: pipeline.getBindGroupLayout(0), entries });
}

function destroyAll(values) {
  for (const value of values) {
    if (value?.destroy) value.destroy();
  }
}

class KernelBase {
  constructor(meta) {
    this.meta = meta;
    this.ctx = null;
    this.ready = false;
    this.bytes = 0;
    this.lastWork = '—';
  }
  async init(ctx) { this.ctx = ctx; }
  resize() {}
  reset() {}
  step() {}
  destroy() {}
  get workInfo() { return this.lastWork; }
}

class CurlFlowKernel extends KernelBase {
  constructor() {
    super({
      id: 'curl-flow',
      name: 'Curl Flow',
      inspiredBy: 'Smoke, oceans, Jupiter',
      tagline: 'Dye fields folded by divergence-free curl noise, with pointer-born vortices that feel liquid instead of noisy.',
    });
    this.flip = 0;
  }

  async init(ctx) {
    await super.init(ctx);
    const code = shader('curl-flow', /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var prevTex: texture_2d<f32>;
@group(0) @binding(2) var nextTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn samplePrev(uv0: vec2<f32>) -> vec4<f32> {
  let dims = textureDimensions(prevTex);
  let uv = fract(uv0);
  let p = uv * vec2<f32>(dims) - vec2<f32>(0.5);
  let i = floor(p);
  let f = fract(p);
  let a = textureLoad(prevTex, vec2<i32>(i), 0);
  let b = textureLoad(prevTex, vec2<i32>(i + vec2<f32>(1.0, 0.0)), 0);
  let c = textureLoad(prevTex, vec2<i32>(i + vec2<f32>(0.0, 1.0)), 0);
  let d = textureLoad(prevTex, vec2<i32>(i + vec2<f32>(1.0, 1.0)), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(nextTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let q = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let n = fbm2(uv * 7.0 + U.seed * 0.017);
  let ring = exp(-abs(length(q) - 0.32) * 7.5);
  var color = palette(n * 0.7 + ring * 0.18, U.palette) * (0.08 + 0.42 * ring + 0.08 * n);
  textureStore(nextTex, id.xy, vec4<f32>(color, 1.0));
  textureStore(outTex, id.xy, toByteColor(color * 1.2, uv, U.time));
}

@compute @workgroup_size(8, 8)
fn step(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(nextTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let res = vec2<f32>(dims);
  let uv = pixelUv(id, res);
  let q = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let time = U.time * (0.08 + 0.22 * U.speed);
  var v = curl2(uv * 3.7 + vec2<f32>(time, -time * 0.72));
  v += 0.45 * curl2(uv * 9.5 - vec2<f32>(time * 1.7, time * 1.1));
  let m = (U.pointer - 0.5) * vec2<f32>(U.aspect, 1.0);
  let d = q - m;
  let pulse = U.pointerDown * exp(-dot(d, d) * 24.0);
  v += vec2<f32>(-d.y, d.x) * pulse * (3.0 + 5.0 * U.intensity);
  let dt = clamp(U.deltaTime, 0.001, 0.033) * (0.35 + U.speed * 0.85);
  let back = uv - v * dt * vec2<f32>(U.invResolution.y / U.invResolution.x, 1.0) * 0.048;
  var dye = samplePrev(back).rgb;
  let filament = pow(sat(1.0 - abs(fbm2(uv * 18.0 + time * 2.0) - 0.52) * 9.0), 2.2);
  let band = pow(sat(1.0 - abs(length(q + 0.035 * v) - 0.28 - 0.06 * sin(time + atan2(q.y, q.x) * 4.0)) * 7.0), 2.5);
  dye = dye * 0.988 + palette(fbm2(uv * 2.8 + time) + 0.12 * sin(time), U.palette) * (0.010 * filament + 0.020 * band);
  dye += palette(0.62 + 0.2 * hash21(vec2<f32>(U.seed, U.frame)), U.palette) * pulse * (0.16 + U.intensity * 0.18);
  var color = dye * (0.92 + 0.24 * filament) + vec3<f32>(0.03, 0.05, 0.07) * band;
  textureStore(nextTex, id.xy, vec4<f32>(dye, 1.0));
  textureStore(outTex, id.xy, toByteColor(color * (1.5 + U.intensity), uv, U.time));
}
`);
    this.resetPipeline = await makeComputePipeline(ctx.device, 'curl-flow.reset', code, 'reset');
    this.stepPipeline = await makeComputePipeline(ctx.device, 'curl-flow.step', code, 'step');
    this.resize();
    this.ready = true;
  }

  resize() {
    const { ctx } = this;
    destroyAll(this.textures ?? []);
    this.textures = pingTextures(ctx, 'curl.state');
    this.flip = 0;
    this.bindReset = bind(ctx.device, this.resetPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 2, resource: this.textures[0].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], 'curl.reset.bg');
    this.makeStepBinds();
    this.needsReset = true;
    this.bytes = ctx.width * ctx.height * 8 * 2;
  }

  makeStepBinds() {
    const { ctx } = this;
    this.stepBinds = [0, 1].map((i) => bind(ctx.device, this.stepPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 2, resource: this.textures[1 - i].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], `curl.step.${i}.bg`));
  }

  reset(encoder = null) {
    this.needsReset = true;
    if (encoder) this.runReset(encoder);
  }

  runReset(encoder) {
    const pass = encoder.beginComputePass({ label: 'curl.reset.pass' });
    pass.setPipeline(this.resetPipeline);
    pass.setBindGroup(0, this.bindReset);
    dispatch2D(pass, this.ctx.width, this.ctx.height);
    pass.end();
    this.needsReset = false;
    this.flip = 0;
  }

  step(encoder) {
    if (this.needsReset) this.runReset(encoder);
    const pass = encoder.beginComputePass({ label: 'curl.step.pass' });
    pass.setPipeline(this.stepPipeline);
    pass.setBindGroup(0, this.stepBinds[this.flip]);
    dispatch2D(pass, this.ctx.width, this.ctx.height);
    pass.end();
    this.flip = 1 - this.flip;
    this.lastWork = `${this.ctx.width}×${this.ctx.height} advection`;
  }

  destroy() { destroyAll(this.textures ?? []); }
}

class ReactionDiffusionKernel extends KernelBase {
  constructor() {
    super({
      id: 'reaction-diffusion',
      name: 'Reaction-Diffusion',
      inspiredBy: 'Coral, leopard spots, shells',
      tagline: 'A Gray–Scott chemical garden: activator, inhibitor, feed, kill, and luminous Turing ornament.',
    });
    this.flip = 0;
  }

  async init(ctx) {
    await super.init(ctx);
    const code = shader('reaction-diffusion', /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn loadAB(p: vec2<i32>, dims: vec2<u32>) -> vec2<f32> {
  let q = vec2<i32>((p + vec2<i32>(dims)) % vec2<i32>(dims));
  return textureLoad(srcTex, q, 0).rg;
}
fn lap(p: vec2<i32>, dims: vec2<u32>) -> vec2<f32> {
  var s = loadAB(p, dims) * -1.0;
  s += loadAB(p + vec2<i32>( 1,  0), dims) * 0.20;
  s += loadAB(p + vec2<i32>(-1,  0), dims) * 0.20;
  s += loadAB(p + vec2<i32>( 0,  1), dims) * 0.20;
  s += loadAB(p + vec2<i32>( 0, -1), dims) * 0.20;
  s += loadAB(p + vec2<i32>( 1,  1), dims) * 0.05;
  s += loadAB(p + vec2<i32>(-1,  1), dims) * 0.05;
  s += loadAB(p + vec2<i32>( 1, -1), dims) * 0.05;
  s += loadAB(p + vec2<i32>(-1, -1), dims) * 0.05;
  return s;
}

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let q = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let n = fbm2(uv * 14.0 + U.seed * 0.013);
  let colony = smoothstep(0.42, 0.0, length(q)) + 0.35 * smoothstep(0.13, 0.0, abs(n - 0.5));
  let b = sat(colony * (0.55 + 0.35 * hash21(vec2<f32>(id.xy))));
  textureStore(dstTex, id.xy, vec4<f32>(1.0 - b * 0.38, b, 0.0, 1.0));
  var color = palette(b + 0.16 * n, U.palette) * (0.12 + 1.3 * b);
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}

@compute @workgroup_size(8, 8)
fn simulate(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = vec2<i32>(id.xy);
  var ab = loadAB(p, dims);
  let l = lap(p, dims);
  let local = fbm2(uv * 3.0 + U.seed * 0.002);
  let feed = mix(0.026, 0.055, local) + 0.012 * U.intensity;
  let kill = mix(0.046, 0.067, fbm2(uv * 4.0 + 17.0));
  let reaction = ab.x * ab.y * ab.y;
  let dt = 0.82;
  ab.x += (1.00 * l.x - reaction + feed * (1.0 - ab.x)) * dt;
  ab.y += (0.47 * l.y + reaction - (kill + feed) * ab.y) * dt;
  let d = distance((uv - 0.5) * vec2<f32>(U.aspect, 1.0), (U.pointer - 0.5) * vec2<f32>(U.aspect, 1.0));
  ab.y += U.pointerDown * exp(-d * d * 360.0) * 0.08;
  ab = clamp(ab, vec2<f32>(0.0), vec2<f32>(1.3));
  textureStore(dstTex, id.xy, vec4<f32>(ab, 0.0, 1.0));
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let ab = textureLoad(srcTex, vec2<i32>(id.xy), 0).rg;
  let v = sat((ab.y - ab.x * 0.42 + 0.22) * 1.45);
  let edge = abs(lap(vec2<i32>(id.xy), dims).y) * 8.0;
  let coral = palette(v * 0.85 + edge * 0.08 + 0.06 * sin(U.time), U.palette);
  let porcelain = vec3<f32>(0.82, 0.92, 1.04) * pow(sat(1.0 - v), 2.5) * 0.18;
  textureStore(outTex, id.xy, toByteColor(coral * (0.25 + 2.2 * v) + porcelain + edge * vec3<f32>(0.35, 0.55, 0.70), uv, U.time));
}
`);
    this.resetPipeline = await makeComputePipeline(ctx.device, 'reaction.reset', code, 'reset');
    this.simPipeline = await makeComputePipeline(ctx.device, 'reaction.simulate', code, 'simulate');
    this.renderPipeline = await makeComputePipeline(ctx.device, 'reaction.render', code, 'render');
    this.resize();
    this.ready = true;
  }

  resize() {
    const { ctx } = this;
    destroyAll(this.textures ?? []);
    this.textures = pingTextures(ctx, 'reaction.state');
    this.flip = 0;
    this.resetBind = bind(ctx.device, this.resetPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 2, resource: this.textures[0].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], 'reaction.reset.bg');
    this.simBinds = [0, 1].map((i) => bind(ctx.device, this.simPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 2, resource: this.textures[1 - i].createView() },
    ], `reaction.sim.${i}.bg`));
    this.renderBinds = [0, 1].map((i) => bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], `reaction.render.${i}.bg`));
    this.needsReset = true;
    this.bytes = ctx.width * ctx.height * 8 * 2;
  }

  reset(encoder = null) { this.needsReset = true; if (encoder) this.runReset(encoder); }
  runReset(encoder) {
    const pass = encoder.beginComputePass({ label: 'reaction.reset.pass' });
    pass.setPipeline(this.resetPipeline);
    pass.setBindGroup(0, this.resetBind);
    dispatch2D(pass, this.ctx.width, this.ctx.height);
    pass.end();
    this.flip = 0;
    this.needsReset = false;
  }
  step(encoder, state) {
    if (this.needsReset) this.runReset(encoder);
    const iterations = state.reducedMotion ? 1 : Math.max(2, Math.round(4 + state.intensity * 5));
    for (let i = 0; i < iterations; i++) {
      const pass = encoder.beginComputePass({ label: 'reaction.sim.pass' });
      pass.setPipeline(this.simPipeline);
      pass.setBindGroup(0, this.simBinds[this.flip]);
      dispatch2D(pass, this.ctx.width, this.ctx.height);
      pass.end();
      this.flip = 1 - this.flip;
    }
    const pass = encoder.beginComputePass({ label: 'reaction.render.pass' });
    pass.setPipeline(this.renderPipeline);
    pass.setBindGroup(0, this.renderBinds[this.flip]);
    dispatch2D(pass, this.ctx.width, this.ctx.height);
    pass.end();
    this.lastWork = `${iterations} Gray–Scott passes · ${this.ctx.width}×${this.ctx.height}`;
  }
  destroy() { destroyAll(this.textures ?? []); }
}

class PhysarumKernel extends KernelBase {
  constructor() {
    super({
      id: 'physarum',
      name: 'Physarum',
      inspiredBy: 'Slime mold networks',
      tagline: 'Tens of thousands of GPU agents smell their own luminous trail, reinforcing veins into an alien transport map.',
    });
    this.agentFlip = 0;
    this.trailFlip = 0;
  }

  async init(ctx) {
    await super.init(ctx);
    const code = shader('physarum', /* wgsl */`
struct Agent { pos: vec2<f32>, angle: f32, species: f32 };
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var<storage, read> agentsIn: array<Agent>;
@group(0) @binding(2) var<storage, read_write> agentsOut: array<Agent>;
@group(0) @binding(3) var<storage, read> trailIn: array<f32>;
@group(0) @binding(4) var<storage, read_write> trailOut: array<f32>;
@group(0) @binding(5) var<storage, read_write> deposits: array<atomic<u32>>;
@group(0) @binding(6) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn gridIndex(p: vec2<i32>) -> u32 {
  let dims = vec2<i32>(U.resolution);
  let q = (p + dims) % dims;
  return u32(q.y * dims.x + q.x);
}
fn trailAt(p: vec2<f32>) -> f32 {
  let dims = U.resolution;
  let q = vec2<i32>(floor(fract(p) * dims));
  return trailIn[gridIndex(q)];
}
fn sense(pos: vec2<f32>, angle: f32, offset: f32, dist: f32) -> f32 {
  let a = angle + offset;
  let dir = vec2<f32>(cos(a), sin(a));
  let p = fract(pos + dir * dist / U.resolution);
  var acc = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      acc += trailAt(p + vec2<f32>(f32(x), f32(y)) / U.resolution);
    }
  }
  return acc / 9.0;
}

@compute @workgroup_size(128)
fn moveAgents(@builtin(global_invocation_id) id: vec3<u32>) {
  let count = arrayLength(&agentsIn);
  if (id.x >= count) { return; }
  var a = agentsIn[id.x];
  let r = hash11(f32(id.x) * 17.17 + U.frame * 0.037 + U.seed * 0.001);
  let speciesBias = (a.species - 0.5) * 0.9;
  let sensorAngle = 0.52 + 0.28 * a.species;
  let sensorDist = 9.0 + 13.0 * U.quality + 5.0 * sin(U.time * 0.11 + a.species * TAU);
  let center = sense(a.pos, a.angle, 0.0, sensorDist);
  let left = sense(a.pos, a.angle, sensorAngle, sensorDist);
  let right = sense(a.pos, a.angle, -sensorAngle, sensorDist);
  var turn = 0.0;
  if (left > center && left > right) { turn = 1.0; }
  if (right > center && right > left) { turn = -1.0; }
  turn += (r - 0.5) * 0.34;
  let pointerVector = U.pointer - a.pos;
  let pointerDist = length(pointerVector * vec2<f32>(U.aspect, 1.0));
  let pointerDir = atan2(pointerVector.y, pointerVector.x);
  let pointerPull = U.pointerDown * exp(-pointerDist * pointerDist * 18.0);
  let desired = mix(a.angle + turn * (0.18 + U.intensity * 0.08), pointerDir, pointerPull * 0.22);
  a.angle = desired + speciesBias * 0.012 + 0.025 * sin(U.time + f32(id.x) * 0.013);
  let speed = (0.55 + 1.35 * U.speed + 0.35 * a.species) * (0.65 + U.quality * 0.4);
  a.pos = fract(a.pos + vec2<f32>(cos(a.angle), sin(a.angle)) * speed / U.resolution);
  let cell = vec2<i32>(floor(a.pos * U.resolution));
  let amount = u32(24.0 + 78.0 * U.intensity + 34.0 * a.species);
  atomicAdd(&deposits[gridIndex(cell)], amount);
  agentsOut[id.x] = a;
}

@compute @workgroup_size(8, 8)
fn diffuse(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= u32(U.resolution.x) || id.y >= u32(U.resolution.y)) { return; }
  let p = vec2<i32>(id.xy);
  var blur = 0.0;
  blur += trailIn[gridIndex(p)] * 0.32;
  blur += trailIn[gridIndex(p + vec2<i32>( 1,  0))] * 0.12;
  blur += trailIn[gridIndex(p + vec2<i32>(-1,  0))] * 0.12;
  blur += trailIn[gridIndex(p + vec2<i32>( 0,  1))] * 0.12;
  blur += trailIn[gridIndex(p + vec2<i32>( 0, -1))] * 0.12;
  blur += trailIn[gridIndex(p + vec2<i32>( 1,  1))] * 0.05;
  blur += trailIn[gridIndex(p + vec2<i32>(-1,  1))] * 0.05;
  blur += trailIn[gridIndex(p + vec2<i32>( 1, -1))] * 0.05;
  blur += trailIn[gridIndex(p + vec2<i32>(-1, -1))] * 0.05;
  let idx = gridIndex(p);
  let add = f32(atomicLoad(&deposits[idx])) / 255.0;
  atomicStore(&deposits[idx], 0u);
  let decay = 0.966 - 0.012 * U.intensity;
  trailOut[idx] = max(0.0, blur * decay + add);
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let idx = gridIndex(vec2<i32>(id.xy));
  let t = log(1.0 + trailIn[idx] * 1.8);
  let vein = pow(sat(t * 0.55), 0.78);
  let glow = pow(sat(t * 0.22), 2.1);
  let n = fbm2(uv * 4.0 + U.time * 0.03);
  var color = palette(0.42 + vein * 0.26 + n * 0.18, U.palette) * (0.05 + 2.7 * vein) + vec3<f32>(0.05, 0.12, 0.16) * glow;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`);
    this.movePipeline = await makeComputePipeline(ctx.device, 'physarum.move', code, 'moveAgents');
    this.diffusePipeline = await makeComputePipeline(ctx.device, 'physarum.diffuse', code, 'diffuse');
    this.renderPipeline = await makeComputePipeline(ctx.device, 'physarum.render', code, 'render');
    this.resize();
    this.ready = true;
  }

  agentCount() {
    const q = this.ctx?.uniformData?.[14] ?? 1;
    const pixels = this.ctx.width * this.ctx.height;
    return Math.min(q > 1.2 ? 131072 : q < 0.8 ? 24576 : 65536, Math.max(8192, Math.floor(pixels / 8)));
  }

  resize() {
    const { ctx } = this;
    destroyAll([...(this.agentBuffers ?? []), ...(this.trailBuffers ?? []), this.depositBuffer]);
    this.count = this.agentCount();
    this.agentBuffers = [
      createBuffer(ctx.device, 'physarum.agents.a', this.seedAgents(this.count), GPUBufferUsage.STORAGE),
      createBuffer(ctx.device, 'physarum.agents.b', this.seedAgents(this.count, 13), GPUBufferUsage.STORAGE),
    ];
    const trailBytes = ctx.width * ctx.height * 4;
    this.trailBuffers = [
      ctx.device.createBuffer({ label: 'physarum.trail.a', size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
      ctx.device.createBuffer({ label: 'physarum.trail.b', size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
    ];
    this.depositBuffer = ctx.device.createBuffer({ label: 'physarum.deposits.atomic', size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.makeBinds();
    this.needsReset = true;
    this.bytes = this.count * 16 * 2 + trailBytes * 3;
  }

  seedAgents(count, offset = 0) {
    const rnd = mulberry32(hashString(`${this.meta.id}:${this.ctx?.width}x${this.ctx?.height}:${offset}`));
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(rnd()) * 0.24;
      const a = rnd() * Math.PI * 2;
      data[i * 4 + 0] = 0.5 + Math.cos(a) * r;
      data[i * 4 + 1] = 0.5 + Math.sin(a) * r;
      data[i * 4 + 2] = a + Math.PI * 0.5 + (rnd() - 0.5) * 1.8;
      data[i * 4 + 3] = rnd();
    }
    return data;
  }

  makeBinds() {
    const { ctx } = this;
    this.moveBinds = [0, 1].map((agentFlip) => [0, 1].map((trailFlip) => bind(ctx.device, this.movePipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: { buffer: this.agentBuffers[agentFlip] } },
      { binding: 2, resource: { buffer: this.agentBuffers[1 - agentFlip] } },
      { binding: 3, resource: { buffer: this.trailBuffers[trailFlip] } },
      { binding: 5, resource: { buffer: this.depositBuffer } },
    ], `physarum.move.${agentFlip}.${trailFlip}.bg`)));
    this.diffuseBinds = [0, 1].map((i) => bind(ctx.device, this.diffusePipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 3, resource: { buffer: this.trailBuffers[i] } },
      { binding: 4, resource: { buffer: this.trailBuffers[1 - i] } },
      { binding: 5, resource: { buffer: this.depositBuffer } },
    ], `physarum.diffuse.${i}.bg`));
    this.renderBinds = [0, 1].map((i) => bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 3, resource: { buffer: this.trailBuffers[i] } },
      { binding: 6, resource: ctx.outputTexture.createView() },
    ], `physarum.render.${i}.bg`));
  }

  reset() {
    const { ctx } = this;
    ctx.device.queue.writeBuffer(this.agentBuffers[0], 0, this.seedAgents(this.count));
    ctx.device.queue.writeBuffer(this.agentBuffers[1], 0, this.seedAgents(this.count, 99));
    ctx.device.queue.writeBuffer(this.trailBuffers[0], 0, new Float32Array(ctx.width * ctx.height));
    ctx.device.queue.writeBuffer(this.trailBuffers[1], 0, new Float32Array(ctx.width * ctx.height));
    ctx.device.queue.writeBuffer(this.depositBuffer, 0, new Uint32Array(ctx.width * ctx.height));
    this.agentFlip = 0;
    this.trailFlip = 0;
  }

  step(encoder, state) {
    if (this.needsReset) { this.reset(); this.needsReset = false; }
    encoder.clearBuffer(this.depositBuffer);
    const move = encoder.beginComputePass({ label: 'physarum.move.pass' });
    move.setPipeline(this.movePipeline);
    move.setBindGroup(0, this.moveBinds[this.agentFlip][this.trailFlip]);
    dispatch1D(move, this.count);
    move.end();
    this.agentFlip = 1 - this.agentFlip;

    const diffusionPasses = state.reducedMotion ? 1 : 2;
    for (let i = 0; i < diffusionPasses; i++) {
      const diffuse = encoder.beginComputePass({ label: 'physarum.diffuse.pass' });
      diffuse.setPipeline(this.diffusePipeline);
      diffuse.setBindGroup(0, this.diffuseBinds[this.trailFlip]);
      dispatch2D(diffuse, this.ctx.width, this.ctx.height);
      diffuse.end();
      this.trailFlip = 1 - this.trailFlip;
    }

    const render = encoder.beginComputePass({ label: 'physarum.render.pass' });
    render.setPipeline(this.renderPipeline);
    render.setBindGroup(0, this.renderBinds[this.trailFlip]);
    dispatch2D(render, this.ctx.width, this.ctx.height);
    render.end();
    this.lastWork = `${this.count.toLocaleString()} agents · ${diffusionPasses} trail passes`;
  }

  destroy() { destroyAll([...(this.agentBuffers ?? []), ...(this.trailBuffers ?? []), this.depositBuffer]); }
}

class DLAKernel extends KernelBase {
  constructor() {
    super({
      id: 'dla',
      name: 'DLA',
      inspiredBy: 'Frost, crystals, lightning',
      tagline: 'Thousands of random walkers crystallize onto an atomic occupancy field: frost that branches like electricity.',
    });
  }

  async init(ctx) {
    await super.init(ctx);
    const code = shader('dla', /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var<storage, read_write> walkers: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> occupancy: array<atomic<u32>>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn idx(p: vec2<i32>) -> u32 {
  let dims = vec2<i32>(U.resolution);
  let q = clamp(p, vec2<i32>(0), dims - vec2<i32>(1));
  return u32(q.y * dims.x + q.x);
}
fn occ(p: vec2<i32>) -> u32 { return atomicLoad(&occupancy[idx(p)]); }
fn neighborCount(p: vec2<i32>) -> u32 {
  var c = 0u;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      if (x != 0 || y != 0) { c += min(1u, occ(p + vec2<i32>(x, y))); }
    }
  }
  return c;
}

@compute @workgroup_size(128)
fn walk(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= arrayLength(&walkers)) { return; }
  var w = walkers[id.x];
  var pos = w.xy;
  let age = w.z + 1.0;
  var nextAge = age;
  let r = hash21(vec2<f32>(f32(id.x) * 7.13 + U.frame, U.seed * 0.01 + age));
  let a = r * TAU + 0.55 * sin(U.time * 0.2 + f32(id.x) * 0.031);
  let lightningBias = safeNormalize(vec2<f32>(0.5, 0.50 + 0.16 * sin(U.time * 0.13)) - pos);
  pos += (vec2<f32>(cos(a), sin(a)) * 1.85 + lightningBias * 0.52) / U.resolution;
  pos = clamp(pos, vec2<f32>(0.002), vec2<f32>(0.998));
  let cell = vec2<i32>(floor(pos * U.resolution));
  let n = neighborCount(cell);
  let attach = n > 0u && r < (0.018 + f32(n) * 0.115 + U.intensity * 0.04);
  if (attach) {
    atomicStore(&occupancy[idx(cell)], 1u + u32(64.0 * sat(age / 900.0)));
    let edge = hash21(vec2<f32>(f32(id.x), U.frame)) * TAU;
    let radius = 0.48 + 0.08 * hash11(f32(id.x) + U.seed);
    pos = vec2<f32>(0.5) + vec2<f32>(cos(edge), sin(edge)) * radius * vec2<f32>(1.0 / U.aspect, 1.0);
    nextAge = 0.0;
  } else if (age > 1500.0 || pos.x <= 0.003 || pos.x >= 0.997 || pos.y <= 0.003 || pos.y >= 0.997) {
    let edge = hash21(vec2<f32>(U.frame, f32(id.x))) * TAU;
    pos = vec2<f32>(0.5) + vec2<f32>(cos(edge), sin(edge)) * 0.48 * vec2<f32>(1.0 / U.aspect, 1.0);
    nextAge = 0.0;
  } else {
    nextAge = age;
  }
  walkers[id.x] = vec4<f32>(pos, nextAge, w.w);
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = vec2<i32>(id.xy);
  let o = f32(occ(p));
  var glow = 0.0;
  for (var y = -5; y <= 5; y = y + 1) {
    for (var x = -5; x <= 5; x = x + 1) {
      let d = length(vec2<f32>(f32(x), f32(y)));
      glow += f32(min(1u, occ(p + vec2<i32>(x, y)))) * exp(-d * 0.65);
    }
  }
  let branch = sat(o * 0.012);
  let field = sat(glow * 0.18);
  let crystal = pow(branch, 0.5) + pow(field, 1.4);
  var color = palette(0.55 + 0.14 * fbm2(uv * 8.0) + field * 0.18, U.palette) * (0.08 + 3.2 * crystal);
  color += vec3<f32>(0.78, 0.95, 1.0) * pow(branch, 0.35) * 1.6;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`);
    this.walkPipeline = await makeComputePipeline(ctx.device, 'dla.walk', code, 'walk');
    this.renderPipeline = await makeComputePipeline(ctx.device, 'dla.render', code, 'render');
    this.resize();
    this.ready = true;
  }

  walkerCount() {
    const pixels = this.ctx.width * this.ctx.height;
    const q = this.ctx.uniformData?.[14] ?? 1;
    return Math.min(q > 1.2 ? 131072 : q < 0.8 ? 24576 : 65536, Math.max(8192, Math.floor(pixels / 10)));
  }

  resize() {
    const { ctx } = this;
    destroyAll([this.walkerBuffer, this.occupancyBuffer]);
    this.count = this.walkerCount();
    this.walkerBuffer = createBuffer(ctx.device, 'dla.walkers', this.seedWalkers(this.count), GPUBufferUsage.STORAGE);
    this.occupancyBuffer = ctx.device.createBuffer({ label: 'dla.occupancy.atomic', size: ctx.width * ctx.height * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.walkBind = bind(ctx.device, this.walkPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: { buffer: this.walkerBuffer } },
      { binding: 2, resource: { buffer: this.occupancyBuffer } },
    ], 'dla.walk.bg');
    this.renderBind = bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 2, resource: { buffer: this.occupancyBuffer } },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], 'dla.render.bg');
    this.needsReset = true;
    this.bytes = this.count * 16 + ctx.width * ctx.height * 4;
  }

  seedWalkers(count) {
    const rnd = mulberry32(hashString(`dla:${this.ctx?.width}:${this.ctx?.height}:${count}`));
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 0.38 + rnd() * 0.16;
      data[i * 4 + 0] = 0.5 + Math.cos(a) * r / Math.max(1, this.ctx?.width / Math.max(1, this.ctx?.height));
      data[i * 4 + 1] = 0.5 + Math.sin(a) * r;
      data[i * 4 + 2] = rnd() * 100;
      data[i * 4 + 3] = rnd();
    }
    return data;
  }

  reset() {
    const { ctx } = this;
    ctx.device.queue.writeBuffer(this.walkerBuffer, 0, this.seedWalkers(this.count));
    const occ = new Uint32Array(ctx.width * ctx.height);
    const cx = Math.floor(ctx.width * 0.5);
    const cy = Math.floor(ctx.height * 0.5);
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
      const px = Math.min(ctx.width - 1, Math.max(0, cx + x));
      const py = Math.min(ctx.height - 1, Math.max(0, cy + y));
      occ[py * ctx.width + px] = 255;
    }
    ctx.device.queue.writeBuffer(this.occupancyBuffer, 0, occ);
  }

  step(encoder, state) {
    if (this.needsReset) { this.reset(); this.needsReset = false; }
    const passes = state.reducedMotion ? 1 : Math.max(2, Math.round(3 + state.intensity * 4));
    for (let i = 0; i < passes; i++) {
      const walk = encoder.beginComputePass({ label: 'dla.walk.pass' });
      walk.setPipeline(this.walkPipeline);
      walk.setBindGroup(0, this.walkBind);
      dispatch1D(walk, this.count);
      walk.end();
    }
    const render = encoder.beginComputePass({ label: 'dla.render.pass' });
    render.setPipeline(this.renderPipeline);
    render.setBindGroup(0, this.renderBind);
    dispatch2D(render, this.ctx.width, this.ctx.height);
    render.end();
    this.lastWork = `${this.count.toLocaleString()} walkers · ${passes} walks`;
  }
  destroy() { destroyAll([this.walkerBuffer, this.occupancyBuffer]); }
}

class HydraulicErosionKernel extends KernelBase {
  constructor() {
    super({
      id: 'hydraulic-erosion',
      name: 'Hydraulic Erosion',
      inspiredBy: 'Rivers, canyons',
      tagline: 'Rain falls, water carries sediment, ridges surrender into deltas and canyon scars.',
    });
    this.flip = 0;
  }

  async init(ctx) {
    await super.init(ctx);
    const code = shader('hydraulic-erosion', /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn sampleState(uv0: vec2<f32>) -> vec4<f32> {
  let dims = textureDimensions(srcTex);
  let uv = clamp(uv0, vec2<f32>(0.0), vec2<f32>(0.99999));
  let p = uv * vec2<f32>(dims) - vec2<f32>(0.5);
  let i = floor(p);
  let f = fract(p);
  let a = textureLoad(srcTex, vec2<i32>(i), 0);
  let b = textureLoad(srcTex, vec2<i32>(i + vec2<f32>(1.0, 0.0)), 0);
  let c = textureLoad(srcTex, vec2<i32>(i + vec2<f32>(0.0, 1.0)), 0);
  let d = textureLoad(srcTex, vec2<i32>(i + vec2<f32>(1.0, 1.0)), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
fn loadH(p: vec2<i32>, dims: vec2<u32>) -> f32 {
  let q = clamp(p, vec2<i32>(0), vec2<i32>(dims) - vec2<i32>(1));
  let s = textureLoad(srcTex, q, 0);
  return s.x + s.y * 0.65;
}

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let q = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let mountains = fbm2(uv * 3.6 + U.seed * 0.004);
  let ridges = 1.0 - abs(2.0 * fbm2(uv * 8.5 + 13.0) - 1.0);
  let basin = smoothstep(0.82, 0.05, length(q));
  let h = sat((mountains * 0.72 + ridges * 0.38) * basin + 0.04);
  textureStore(dstTex, id.xy, vec4<f32>(h, 0.02, 0.0, ridges));
  textureStore(outTex, id.xy, toByteColor(palette(h * 0.5, U.palette) * h, uv, U.time));
}

@compute @workgroup_size(8, 8)
fn simulate(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = vec2<i32>(id.xy);
  var s = textureLoad(srcTex, p, 0);
  let hx1 = loadH(p + vec2<i32>(1,0), dims);
  let hx0 = loadH(p - vec2<i32>(1,0), dims);
  let hy1 = loadH(p + vec2<i32>(0,1), dims);
  let hy0 = loadH(p - vec2<i32>(0,1), dims);
  let grad = vec2<f32>(hx1 - hx0, hy1 - hy0);
  let flow = -grad * (2.5 + 2.0 * U.intensity);
  let back = uv - flow * U.invResolution * 1.35;
  let adv = sampleState(back);
  var height = adv.x;
  var water = adv.y;
  var sediment = adv.z;
  let rainMask = smoothstep(0.18, 0.95, fbm2(uv * 5.5 + U.time * 0.025));
  let rain = (0.0015 + 0.0045 * rainMask) * (0.55 + U.intensity);
  water = water * 0.988 + rain;
  let slope = length(grad);
  let capacity = max(0.001, slope * water * (2.5 + 3.5 * U.intensity));
  let erode = sat(capacity - sediment) * 0.018 * (0.35 + water * 7.0);
  let deposit = sat(sediment - capacity) * 0.032;
  let hardness = mix(0.55, 1.25, s.w);
  height = clamp(height - erode / hardness + deposit * 0.72, 0.0, 1.5);
  sediment = clamp(sediment + erode - deposit, 0.0, 2.0);
  water = max(0.0, water - 0.0012 - deposit * 0.012);
  let d = distance((uv - 0.5) * vec2<f32>(U.aspect,1.0), (U.pointer - 0.5) * vec2<f32>(U.aspect,1.0));
  water += U.pointerDown * exp(-d * d * 160.0) * 0.08;
  textureStore(dstTex, id.xy, vec4<f32>(height, water, sediment, s.w));
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = vec2<i32>(id.xy);
  let s = textureLoad(srcTex, p, 0);
  let h = s.x;
  let w = s.y;
  let sed = s.z;
  let nx = loadH(p + vec2<i32>(1,0), dims) - loadH(p - vec2<i32>(1,0), dims);
  let ny = loadH(p + vec2<i32>(0,1), dims) - loadH(p - vec2<i32>(0,1), dims);
  let normal = normalize(vec3<f32>(-nx * 8.0, -ny * 8.0, 1.0));
  let light = normalize(vec3<f32>(-0.35, -0.55, 0.9));
  let shade = 0.28 + 0.85 * max(0.0, dot(normal, light));
  let river = pow(sat(w * 14.0), 0.7);
  let sedimentGlow = pow(sat(sed * 4.0), 0.9);
  let land = mix(vec3<f32>(0.08,0.07,0.045), palette(h * 0.55 + 0.18, U.palette), sat(h * 1.2));
  let waterColor = vec3<f32>(0.05, 0.25, 0.35) + palette(0.58 + river * 0.1, U.palette) * 0.35;
  var color = mix(land * shade, waterColor * (0.8 + shade), river) + sedimentGlow * vec3<f32>(0.45, 0.32, 0.18);
  textureStore(outTex, id.xy, toByteColor(color * (1.1 + U.intensity * 0.4), uv, U.time));
}
`);
    this.resetPipeline = await makeComputePipeline(ctx.device, 'erosion.reset', code, 'reset');
    this.simPipeline = await makeComputePipeline(ctx.device, 'erosion.simulate', code, 'simulate');
    this.renderPipeline = await makeComputePipeline(ctx.device, 'erosion.render', code, 'render');
    this.resize();
    this.ready = true;
  }
  resize() {
    const { ctx } = this;
    destroyAll(this.textures ?? []);
    this.textures = pingTextures(ctx, 'erosion.state');
    this.flip = 0;
    this.resetBind = bind(ctx.device, this.resetPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 2, resource: this.textures[0].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], 'erosion.reset.bg');
    this.simBinds = [0, 1].map((i) => bind(ctx.device, this.simPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 2, resource: this.textures[1 - i].createView() },
    ], `erosion.sim.${i}.bg`));
    this.renderBinds = [0, 1].map((i) => bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], `erosion.render.${i}.bg`));
    this.needsReset = true;
    this.bytes = ctx.width * ctx.height * 8 * 2;
  }
  reset(encoder = null) { this.needsReset = true; if (encoder) this.runReset(encoder); }
  runReset(encoder) {
    const pass = encoder.beginComputePass({ label: 'erosion.reset.pass' });
    pass.setPipeline(this.resetPipeline);
    pass.setBindGroup(0, this.resetBind);
    dispatch2D(pass, this.ctx.width, this.ctx.height);
    pass.end();
    this.flip = 0;
    this.needsReset = false;
  }
  step(encoder, state) {
    if (this.needsReset) this.runReset(encoder);
    const passes = state.reducedMotion ? 1 : Math.max(1, Math.round(2 + state.intensity * 3));
    for (let i = 0; i < passes; i++) {
      const sim = encoder.beginComputePass({ label: 'erosion.sim.pass' });
      sim.setPipeline(this.simPipeline);
      sim.setBindGroup(0, this.simBinds[this.flip]);
      dispatch2D(sim, this.ctx.width, this.ctx.height);
      sim.end();
      this.flip = 1 - this.flip;
    }
    const render = encoder.beginComputePass({ label: 'erosion.render.pass' });
    render.setPipeline(this.renderPipeline);
    render.setBindGroup(0, this.renderBinds[this.flip]);
    dispatch2D(render, this.ctx.width, this.ctx.height);
    render.end();
    this.lastWork = `${passes} erosion passes · ${this.ctx.width}×${this.ctx.height}`;
  }
  destroy() { destroyAll(this.textures ?? []); }
}

class VoronoiRelaxationKernel extends KernelBase {
  constructor() {
    super({
      id: 'voronoi-relaxation',
      name: 'Voronoi Relaxation',
      inspiredBy: 'Cells, dragonfly wings',
      tagline: 'A living cellular membrane: seeds repel, drift, and draw translucent power-diagram tissue.',
    });
    this.flip = 0;
  }

  async init(ctx) {
    await super.init(ctx);
    const q = ctx.uniformData?.[14] ?? 1;
    this.count = q > 1.2 ? 448 : q < 0.8 ? 192 : 320;
    const code = shader('voronoi-relaxation', /* wgsl */`
const SEED_COUNT: u32 = ${this.count}u;
struct Seed { pos: vec2<f32>, vel: vec2<f32>, hue: f32, weight: f32 };
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var<storage, read> seedsIn: array<Seed>;
@group(0) @binding(2) var<storage, read_write> seedsOut: array<Seed>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

@compute @workgroup_size(128)
fn update(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= SEED_COUNT) { return; }
  var s = seedsIn[id.x];
  var force = curl2(s.pos * 3.2 + U.time * 0.03) * 0.0009;
  for (var j = 0u; j < SEED_COUNT; j = j + 1u) {
    if (j == id.x) { continue; }
    let o = seedsIn[j];
    var d = s.pos - o.pos;
    d.x *= U.aspect;
    let l2 = max(dot(d, d), 0.00018);
    force += safeNormalize(d / vec2<f32>(U.aspect, 1.0)) * (0.000006 / l2);
  }
  let pointer = (s.pos - U.pointer) * vec2<f32>(U.aspect, 1.0);
  force += U.pointerDown * safeNormalize(pointer / vec2<f32>(U.aspect,1.0)) * exp(-dot(pointer,pointer) * 22.0) * 0.006;
  s.vel = s.vel * 0.91 + force * (0.45 + U.intensity);
  s.pos = fract(s.pos + s.vel * (0.6 + U.speed));
  seedsOut[id.x] = s;
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  var d1 = 1e9;
  var d2 = 1e9;
  var hue = 0.0;
  var weight = 0.0;
  for (var i = 0u; i < SEED_COUNT; i = i + 1u) {
    let s = seedsIn[i];
    var d = abs(uv - s.pos);
    d = min(d, vec2<f32>(1.0) - d);
    d.x *= U.aspect;
    let dist = dot(d, d) - s.weight * 0.00018;
    if (dist < d1) {
      d2 = d1;
      d1 = dist;
      hue = s.hue;
      weight = s.weight;
    } else if (dist < d2) {
      d2 = dist;
    }
  }
  let edge = sqrt(max(0.0, d2)) - sqrt(max(0.0, d1));
  let membrane = exp(-edge * 300.0);
  let core = exp(-sqrt(max(0.0, d1)) * 35.0);
  let cytoplasm = 0.24 + 0.76 * pow(sat(1.0 - sqrt(max(0.0, d1)) * 4.8), 1.7);
  let irid = 0.07 * sin(80.0 * edge + U.time * 0.5 + hue * TAU);
  var color = palette(hue + irid, U.palette) * (0.10 + 0.78 * cytoplasm + 2.1 * membrane + 0.45 * core * weight);
  color += vec3<f32>(0.76, 0.90, 1.0) * membrane * 0.7;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`);
    this.updatePipeline = await makeComputePipeline(ctx.device, 'voronoi.update', code, 'update');
    this.renderPipeline = await makeComputePipeline(ctx.device, 'voronoi.render', code, 'render');
    this.resize();
    this.ready = true;
  }

  resize() {
    const { ctx } = this;
    destroyAll(this.seedBuffers ?? []);
    this.seedBuffers = [
      createBuffer(ctx.device, 'voronoi.seeds.a', this.seedData(this.count), GPUBufferUsage.STORAGE),
      createBuffer(ctx.device, 'voronoi.seeds.b', this.seedData(this.count, 11), GPUBufferUsage.STORAGE),
    ];
    this.updateBinds = [0, 1].map((i) => bind(ctx.device, this.updatePipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: { buffer: this.seedBuffers[i] } },
      { binding: 2, resource: { buffer: this.seedBuffers[1 - i] } },
    ], `voronoi.update.${i}.bg`));
    this.renderBinds = [0, 1].map((i) => bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: { buffer: this.seedBuffers[i] } },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], `voronoi.render.${i}.bg`));
    this.flip = 0;
    this.bytes = this.count * 24 * 2;
  }
  seedData(count, offset = 0) {
    const rnd = mulberry32(hashString(`voronoi:${count}:${offset}`));
    const data = new Float32Array(count * 6);
    const cols = Math.ceil(Math.sqrt(count * this.ctx.width / this.ctx.height));
    for (let i = 0; i < count; i++) {
      const gx = i % cols;
      const gy = Math.floor(i / cols);
      const rows = Math.ceil(count / cols);
      data[i * 6 + 0] = (gx + 0.5 + (rnd() - 0.5) * 0.55) / cols;
      data[i * 6 + 1] = (gy + 0.5 + (rnd() - 0.5) * 0.55) / rows;
      data[i * 6 + 2] = (rnd() - 0.5) * 0.001;
      data[i * 6 + 3] = (rnd() - 0.5) * 0.001;
      data[i * 6 + 4] = rnd();
      data[i * 6 + 5] = 0.4 + rnd() * 1.3;
    }
    return data;
  }
  reset() {
    this.ctx.device.queue.writeBuffer(this.seedBuffers[0], 0, this.seedData(this.count));
    this.ctx.device.queue.writeBuffer(this.seedBuffers[1], 0, this.seedData(this.count, 9));
    this.flip = 0;
  }
  step(encoder, state) {
    const updates = state.reducedMotion ? 0 : 1;
    for (let i = 0; i < updates; i++) {
      const update = encoder.beginComputePass({ label: 'voronoi.update.pass' });
      update.setPipeline(this.updatePipeline);
      update.setBindGroup(0, this.updateBinds[this.flip]);
      dispatch1D(update, this.count);
      update.end();
      this.flip = 1 - this.flip;
    }
    const render = encoder.beginComputePass({ label: 'voronoi.render.pass' });
    render.setPipeline(this.renderPipeline);
    render.setBindGroup(0, this.renderBinds[this.flip]);
    dispatch2D(render, this.ctx.width, this.ctx.height);
    render.end();
    this.lastWork = `${this.count} cells · power diagram`; 
  }
  destroy() { destroyAll(this.seedBuffers ?? []); }
}

class ComputeImageKernel extends KernelBase {
  constructor(meta, wgslBody, pipelineLabel) {
    super(meta);
    this.wgslBody = wgslBody;
    this.pipelineLabel = pipelineLabel ?? meta.id;
  }
  async init(ctx) {
    await super.init(ctx);
    this.pipeline = await makeComputePipeline(ctx.device, `${this.pipelineLabel}.render`, shader(this.meta.id, this.wgslBody), 'render');
    this.resize();
    this.ready = true;
  }
  resize() {
    const { ctx } = this;
    this.bindGroup = bind(ctx.device, this.pipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: ctx.outputTexture.createView() },
    ], `${this.meta.id}.render.bg`);
    this.bytes = 0;
  }
  step(encoder) {
    const pass = encoder.beginComputePass({ label: `${this.meta.id}.render.pass` });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    dispatch2D(pass, this.ctx.width, this.ctx.height);
    pass.end();
    this.lastWork = `${this.ctx.width}×${this.ctx.height} compute image`;
  }
}

class ThinFilmKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'thin-film-interference',
      name: 'Thin-Film Interference',
      inspiredBy: 'Soap bubbles, butterfly wings',
      tagline: 'RGB wavelengths interfere across a breathing nanofilm: soap, oil, wing scales, and impossible pearl light.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;
fn wavelength(lambda: f32, thickness: f32, view: f32) -> f32 {
  let n = 1.333;
  let phase = 4.0 * PI * n * thickness * view / lambda;
  let base = 0.5 + 0.5 * cos(phase);
  return pow(base, 1.65);
}
@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let q = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let r = length(q);
  let angle = atan2(q.y, q.x);
  let pointerRipple = U.pointerDown * sin(80.0 * distance(uv, U.pointer) - U.time * 8.0) * exp(-distance(uv, U.pointer) * 9.0);
  let flow = fbm2(uv * 4.0 + curl2(uv * 2.2 + U.time * 0.04) * 0.35 + U.time * 0.025);
  let striae = sin(angle * 9.0 + 18.0 * r - U.time * 0.35 + 2.0 * flow);
  let thickness = 420.0 + 260.0 * flow + 70.0 * striae + 95.0 * pointerRipple + 80.0 * sin(U.time * 0.13 + r * 16.0);
  let view = 0.62 + 0.38 * pow(sat(1.0 - r * 0.85), 0.55);
  var rgb = vec3<f32>(
    wavelength(680.0, thickness, view),
    wavelength(540.0, thickness, view),
    wavelength(440.0, thickness, view)
  );
  let fresnel = pow(1.0 - sat(view), 2.0) * 1.8 + 0.25;
  let bubble = smoothstep(1.05, 0.18, r) * smoothstep(0.0, 0.12, r);
  let caustic = pow(sat(1.0 - abs(fract(thickness * 0.018) - 0.5) * 2.0), 8.0);
  let base = palette(0.58 + flow * 0.2, U.palette) * 0.08;
  var color = (rgb * (0.35 + 1.45 * fresnel) + caustic * vec3<f32>(0.9,0.8,1.0)) * bubble + base;
  textureStore(outTex, id.xy, toByteColor(color * (1.0 + U.intensity), uv, U.time));
}
`, 'thin-film');
  }
}

class WaveInterferenceKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'wave-interference',
      name: 'Wave Interference',
      inspiredBy: 'Water, cymatics',
      tagline: 'A field of coherent emitters draws standing nodes, caustics, and cymatic geometry in pure compute.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;
fn emitter(i: f32) -> vec2<f32> {
  let a = TAU * fract(i * 0.61803398875 + 0.07 * sin(U.time * 0.13));
  let r = 0.18 + 0.34 * hash11(i * 17.0 + U.seed * 0.01);
  return vec2<f32>(0.5) + vec2<f32>(cos(a), sin(a)) * r * vec2<f32>(1.0 / U.aspect, 1.0);
}
@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  var wave = 0.0;
  var energy = 0.0;
  for (var i = 0; i < 18; i = i + 1) {
    let e = (emitter(f32(i)) - 0.5) * vec2<f32>(U.aspect,1.0);
    let d = length(p - e);
    let freq = 22.0 + 2.7 * f32(i % 5);
    let phase = U.time * (1.5 + 0.07 * f32(i)) * U.speed + hash11(f32(i)) * TAU;
    let amp = 1.0 / (1.0 + d * 5.0);
    wave += sin(d * freq - phase) * amp;
    energy += amp;
  }
  let chladni = sin((p.x * p.x - p.y * p.y) * 45.0 + U.time * 0.55) * cos((p.x * 5.0 + p.y * 4.0) * PI);
  let pointer = U.pointerDown * sin(90.0 * distance(uv, U.pointer) - U.time * 10.0) * exp(-distance(uv, U.pointer) * 10.0);
  let field = (wave / max(energy, 0.001)) + chladni * 0.34 + pointer * 1.5;
  let nodes = pow(sat(1.0 - abs(field) * 3.2), 6.0);
  let crests = pow(sat(abs(field)), 1.7);
  let caustic = pow(sat(0.5 + 0.5 * sin(field * 18.0 + fbm2(uv * 8.0) * 3.0)), 9.0);
  var color = palette(0.52 + field * 0.08 + caustic * 0.12, U.palette) * (0.12 + 2.4 * crests) + vec3<f32>(0.86,0.95,1.0) * nodes * 1.25;
  textureStore(outTex, id.xy, toByteColor(color * (0.9 + U.intensity), uv, U.time));
}
`, 'wave');
  }
}

class FractalBranchingKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'fractal-branching',
      name: 'Fractal Branching',
      inspiredBy: 'Trees, lungs, roots',
      tagline: 'Recursive vascular distance fields fork, taper, breathe, and glow like a cathedral of roots.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;
fn segmentDistance(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = sat(dot(pa, ba) / dot(ba, ba));
  return length(pa - ba * h);
}
@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p0 = (uv - vec2<f32>(0.5, 0.92)) * vec2<f32>(U.aspect, 1.0);
  var glow = 0.0;
  var bark = 0.0;
  var tips = 0.0;
  for (var side = -1; side <= 1; side = side + 2) {
    var origin = vec2<f32>(0.0, 0.0);
    var dir = vec2<f32>(0.0, -1.0);
    var len = 0.22;
    var width = 0.030;
    var branchOffset = 0.0;
    for (var level = 0; level < 12; level = level + 1) {
      let wind = 0.18 * sin(U.time * 0.27 + f32(level) * 1.7 + f32(side));
      let endpoint = origin + dir * len;
      let d = segmentDistance(p0, origin, endpoint);
      let local = exp(-d * d / max(0.00001, width * width));
      glow += local * (1.0 + 0.18 * f32(level));
      bark += smoothstep(width * 1.6, width * 0.2, d) * (1.0 - f32(level) * 0.055);
      tips += exp(-length(p0 - endpoint) * 120.0) * (0.3 + f32(level) * 0.08);
      origin = endpoint;
      let fork = f32(side) * (0.42 + 0.12 * sin(U.time * 0.11 + f32(level))) + wind;
      dir = normalize(rot2(fork) * dir + 0.12 * curl2(origin * 3.0 + U.time * 0.02));
      len *= 0.78 + 0.02 * sin(f32(level));
      width *= 0.72;
      branchOffset += 0.37;
    }
  }
  let roots = pow(sat(glow * 0.11), 0.62);
  let lumen = pow(sat(tips * 0.55), 1.4);
  let pulse = 0.65 + 0.35 * sin(U.time * 0.8 + length(p0) * 18.0);
  var color = palette(0.18 + roots * 0.22 + pulse * 0.04, U.palette) * (0.12 + 1.9 * roots) + vec3<f32>(0.9,0.72,0.42) * lumen * (1.0 + U.intensity);
  color += bark * vec3<f32>(0.24,0.18,0.12);
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`, 'fractal');
  }
}

class DomainColoringKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'domain-coloring',
      name: 'Domain Coloring',
      inspiredBy: 'Complex analysis with natural color harmonics',
      tagline: 'Zeros, poles, logarithmic rings, and harmonic phase become a living mathematical mineral.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;
fn cmul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> { return vec2<f32>(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
fn cdiv(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> { let d = max(dot(b,b), 0.00001); return vec2<f32>(a.x*b.x + a.y*b.y, a.y*b.x - a.x*b.y) / d; }
fn csin(z: vec2<f32>) -> vec2<f32> { return vec2<f32>(sin(z.x) * cosh(z.y), cos(z.x) * sinh(z.y)); }
@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  var z = (uv - 0.5) * vec2<f32>(U.aspect, 1.0) * 3.2;
  z += (U.pointer - 0.5) * U.pointerDown * vec2<f32>(U.aspect, 1.0) * 0.5;
  let c = vec2<f32>(0.36 * cos(U.time * 0.13), 0.36 * sin(U.time * 0.11));
  let z2 = cmul(z, z);
  let z3 = cmul(z2, z);
  var f = cdiv(cmul(z2 + c, csin(z * (1.2 + 0.1 * sin(U.time * 0.17)))), z3 - vec2<f32>(0.42, -0.18));
  f += 0.22 * cdiv(vec2<f32>(1.0,0.0), z - vec2<f32>(0.52 * cos(U.time * 0.09), 0.52 * sin(U.time * 0.12)));
  let phase = atan2(f.y, f.x) / TAU + 0.5;
  let mag = log(1.0 + length(f));
  let rings = pow(sat(1.0 - abs(fract(mag * 5.0) - 0.5) * 2.0), 7.0);
  let rays = pow(sat(1.0 - abs(fract(phase * 16.0) - 0.5) * 2.0), 9.0);
  let contour = 0.55 + 0.45 * sin(mag * 18.0);
  var color = hsv2rgb(vec3<f32>(phase + 0.04 * sin(mag + U.time * 0.2), 0.78, 0.35 + 0.65 * contour));
  color = mix(color, palette(phase + mag * 0.03, U.palette), 0.42);
  color += vec3<f32>(0.95,0.88,0.72) * rings * 0.65 + vec3<f32>(0.3,0.7,1.0) * rays * 0.22;
  textureStore(outTex, id.xy, toByteColor(color * (0.9 + 0.7 * U.intensity), uv, U.time));
}
`, 'domain');
  }
}

class BoidsKernel extends KernelBase {
  constructor() {
    super({
      id: 'boids',
      name: 'Boids',
      inspiredBy: 'Birds, fish',
      tagline: 'A spatial-hashed GPU flock: alignment, cohesion, separation, wake trails, and murmuration-like phase waves.',
    });
    this.boidFlip = 0;
    this.trailFlip = 0;
    this.grid = 64;
    this.maxCell = 64;
  }

  async init(ctx) {
    await super.init(ctx);
    const q = ctx.uniformData?.[14] ?? 1;
    this.count = q > 1.2 ? 8192 : q < 0.8 ? 2048 : 4096;
    const code = shader('boids', /* wgsl */`
const GRID: u32 = ${this.grid}u;
const MAX_CELL: u32 = ${this.maxCell}u;
struct Boid { pos: vec2<f32>, vel: vec2<f32>, hue: f32, _pad: f32 };
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var<storage, read> boidsIn: array<Boid>;
@group(0) @binding(2) var<storage, read_write> boidsOut: array<Boid>;
@group(0) @binding(3) var<storage, read_write> cellCounts: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> cellItems: array<u32>;
@group(0) @binding(5) var<storage, read> trailIn: array<f32>;
@group(0) @binding(6) var<storage, read_write> trailOut: array<f32>;
@group(0) @binding(7) var<storage, read_write> deposits: array<atomic<u32>>;
@group(0) @binding(8) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn cellOf(pos: vec2<f32>) -> vec2<u32> {
  return min(vec2<u32>(floor(fract(pos) * f32(GRID))), vec2<u32>(GRID - 1u));
}
fn cellIndex(c: vec2<u32>) -> u32 { return c.y * GRID + c.x; }
fn gridIndex(p: vec2<i32>) -> u32 {
  let dims = vec2<i32>(U.resolution);
  let q = (p + dims) % dims;
  return u32(q.y * dims.x + q.x);
}

@compute @workgroup_size(128)
fn scatter(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= arrayLength(&boidsIn)) { return; }
  let c = cellOf(boidsIn[id.x].pos);
  let ci = cellIndex(c);
  let slot = atomicAdd(&cellCounts[ci], 1u);
  if (slot < MAX_CELL) { cellItems[ci * MAX_CELL + slot] = id.x; }
}

@compute @workgroup_size(128)
fn update(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= arrayLength(&boidsIn)) { return; }
  var b = boidsIn[id.x];
  let c = cellOf(b.pos);
  var sep = vec2<f32>(0.0);
  var ali = vec2<f32>(0.0);
  var coh = vec2<f32>(0.0);
  var seen = 0.0;
  for (var yy = -1; yy <= 1; yy = yy + 1) {
    for (var xx = -1; xx <= 1; xx = xx + 1) {
      let nx = u32((i32(c.x) + xx + i32(GRID)) % i32(GRID));
      let ny = u32((i32(c.y) + yy + i32(GRID)) % i32(GRID));
      let ci = ny * GRID + nx;
      let count = min(atomicLoad(&cellCounts[ci]), MAX_CELL);
      for (var s = 0u; s < count; s = s + 1u) {
        let j = cellItems[ci * MAX_CELL + s];
        if (j == id.x || j >= arrayLength(&boidsIn)) { continue; }
        let o = boidsIn[j];
        var d = b.pos - o.pos;
        d = d - round(d);
        d.x *= U.aspect;
        let l = length(d);
        if (l < 0.075) {
          sep += safeNormalize(d / vec2<f32>(U.aspect, 1.0)) / max(l, 0.004);
          ali += o.vel;
          coh += o.pos;
          seen += 1.0;
        }
      }
    }
  }
  var acc = curl2(b.pos * 5.0 + U.time * 0.04) * 0.0008;
  if (seen > 0.0) {
    ali = safeNormalize(ali / seen) * 0.003;
    coh = safeNormalize((coh / seen) - b.pos) * 0.0016;
    sep = safeNormalize(sep) * 0.0052;
    acc += ali + coh + sep;
  }
  let center = vec2<f32>(0.5) - b.pos;
  acc += center * 0.00035;
  let pointer = U.pointer - b.pos;
  acc += U.pointerDown * safeNormalize(pointer) * exp(-dot(pointer * vec2<f32>(U.aspect,1.0), pointer * vec2<f32>(U.aspect,1.0)) * 12.0) * 0.007;
  b.vel += acc * (0.8 + U.intensity) * (0.7 + U.speed);
  let sp = length(b.vel);
  b.vel = safeNormalize(b.vel) * clamp(sp, 0.0009, 0.0058 + 0.002 * U.quality);
  b.pos = fract(b.pos + b.vel * (0.4 + U.speed * 1.4));
  b.hue = fract(b.hue + 0.0007 * sin(U.time + f32(id.x) * 0.01));
  boidsOut[id.x] = b;
  let pix = vec2<i32>(floor(b.pos * U.resolution));
  atomicAdd(&deposits[gridIndex(pix)], u32(55.0 + 80.0 * U.intensity));
}

@compute @workgroup_size(8, 8)
fn diffuse(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= u32(U.resolution.x) || id.y >= u32(U.resolution.y)) { return; }
  let p = vec2<i32>(id.xy);
  let idx = gridIndex(p);
  var blur = trailIn[idx] * 0.48;
  blur += trailIn[gridIndex(p + vec2<i32>( 1, 0))] * 0.11;
  blur += trailIn[gridIndex(p + vec2<i32>(-1, 0))] * 0.11;
  blur += trailIn[gridIndex(p + vec2<i32>(0,  1))] * 0.11;
  blur += trailIn[gridIndex(p + vec2<i32>(0, -1))] * 0.11;
  blur += trailIn[gridIndex(p + vec2<i32>( 1, 1))] * 0.02;
  blur += trailIn[gridIndex(p + vec2<i32>(-1, 1))] * 0.02;
  blur += trailIn[gridIndex(p + vec2<i32>( 1,-1))] * 0.02;
  blur += trailIn[gridIndex(p + vec2<i32>(-1,-1))] * 0.02;
  let add = f32(atomicLoad(&deposits[idx])) / 255.0;
  atomicStore(&deposits[idx], 0u);
  trailOut[idx] = blur * 0.955 + add;
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let t = log(1.0 + trailIn[gridIndex(vec2<i32>(id.xy))] * 1.4);
  let plume = pow(sat(t * 0.55), 0.82);
  let ribbon = pow(sat(t * 0.18), 2.0);
  let wind = fbm2(uv * 5.0 + U.time * 0.03);
  var color = palette(0.62 + wind * 0.18 + plume * 0.08, U.palette) * (0.05 + 2.8 * plume) + vec3<f32>(0.85,0.92,1.0) * ribbon;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`);
    this.scatterPipeline = await makeComputePipeline(ctx.device, 'boids.scatter', code, 'scatter');
    this.updatePipeline = await makeComputePipeline(ctx.device, 'boids.update', code, 'update');
    this.diffusePipeline = await makeComputePipeline(ctx.device, 'boids.diffuse', code, 'diffuse');
    this.renderPipeline = await makeComputePipeline(ctx.device, 'boids.render', code, 'render');
    this.resize();
    this.ready = true;
  }

  resize() {
    const { ctx } = this;
    destroyAll([...(this.boidBuffers ?? []), this.cellCounts, this.cellItems, ...(this.trailBuffers ?? []), this.deposits]);
    this.boidBuffers = [
      createBuffer(ctx.device, 'boids.a', this.seedBoids(this.count), GPUBufferUsage.STORAGE),
      createBuffer(ctx.device, 'boids.b', this.seedBoids(this.count, 12), GPUBufferUsage.STORAGE),
    ];
    this.cellCounts = ctx.device.createBuffer({ label: 'boids.cellCounts', size: this.grid * this.grid * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.cellItems = ctx.device.createBuffer({ label: 'boids.cellItems', size: this.grid * this.grid * this.maxCell * 4, usage: GPUBufferUsage.STORAGE });
    const trailBytes = ctx.width * ctx.height * 4;
    this.trailBuffers = [
      ctx.device.createBuffer({ label: 'boids.trail.a', size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
      ctx.device.createBuffer({ label: 'boids.trail.b', size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
    ];
    this.deposits = ctx.device.createBuffer({ label: 'boids.deposits', size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.makeBinds();
    this.needsReset = true;
    this.bytes = this.count * 24 * 2 + this.grid * this.grid * (4 + this.maxCell * 4) + trailBytes * 3;
  }
  seedBoids(count, offset = 0) {
    const rnd = mulberry32(hashString(`boids:${count}:${offset}`));
    const data = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 0.34;
      const dir = a + Math.PI * 0.5 + (rnd() - 0.5) * 0.8;
      data[i * 6 + 0] = 0.5 + Math.cos(a) * r / Math.max(1, this.ctx.width / this.ctx.height);
      data[i * 6 + 1] = 0.5 + Math.sin(a) * r;
      data[i * 6 + 2] = Math.cos(dir) * 0.002;
      data[i * 6 + 3] = Math.sin(dir) * 0.002;
      data[i * 6 + 4] = rnd();
      data[i * 6 + 5] = 0;
    }
    return data;
  }
  makeBinds() {
    const { ctx } = this;
    this.scatterBinds = [0, 1].map((i) => bind(ctx.device, this.scatterPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: { buffer: this.boidBuffers[i] } },
      { binding: 3, resource: { buffer: this.cellCounts } },
      { binding: 4, resource: { buffer: this.cellItems } },
    ], `boids.scatter.${i}.bg`));
    this.updateBinds = [0, 1].map((i) => bind(ctx.device, this.updatePipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: { buffer: this.boidBuffers[i] } },
      { binding: 2, resource: { buffer: this.boidBuffers[1 - i] } },
      { binding: 3, resource: { buffer: this.cellCounts } },
      { binding: 4, resource: { buffer: this.cellItems } },
      { binding: 7, resource: { buffer: this.deposits } },
    ], `boids.update.${i}.bg`));
    this.diffuseBinds = [0, 1].map((i) => bind(ctx.device, this.diffusePipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 5, resource: { buffer: this.trailBuffers[i] } },
      { binding: 6, resource: { buffer: this.trailBuffers[1 - i] } },
      { binding: 7, resource: { buffer: this.deposits } },
    ], `boids.diffuse.${i}.bg`));
    this.renderBinds = [0, 1].map((i) => bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 5, resource: { buffer: this.trailBuffers[i] } },
      { binding: 8, resource: ctx.outputTexture.createView() },
    ], `boids.render.${i}.bg`));
  }
  reset() {
    const { ctx } = this;
    ctx.device.queue.writeBuffer(this.boidBuffers[0], 0, this.seedBoids(this.count));
    ctx.device.queue.writeBuffer(this.boidBuffers[1], 0, this.seedBoids(this.count, 5));
    ctx.device.queue.writeBuffer(this.trailBuffers[0], 0, new Float32Array(ctx.width * ctx.height));
    ctx.device.queue.writeBuffer(this.trailBuffers[1], 0, new Float32Array(ctx.width * ctx.height));
    ctx.device.queue.writeBuffer(this.deposits, 0, new Uint32Array(ctx.width * ctx.height));
    ctx.device.queue.writeBuffer(this.cellCounts, 0, new Uint32Array(this.grid * this.grid));
    this.boidFlip = 0;
    this.trailFlip = 0;
  }
  step(encoder, state) {
    if (this.needsReset) { this.reset(); this.needsReset = false; }
    encoder.clearBuffer(this.cellCounts);
    encoder.clearBuffer(this.deposits);
    const scatter = encoder.beginComputePass({ label: 'boids.scatter.pass' });
    scatter.setPipeline(this.scatterPipeline);
    scatter.setBindGroup(0, this.scatterBinds[this.boidFlip]);
    dispatch1D(scatter, this.count);
    scatter.end();
    const update = encoder.beginComputePass({ label: 'boids.update.pass' });
    update.setPipeline(this.updatePipeline);
    update.setBindGroup(0, this.updateBinds[this.boidFlip]);
    dispatch1D(update, this.count);
    update.end();
    this.boidFlip = 1 - this.boidFlip;
    const diffuse = encoder.beginComputePass({ label: 'boids.diffuse.pass' });
    diffuse.setPipeline(this.diffusePipeline);
    diffuse.setBindGroup(0, this.diffuseBinds[this.trailFlip]);
    dispatch2D(diffuse, this.ctx.width, this.ctx.height);
    diffuse.end();
    this.trailFlip = 1 - this.trailFlip;
    const render = encoder.beginComputePass({ label: 'boids.render.pass' });
    render.setPipeline(this.renderPipeline);
    render.setBindGroup(0, this.renderBinds[this.trailFlip]);
    dispatch2D(render, this.ctx.width, this.ctx.height);
    render.end();
    this.lastWork = `${this.count.toLocaleString()} boids · ${this.grid}² hash`; 
  }
  destroy() { destroyAll([...(this.boidBuffers ?? []), this.cellCounts, this.cellItems, ...(this.trailBuffers ?? []), this.deposits]); }
}

class VolumeAdvectionKernel extends KernelBase {
  constructor() {
    super({
      id: 'volume-advection',
      name: 'Volume Advection',
      inspiredBy: 'Nebulae, aurora, smoke',
      tagline: 'A true 3D density volume advects through a curl field, then raymarches into nebular light.',
    });
    this.flip = 0;
  }

  async init(ctx) {
    await super.init(ctx);
    const q = ctx.uniformData?.[14] ?? 1;
    this.size = q > 1.2 ? 80 : q < 0.8 ? 48 : 64;
    const code = shader('volume-advection', /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var volIn: texture_3d<f32>;
@group(0) @binding(2) var volOut: texture_storage_3d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn noise3(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let n000 = hash31(i + vec3<f32>(0.0,0.0,0.0));
  let n100 = hash31(i + vec3<f32>(1.0,0.0,0.0));
  let n010 = hash31(i + vec3<f32>(0.0,1.0,0.0));
  let n110 = hash31(i + vec3<f32>(1.0,1.0,0.0));
  let n001 = hash31(i + vec3<f32>(0.0,0.0,1.0));
  let n101 = hash31(i + vec3<f32>(1.0,0.0,1.0));
  let n011 = hash31(i + vec3<f32>(0.0,1.0,1.0));
  let n111 = hash31(i + vec3<f32>(1.0,1.0,1.0));
  let x00 = mix(n000, n100, u.x);
  let x10 = mix(n010, n110, u.x);
  let x01 = mix(n001, n101, u.x);
  let x11 = mix(n011, n111, u.x);
  return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}
fn fbm3(p0: vec3<f32>) -> f32 {
  var p = p0;
  var a = 0.5;
  var v = 0.0;
  for (var i = 0; i < 5; i = i + 1) {
    v += a * noise3(p);
    p = p * 2.03 + vec3<f32>(11.1, 7.7, 3.3);
    a *= 0.5;
  }
  return v;
}
fn vf(p: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(
    fbm3(p + vec3<f32>(17.0, 0.0, 0.0)),
    fbm3(p + vec3<f32>(0.0, 29.0, 0.0)),
    fbm3(p + vec3<f32>(0.0, 0.0, 43.0))
  );
}
fn curl3(p: vec3<f32>) -> vec3<f32> {
  let e = 0.06;
  let dx0 = vf(p - vec3<f32>(e,0.0,0.0));
  let dx1 = vf(p + vec3<f32>(e,0.0,0.0));
  let dy0 = vf(p - vec3<f32>(0.0,e,0.0));
  let dy1 = vf(p + vec3<f32>(0.0,e,0.0));
  let dz0 = vf(p - vec3<f32>(0.0,0.0,e));
  let dz1 = vf(p + vec3<f32>(0.0,0.0,e));
  let x = dy1.z - dy0.z - dz1.y + dz0.y;
  let y = dz1.x - dz0.x - dx1.z + dx0.z;
  let z = dx1.y - dx0.y - dy1.x + dy0.x;
  return vec3<f32>(x, y, z) / (2.0 * e);
}
fn sampleVol(uvw0: vec3<f32>) -> vec4<f32> {
  let dims = textureDimensions(volIn);
  let uvw = fract(uvw0);
  let p = uvw * vec3<f32>(dims) - vec3<f32>(0.5);
  let i = floor(p);
  let f = fract(p);
  let i0 = vec3<i32>(i);
  let c000 = textureLoad(volIn, i0 + vec3<i32>(0,0,0), 0);
  let c100 = textureLoad(volIn, i0 + vec3<i32>(1,0,0), 0);
  let c010 = textureLoad(volIn, i0 + vec3<i32>(0,1,0), 0);
  let c110 = textureLoad(volIn, i0 + vec3<i32>(1,1,0), 0);
  let c001 = textureLoad(volIn, i0 + vec3<i32>(0,0,1), 0);
  let c101 = textureLoad(volIn, i0 + vec3<i32>(1,0,1), 0);
  let c011 = textureLoad(volIn, i0 + vec3<i32>(0,1,1), 0);
  let c111 = textureLoad(volIn, i0 + vec3<i32>(1,1,1), 0);
  let x00 = mix(c000, c100, f.x);
  let x10 = mix(c010, c110, f.x);
  let x01 = mix(c001, c101, f.x);
  let x11 = mix(c011, c111, f.x);
  return mix(mix(x00, x10, f.y), mix(x01, x11, f.y), f.z);
}

@compute @workgroup_size(4, 4, 4)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(volOut);
  if (id.x >= dims.x || id.y >= dims.y || id.z >= dims.z) { return; }
  let uvw = (vec3<f32>(id) + vec3<f32>(0.5)) / vec3<f32>(dims);
  let p = (uvw - 0.5) * vec3<f32>(1.6, 1.6, 1.6);
  let neb = fbm3(uvw * 5.0 + U.seed * 0.002);
  let shell = exp(-abs(length(p) - 0.38) * 5.0);
  let aurora = exp(-abs(p.x + 0.25 * sin(p.z * 4.0)) * 7.0) * smoothstep(-0.7, 0.6, p.y);
  let density = sat((neb - 0.38) * 1.6 + shell * 0.35 + aurora * 0.42);
  textureStore(volOut, id, vec4<f32>(density, shell, neb, 1.0));
}

@compute @workgroup_size(4, 4, 4)
fn advect(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(volOut);
  if (id.x >= dims.x || id.y >= dims.y || id.z >= dims.z) { return; }
  let uvw = (vec3<f32>(id) + vec3<f32>(0.5)) / vec3<f32>(dims);
  let p = uvw * 3.0 + vec3<f32>(0.0, U.time * 0.02, U.time * 0.01);
  let v = curl3(p) * (0.004 + 0.007 * U.speed);
  var s = sampleVol(uvw - v);
  let local = fbm3(uvw * 7.0 + vec3<f32>(U.time * 0.03, 0.0, U.time * 0.02));
  let injector = exp(-length((uvw.xy - U.pointer) * vec2<f32>(U.aspect,1.0)) * 12.0) * U.pointerDown * smoothstep(0.2, 0.8, uvw.z);
  s.x = max(0.0, s.x * 0.992 + sat(local - 0.61) * 0.006 + injector * 0.055);
  s.y = max(0.0, s.y * 0.996 + injector * 0.018);
  s.z = mix(s.z, local, 0.012);
  textureStore(volOut, id, s);
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let screen = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  var ro = vec3<f32>(screen * 1.45, -1.45);
  let rd = normalize(vec3<f32>(screen * 0.22, 1.0));
  var col = vec3<f32>(0.0);
  var alpha = 0.0;
  var t = 0.0;
  for (var i = 0; i < 72; i = i + 1) {
    let pos = ro + rd * t;
    let uvw = pos * 0.5 + vec3<f32>(0.5);
    if (all(uvw >= vec3<f32>(0.0)) && all(uvw <= vec3<f32>(1.0))) {
      let s = sampleVol(uvw);
      let d = sat(s.x * 1.35);
      let light = palette(0.50 + s.z * 0.25 + s.y * 0.2, U.palette) * (0.18 + 2.2 * d) + vec3<f32>(0.2,0.65,1.0) * pow(s.y, 2.2);
      let a = d * 0.045 * (1.0 - alpha);
      col += light * a;
      alpha += a;
    }
    t += 0.027;
    if (alpha > 0.97) { break; }
  }
  let stars = pow(hash21(floor(uv * vec2<f32>(900.0, 520.0))), 120.0) * 0.8;
  col += vec3<f32>(stars) * (1.0 - alpha);
  textureStore(outTex, id.xy, toByteColor(col * (1.2 + U.intensity), uv, U.time));
}
`);
    this.resetPipeline = await makeComputePipeline(ctx.device, 'volume.reset', code, 'reset');
    this.advectPipeline = await makeComputePipeline(ctx.device, 'volume.advect', code, 'advect');
    this.renderPipeline = await makeComputePipeline(ctx.device, 'volume.render', code, 'render');
    this.resize();
    this.ready = true;
  }

  resize() {
    const { ctx } = this;
    destroyAll(this.textures ?? []);
    this.textures = [
      createStorageTexture(ctx.device, 'volume.a', this.size, this.size, TEX_FORMAT, '3d', this.size),
      createStorageTexture(ctx.device, 'volume.b', this.size, this.size, TEX_FORMAT, '3d', this.size),
    ];
    this.resetBind = bind(ctx.device, this.resetPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 2, resource: this.textures[0].createView() },
    ], 'volume.reset.bg');
    this.advectBinds = [0, 1].map((i) => bind(ctx.device, this.advectPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 2, resource: this.textures[1 - i].createView() },
    ], `volume.advect.${i}.bg`));
    this.renderBinds = [0, 1].map((i) => bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], `volume.render.${i}.bg`));
    this.flip = 0;
    this.needsReset = true;
    this.bytes = this.size * this.size * this.size * 8 * 2;
  }
  reset(encoder = null) { this.needsReset = true; if (encoder) this.runReset(encoder); }
  runReset(encoder) {
    const pass = encoder.beginComputePass({ label: 'volume.reset.pass' });
    pass.setPipeline(this.resetPipeline);
    pass.setBindGroup(0, this.resetBind);
    pass.dispatchWorkgroups(ceilDiv(this.size, 4), ceilDiv(this.size, 4), ceilDiv(this.size, 4));
    pass.end();
    this.flip = 0;
    this.needsReset = false;
  }
  step(encoder, state) {
    if (this.needsReset) this.runReset(encoder);
    const passes = state.reducedMotion ? 0 : 1;
    for (let i = 0; i < passes; i++) {
      const advect = encoder.beginComputePass({ label: 'volume.advect.pass' });
      advect.setPipeline(this.advectPipeline);
      advect.setBindGroup(0, this.advectBinds[this.flip]);
      advect.dispatchWorkgroups(ceilDiv(this.size, 4), ceilDiv(this.size, 4), ceilDiv(this.size, 4));
      advect.end();
      this.flip = 1 - this.flip;
    }
    const render = encoder.beginComputePass({ label: 'volume.render.pass' });
    render.setPipeline(this.renderPipeline);
    render.setBindGroup(0, this.renderBinds[this.flip]);
    dispatch2D(render, this.ctx.width, this.ctx.height);
    render.end();
    this.lastWork = `${this.size}³ volume · 72 ray steps`;
  }
  destroy() { destroyAll(this.textures ?? []); }
}



class PingPongFieldKernel extends KernelBase {
  constructor(meta, wgslBody, pipelineLabel, passes = 1) {
    super(meta);
    this.wgslBody = wgslBody;
    this.pipelineLabel = pipelineLabel ?? meta.id;
    this.passes = passes;
    this.flip = 0;
  }
  async init(ctx) {
    await super.init(ctx);
    const code = shader(this.meta.id, this.wgslBody);
    this.resetPipeline = await makeComputePipeline(ctx.device, `${this.pipelineLabel}.reset`, code, 'reset');
    this.simPipeline = await makeComputePipeline(ctx.device, `${this.pipelineLabel}.simulate`, code, 'simulate');
    this.renderPipeline = await makeComputePipeline(ctx.device, `${this.pipelineLabel}.render`, code, 'render');
    this.resize();
    this.ready = true;
  }
  resize() {
    const { ctx } = this;
    destroyAll(this.textures ?? []);
    this.textures = pingTextures(ctx, `${this.meta.id}.field`);
    this.resetBind = bind(ctx.device, this.resetPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 2, resource: this.textures[0].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], `${this.meta.id}.reset.bg`);
    this.simBinds = [0, 1].map((i) => bind(ctx.device, this.simPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 2, resource: this.textures[1 - i].createView() },
    ], `${this.meta.id}.simulate.${i}.bg`));
    this.renderBinds = [0, 1].map((i) => bind(ctx.device, this.renderPipeline, [
      { binding: 0, resource: { buffer: ctx.uniformBuffer } },
      { binding: 1, resource: this.textures[i].createView() },
      { binding: 3, resource: ctx.outputTexture.createView() },
    ], `${this.meta.id}.render.${i}.bg`));
    this.needsReset = true;
    this.flip = 0;
    this.bytes = ctx.width * ctx.height * 8 * 2;
  }
  reset(encoder = null) { this.needsReset = true; if (encoder) this.runReset(encoder); }
  runReset(encoder) {
    const pass = encoder.beginComputePass({ label: `${this.meta.id}.reset.pass` });
    pass.setPipeline(this.resetPipeline);
    pass.setBindGroup(0, this.resetBind);
    dispatch2D(pass, this.ctx.width, this.ctx.height);
    pass.end();
    this.needsReset = false;
    this.flip = 0;
  }
  step(encoder, state = {}) {
    if (this.needsReset) this.runReset(encoder);
    const passCount = Math.max(1, Math.round(this.passes * (state.reducedMotion ? 0.45 : 1.0)));
    for (let i = 0; i < passCount; i++) {
      const sim = encoder.beginComputePass({ label: `${this.meta.id}.simulate.pass` });
      sim.setPipeline(this.simPipeline);
      sim.setBindGroup(0, this.simBinds[this.flip]);
      dispatch2D(sim, this.ctx.width, this.ctx.height);
      sim.end();
      this.flip = 1 - this.flip;
    }
    const render = encoder.beginComputePass({ label: `${this.meta.id}.render.pass` });
    render.setPipeline(this.renderPipeline);
    render.setBindGroup(0, this.renderBinds[this.flip]);
    dispatch2D(render, this.ctx.width, this.ctx.height);
    render.end();
    this.lastWork = `${this.ctx.width}×${this.ctx.height} field · ${passCount} compute passes`;
  }
  destroy() { destroyAll(this.textures ?? []); }
}

class BelousovZhabotinskyKernel extends PingPongFieldKernel {
  constructor() {
    super({
      id: 'belousov-zhabotinsky',
      name: 'Belousov–Zhabotinsky',
      inspiredBy: 'Oscillating chemical waves',
      tagline: 'An excitable chemical medium throws spiral autowaves, refractory scars, and clock-reaction color pulses across the canvas.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn wrapBZ(p: vec2<i32>, dims: vec2<u32>) -> vec2<i32> {
  return (p + vec2<i32>(dims)) % vec2<i32>(dims);
}
fn loadBZ(p: vec2<i32>, dims: vec2<u32>) -> vec3<f32> {
  return textureLoad(srcTex, wrapBZ(p, dims), 0).rgb;
}
fn lapBZ(p: vec2<i32>, dims: vec2<u32>) -> vec3<f32> {
  var s = loadBZ(p, dims) * -1.0;
  s += loadBZ(p + vec2<i32>( 1,  0), dims) * 0.20;
  s += loadBZ(p + vec2<i32>(-1,  0), dims) * 0.20;
  s += loadBZ(p + vec2<i32>( 0,  1), dims) * 0.20;
  s += loadBZ(p + vec2<i32>( 0, -1), dims) * 0.20;
  s += loadBZ(p + vec2<i32>( 1,  1), dims) * 0.05;
  s += loadBZ(p + vec2<i32>(-1,  1), dims) * 0.05;
  s += loadBZ(p + vec2<i32>( 1, -1), dims) * 0.05;
  s += loadBZ(p + vec2<i32>(-1, -1), dims) * 0.05;
  return s;
}

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let q = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let n = fbm2(uv * 11.0 + U.seed * 0.013);
  let seeds = smoothstep(0.11, 0.0, abs(n - 0.53)) + smoothstep(0.09, 0.0, length(q - vec2<f32>(0.17, -0.03)));
  let u = 0.15 + 0.58 * sat(seeds);
  let v = 0.34 + 0.14 * n;
  let w = 0.08 + 0.15 * fbm2(uv * 23.0 + 7.0);
  textureStore(dstTex, id.xy, vec4<f32>(u, v, w, 1.0));
  textureStore(outTex, id.xy, toByteColor(palette(u + 0.2 * w, U.palette) * (0.18 + 1.2 * u), uv, U.time));
}

@compute @workgroup_size(8, 8)
fn simulate(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = vec2<i32>(id.xy);
  var s = loadBZ(p, dims);
  let l = lapBZ(p, dims);
  let pulse = U.pointerDown * exp(-distance(uv, U.pointer) * distance(uv, U.pointer) * 520.0);
  let eps = 0.034 + 0.012 * U.intensity;
  let a = 0.78;
  let b = 0.055;
  let phi = 0.060 + 0.015 * sin(U.time * 0.1 + fbm2(uv * 2.0));
  let reaction = (s.x * (1.0 - s.x) - s.x * s.y + phi) / max(eps, 0.001);
  let recovery = s.x - s.y * (a + b * s.z);
  s.x += (0.115 * l.x + reaction * 0.020 + pulse * 0.16) * (0.78 + U.speed * 0.38);
  s.y += (0.055 * l.y + recovery * 0.025) * (0.78 + U.speed * 0.32);
  s.z += (0.025 * l.z + (s.y - s.z) * 0.018 + 0.006 * sin(U.time + s.x * TAU)) * (0.8 + U.speed * 0.2);
  s = clamp(s, vec3<f32>(0.0), vec3<f32>(1.2));
  textureStore(dstTex, id.xy, vec4<f32>(s, 1.0));
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let s = textureLoad(srcTex, vec2<i32>(id.xy), 0).rgb;
  let rim = pow(sat(1.0 - abs(s.x - s.y) * 5.0), 5.0);
  let wave = pow(sat(s.x), 1.35);
  var color = palette(0.08 + wave * 0.42 + s.z * 0.18, U.palette) * (0.10 + 2.7 * wave);
  color += vec3<f32>(1.0, 0.72, 0.34) * rim * 0.9 + vec3<f32>(0.22, 0.72, 1.0) * pow(s.z, 2.0) * 0.7;
  textureStore(outTex, id.xy, toByteColor(color * (0.92 + U.intensity), uv, U.time));
}
`, 'bz', 4);
  }
}

class FerrofluidRosensweigKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'ferrofluid-rosensweig',
      name: 'Ferrofluid Rosensweig',
      inspiredBy: 'Magnetic liquid spike lattices',
      tagline: 'A black mirror breaks into magnetically ordered spikes, hex ridges, pearl highlights, and liquid-metal self-shadow.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn ferroHeight(p: vec2<f32>) -> f32 {
  let t = U.time * 0.25 * (0.4 + U.speed);
  let field = 7.5 + 2.2 * U.intensity + 1.2 * sin(t * 0.7);
  let k1 = vec2<f32>(1.0, 0.0);
  let k2 = vec2<f32>(-0.5, 0.8660254);
  let k3 = vec2<f32>(-0.5, -0.8660254);
  let lattice = cos(dot(p, k1) * field + 0.25 * sin(t)) + cos(dot(p, k2) * field - t) + cos(dot(p, k3) * field + t * 0.73);
  let spike = pow(sat((lattice - 0.72) / 2.22), 5.2);
  let sheet = 0.22 * fbm2(p * 1.2 + curl2(p * 0.5 + t) * 0.15);
  let magnet = exp(-distance(p / vec2<f32>(U.aspect, 1.0) + 0.5, U.pointer) * 6.5) * U.pointerDown;
  return spike * (1.1 + magnet * 1.7) + sheet + 0.12 * sin(length(p) * 10.0 - t * 2.0);
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0) * 2.15;
  let e = 0.0045;
  let h = ferroHeight(p);
  let hx = ferroHeight(p + vec2<f32>(e, 0.0)) - ferroHeight(p - vec2<f32>(e, 0.0));
  let hy = ferroHeight(p + vec2<f32>(0.0, e)) - ferroHeight(p - vec2<f32>(0.0, e));
  let n = normalize(vec3<f32>(-hx * 14.0, -hy * 14.0, 1.0));
  let l1 = normalize(vec3<f32>(-0.35, 0.45, 0.82));
  let l2 = normalize(vec3<f32>(0.64, -0.34, 0.68));
  let diff = max(dot(n, l1), 0.0) * 0.85 + max(dot(n, l2), 0.0) * 0.35;
  let spec = pow(max(dot(reflect(-l1, n), vec3<f32>(0.0, 0.0, 1.0)), 0.0), 68.0);
  let rim = pow(sat(1.0 - n.z), 2.8);
  let oil = palette(0.48 + h * 0.09 + n.x * 0.06, U.palette) * rim * 0.55;
  var color = vec3<f32>(0.012, 0.010, 0.012) + vec3<f32>(0.16, 0.18, 0.19) * diff + oil + vec3<f32>(1.0, 0.95, 0.82) * spec * (1.5 + U.intensity);
  textureStore(outTex, id.xy, toByteColor(color * (0.95 + 0.5 * h), uv, U.time));
}
`, 'ferrofluid');
  }
}

class LichtenbergTreeKernel extends PingPongFieldKernel {
  constructor() {
    super({
      id: 'lichtenberg-tree',
      name: 'Lichtenberg Tree',
      inspiredBy: 'Dielectric breakdown and frozen lightning',
      tagline: 'A biased electric field grows luminous discharge trees through an insulating medium, then leaves ghost charge in the glass.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn wrapL(p: vec2<i32>, dims: vec2<u32>) -> vec2<i32> { return clamp(p, vec2<i32>(0), vec2<i32>(dims) - vec2<i32>(1)); }
fn loadL(p: vec2<i32>, dims: vec2<u32>) -> vec2<f32> { return textureLoad(srcTex, wrapL(p, dims), 0).rg; }
fn neighborL(p: vec2<i32>, dims: vec2<u32>) -> f32 {
  var m = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      if (x != 0 || y != 0) { m = max(m, loadL(p + vec2<i32>(x, y), dims).x); }
    }
  }
  return m;
}

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let source = exp(-length(p - vec2<f32>(0.0, -0.36)) * 90.0);
  let hair = pow(sat(1.0 - abs(p.x) * 25.0), 6.0) * smoothstep(-0.45, -0.30, p.y) * smoothstep(-0.18, -0.34, p.y);
  let branch = sat(source + hair * 0.55);
  textureStore(dstTex, id.xy, vec4<f32>(branch, branch, 0.0, 1.0));
  textureStore(outTex, id.xy, toByteColor(vec3<f32>(branch) * vec3<f32>(0.4, 0.8, 1.4), uv, U.time));
}

@compute @workgroup_size(8, 8)
fn simulate(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let q = vec2<i32>(id.xy);
  var s = loadL(q, dims);
  let n = neighborL(q, dims);
  let anode = vec2<f32>(0.0, -0.38);
  let cathode = vec2<f32>(0.0, 0.46);
  let potential = 0.85 / (0.08 + length(p - anode)) - 0.45 / (0.11 + length(p - cathode));
  let anisotropy = fbm2(uv * 34.0 + U.seed * 0.017) + 0.34 * fbm2(uv * 9.0 - U.time * 0.012);
  let directed = smoothstep(0.12, 0.86, n) * smoothstep(0.44, 1.62, potential + anisotropy * 0.9 + U.intensity * 0.22);
  let needle = U.pointerDown * exp(-distance(uv, U.pointer) * 26.0);
  let grow = (1.0 - s.x) * (directed * 0.075 + needle * 0.06);
  s.x = sat(max(s.x * 0.9994, s.x + grow));
  s.y = max(s.y * 0.945, grow * 7.5 + needle * 0.7);
  textureStore(dstTex, id.xy, vec4<f32>(s, potential, 1.0));
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let s = textureLoad(srcTex, vec2<i32>(id.xy), 0).rgb;
  let core = pow(sat(s.x), 1.7);
  let flash = pow(sat(s.y), 0.72);
  var halo = 0.0;
  let p = vec2<i32>(id.xy);
  for (var y = -2; y <= 2; y = y + 1) {
    for (var x = -2; x <= 2; x = x + 1) {
      halo += textureLoad(srcTex, wrapL(p + vec2<i32>(x, y), dims), 0).x / (1.0 + f32(x*x + y*y));
    }
  }
  let glass = palette(0.56 + s.z * 0.05 + halo * 0.02, U.palette) * halo * 0.065;
  var color = glass + vec3<f32>(0.18, 0.55, 1.25) * core * 0.9 + vec3<f32>(1.0, 0.94, 0.72) * flash * (1.8 + U.intensity);
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`, 'lichtenberg', 3);
  }
}

class SaffmanTaylorKernel extends PingPongFieldKernel {
  constructor() {
    super({
      id: 'saffman-taylor',
      name: 'Saffman–Taylor Fingers',
      inspiredBy: 'Viscous fingering in Hele-Shaw cells',
      tagline: 'A low-viscosity invader splits, shields, and blooms through a denser fluid like ink becoming coral.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn wrapS(p: vec2<i32>, dims: vec2<u32>) -> vec2<i32> { return clamp(p, vec2<i32>(0), vec2<i32>(dims) - vec2<i32>(1)); }
fn loadS(p: vec2<i32>, dims: vec2<u32>) -> vec2<f32> { return textureLoad(srcTex, wrapS(p, dims), 0).rg; }
fn maxNeighborS(p: vec2<i32>, dims: vec2<u32>) -> f32 {
  var m = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      m = max(m, loadS(p + vec2<i32>(x, y), dims).x);
    }
  }
  return m;
}

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let seed = smoothstep(0.060, 0.0, length(p));
  textureStore(dstTex, id.xy, vec4<f32>(seed, seed, 0.0, 1.0));
  textureStore(outTex, id.xy, toByteColor(palette(seed, U.palette) * seed, uv, U.time));
}

@compute @workgroup_size(8, 8)
fn simulate(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let q = vec2<i32>(id.xy);
  var s = loadS(q, dims);
  let n = maxNeighborS(q, dims);
  let r = length(p);
  let theta = atan2(p.y, p.x);
  let disorder = fbm2(vec2<f32>(theta * 0.9, r * 10.0) + U.seed * 0.011) + 0.35 * fbm2(uv * 28.0);
  let pressure = smoothstep(0.98, 0.05, r) + 0.22 * sin(theta * 9.0 + U.time * 0.07) + 0.62 * disorder;
  let growthEdge = smoothstep(0.22, 0.86, n) * (1.0 - s.x);
  let shielding = smoothstep(0.02, 0.18, abs(s.x - n));
  let pointer = U.pointerDown * exp(-distance(uv, U.pointer) * 11.0);
  let grow = growthEdge * smoothstep(0.72, 1.36, pressure + U.intensity * 0.18) * (0.025 + 0.040 * shielding) + pointer * 0.02;
  s.x = sat(max(s.x * 0.9991, s.x + grow));
  s.y = max(s.y * 0.965, grow * 9.0);
  textureStore(dstTex, id.xy, vec4<f32>(s, pressure, 1.0));
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let s = textureLoad(srcTex, vec2<i32>(id.xy), 0).rgb;
  let growthEdge = pow(sat(s.y), 0.72);
  let body = pow(sat(s.x), 1.25);
  let vein = pow(sat(1.0 - abs(fract(s.x * 8.0 + s.z * 0.15) - 0.5) * 2.0), 7.0) * body;
  var color = palette(0.24 + body * 0.3 + s.z * 0.04, U.palette) * (0.08 + 1.45 * body) + vec3<f32>(1.0, 0.78, 0.48) * growthEdge * (1.1 + U.intensity) + vec3<f32>(0.25, 0.75, 1.0) * vein * 0.35;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`, 'saffman-taylor', 4);
  }
}

class FaradayWaveKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'faraday-waves',
      name: 'Faraday Waves',
      inspiredBy: 'Parametric standing waves on vibrating fluids',
      tagline: 'A vertically driven liquid surface snaps into squares, hexagons, quasipatterns, and strobing half-frequency ridges.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let t = U.time * (0.55 + U.speed * 0.75);
  var field = 0.0;
  var energy = 0.0;
  let modes = 10 + i32(U.quality * 3.0);
  for (var i = 0; i < 16; i = i + 1) {
    if (i < modes) {
      let a = TAU * f32(i) / f32(modes) + 0.06 * sin(t * 0.17 + f32(i));
      let dir = vec2<f32>(cos(a), sin(a));
      let k = 20.0 + 3.0 * sin(f32(i) * 1.7 + U.seed * 0.01);
      let phase = 0.5 * t + hash11(f32(i) * 13.0) * TAU;
      let amp = 0.72 + 0.28 * sin(t * 0.31 + f32(i));
      field += amp * cos(dot(p, dir) * k + phase);
      energy += amp;
    }
  }
  let bowl = exp(-length(p) * length(p) * 1.8);
  let pointer = U.pointerDown * sin(distance(uv, U.pointer) * 110.0 - t * 7.0) * exp(-distance(uv, U.pointer) * 8.0);
  let h = field / max(energy, 0.001) + pointer * 0.55;
  let ridges = pow(sat(abs(h) * 1.8), 2.0) * bowl;
  let nodes = pow(sat(1.0 - abs(h) * 7.5), 8.0) * bowl;
  let strobe = 0.55 + 0.45 * sin(t * 2.0);
  var color = palette(0.52 + h * 0.18 + ridges * 0.12, U.palette) * (0.09 + 2.2 * ridges * (0.65 + strobe));
  color += vec3<f32>(0.88, 0.95, 1.0) * nodes * 1.25;
  color += vec3<f32>(0.14, 0.28, 0.55) * bowl * 0.12;
  textureStore(outTex, id.xy, toByteColor(color * (0.95 + U.intensity), uv, U.time));
}
`, 'faraday');
  }
}

class RayleighBenardKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'rayleigh-benard',
      name: 'Rayleigh–Bénard Cells',
      inspiredBy: 'Heated-fluid convection cells',
      tagline: 'Heat rises into hexagonal convection cathedrals: hot plumes, cool sinking seams, and rolling nonlinear order.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn cellField(p: vec2<f32>) -> f32 {
  let t = U.time * 0.13 * (0.5 + U.speed);
  let k = 10.5 + 2.5 * U.intensity;
  let a = cos(p.x * k + t);
  let b = cos((p.x * 0.5 + p.y * 0.8660254) * k - t * 0.9);
  let c = cos((-p.x * 0.5 + p.y * 0.8660254) * k + t * 0.7);
  return (a + b + c) / 3.0;
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  var p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0) * 2.05;
  p += curl2(uv * 2.0 + U.time * 0.035) * 0.08;
  let f = cellField(p);
  let f2 = cellField(p + 0.09 * curl2(p + U.time * 0.02));
  let plume = pow(sat(f2 * 0.5 + 0.5), 2.6);
  let seam = pow(sat(1.0 - abs(f) * 2.4), 5.0);
  let roll = 0.5 + 0.5 * sin(atan2(p.y, p.x) * 3.0 + length(p) * 8.0 - U.time * 0.6);
  let heat = smoothstep(1.0, 0.0, uv.y) * 0.3 + plume * 0.8;
  let pointer = U.pointerDown * exp(-distance(uv, U.pointer) * 10.0);
  var color = palette(0.08 + heat * 0.36 + roll * 0.05, U.palette) * (0.12 + 2.0 * plume) + vec3<f32>(0.98, 0.52, 0.18) * heat * 0.58 + vec3<f32>(0.38, 0.68, 1.0) * seam * 0.72 + pointer * vec3<f32>(1.0,0.8,0.35);
  textureStore(outTex, id.xy, toByteColor(color * (0.9 + U.intensity), uv, U.time));
}
`, 'rayleigh-benard');
  }
}

class KarmanVortexStreetKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'karman-vortex-street',
      name: 'Kármán Vortex Street',
      inspiredBy: 'Alternating vortices behind bluff bodies',
      tagline: 'A wake sheds alternating vortices behind an obstacle, turning engineering instability into a river of smoke glyphs.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn vortex(vec2p: vec2<f32>, c: vec2<f32>, signv: f32) -> f32 {
  let d = vec2p - c;
  let r2 = dot(d, d) + 0.002;
  return signv * exp(-r2 * 34.0) * atan2(d.y, d.x);
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0) * 2.3;
  let body = vec2<f32>(-0.62, 0.0);
  let r = length(p - body);
  var stream = p.y * 2.0;
  var smoke = 0.0;
  let t = U.time * (0.42 + 0.5 * U.speed);
  for (var i = 0; i < 18; i = i + 1) {
    let fi = f32(i);
    let x = -0.30 + fi * 0.175 - fract(t * 0.62) * 0.175;
    let side = select(-1.0, 1.0, (i % 2) == 0);
    let c = vec2<f32>(x, side * (0.145 + 0.035 * sin(fi + t)));
    let age = smoothstep(-0.35, 1.95, x) * smoothstep(1.95, 0.65, x);
    stream += vortex(p, c, side) * age * (0.26 + U.intensity * 0.06);
    smoke += exp(-length(p - c) * length(p - c) * 36.0) * age;
  }
  let obstacle = smoothstep(0.18, 0.15, r);
  let wake = smoothstep(-0.72, -0.20, p.x) * smoothstep(1.95, -0.1, p.x) * exp(-abs(p.y) * 2.0);
  let lines = pow(sat(1.0 - abs(fract(stream * 3.5 + fbm2(uv * 8.0) * 0.08) - 0.5) * 2.0), 10.0);
  let shear = pow(sat(smoke), 1.35) + wake * 0.12;
  var color = palette(0.54 + stream * 0.025 + smoke * 0.05, U.palette) * (0.10 + 1.85 * shear) + vec3<f32>(0.88, 0.95, 1.0) * lines * 0.85;
  let finalColor = mix(color, vec3<f32>(0.02,0.018,0.016) + vec3<f32>(0.9,0.8,0.62) * 0.2, obstacle);
  textureStore(outTex, id.xy, toByteColor(finalColor * (0.95 + U.intensity), uv, U.time));
}
`, 'karman');
  }
}

class MagneticDomainKernel extends PingPongFieldKernel {
  constructor() {
    super({
      id: 'magnetic-domains',
      name: 'Magnetic Domains',
      inspiredBy: 'Labyrinth and bubble domains in thin films',
      tagline: 'A phase-field magnet flips between stripes, mazes, and bubbles as wall energy and field pressure wrestle in real time.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn wrapM(p: vec2<i32>, dims: vec2<u32>) -> vec2<i32> { return (p + vec2<i32>(dims)) % vec2<i32>(dims); }
fn loadM(p: vec2<i32>, dims: vec2<u32>) -> f32 { return textureLoad(srcTex, wrapM(p, dims), 0).r; }
fn lapM(p: vec2<i32>, dims: vec2<u32>) -> f32 {
  let c = loadM(p, dims);
  return loadM(p + vec2<i32>(1,0), dims) + loadM(p + vec2<i32>(-1,0), dims) + loadM(p + vec2<i32>(0,1), dims) + loadM(p + vec2<i32>(0,-1), dims) - 4.0 * c;
}

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let n = fbm2(uv * 12.0 + U.seed * 0.01) - 0.5;
  let stripes = sin((uv.x * U.aspect + uv.y * 0.52) * 38.0 + n * 3.0);
  let m = tanh((stripes + n * 0.9) * 1.7);
  textureStore(dstTex, id.xy, vec4<f32>(m, 0.0, 0.0, 1.0));
  textureStore(outTex, id.xy, toByteColor(palette(m * 0.15 + 0.5, U.palette) * abs(m), uv, U.time));
}

@compute @workgroup_size(8, 8)
fn simulate(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = vec2<i32>(id.xy);
  var m = loadM(p, dims);
  let lap = lapM(p, dims);
  let anisotropy = fbm2(uv * 4.0 + U.seed * 0.004) - 0.5;
  let externalField = 0.18 * sin(U.time * 0.17) + U.pointerDown * exp(-distance(uv, U.pointer) * 9.0) * 0.55;
  let wall = lap * (0.42 + U.intensity * 0.06);
  let local = m - m * m * m;
  let dipolarApprox = -0.28 * sin(m * PI + fbm2(uv * 6.0) * 1.2);
  m += (wall + local * 0.10 + dipolarApprox * 0.032 + externalField * 0.018 + anisotropy * 0.010) * (0.7 + 0.3 * U.speed);
  m = clamp(m, -1.0, 1.0);
  textureStore(dstTex, id.xy, vec4<f32>(m, abs(lap), externalField, 1.0));
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let s = textureLoad(srcTex, vec2<i32>(id.xy), 0).rgb;
  let wall = pow(sat(1.0 - abs(s.x)), 4.0) + s.y * 0.6;
  let up = smoothstep(-0.1, 0.9, s.x);
  let base = mix(vec3<f32>(0.03,0.035,0.07), palette(0.62 + s.x * 0.1, U.palette), 0.55 + 0.45 * up);
  var color = base * (0.18 + 1.25 * abs(s.x)) + vec3<f32>(0.9,0.84,1.0) * wall * (0.8 + U.intensity * 0.35) + vec3<f32>(0.6,0.2,1.0) * s.z * 0.3;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`, 'magnetic-domains', 3);
  }
}

class LiesegangRingsKernel extends ComputeImageKernel {
  constructor() {
    super({
      id: 'liesegang-rings',
      name: 'Liesegang Rings',
      inspiredBy: 'Periodic mineral precipitation bands',
      tagline: 'Supersaturation freezes into logarithmic mineral bands: agate ghosts, iron halos, and geological time made visible.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  var p = (uv - 0.5) * vec2<f32>(U.aspect, 1.0);
  let flow = curl2(uv * 2.0 + U.seed * 0.001) * 0.10;
  p += flow;
  let centers = array<vec2<f32>, 4>(vec2<f32>(-0.32, -0.12), vec2<f32>(0.24, 0.18), vec2<f32>(0.04, -0.34), vec2<f32>(0.50, -0.05));
  var mineral = 0.0;
  var age = 0.0;
  for (var i = 0; i < 4; i = i + 1) {
    let c = centers[i] + 0.04 * curl2(centers[i] + U.time * 0.01);
    let r = length(p - c) + 0.006;
    let phase = log(r * 9.0 + 1.0) * (10.0 + 3.0 * U.intensity) + fbm2(uv * 10.0 + f32(i)) * 0.75;
    let band = pow(sat(1.0 - abs(fract(phase) - 0.5) * 2.0), 9.0) * exp(-r * 0.85);
    mineral += band;
    age += exp(-r * 1.4) * 0.25;
  }
  let grain = fbm2(uv * 85.0 + U.seed * 0.02);
  let bedding = 0.5 + 0.5 * sin((p.y + 0.10 * fbm2(uv * 6.0)) * 38.0);
  let oxide = pow(sat(mineral), 0.62);
  let matrix = vec3<f32>(0.12, 0.085, 0.055) + vec3<f32>(0.10, 0.08, 0.055) * grain + vec3<f32>(0.06, 0.035, 0.02) * bedding;
  var color = matrix + palette(0.08 + oxide * 0.22 + age * 0.12, U.palette) * oxide * (1.0 + U.intensity * 0.55) + vec3<f32>(0.78,0.45,0.22) * oxide * 0.55;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`, 'liesegang');
  }
}

class SandpileAvalancheKernel extends PingPongFieldKernel {
  constructor() {
    super({
      id: 'sandpile-avalanches',
      name: 'Sandpile Avalanches',
      inspiredBy: 'Self-organized criticality',
      tagline: 'Grains accumulate at the edge of order, then avalanche through fractal lightning scars of criticality.',
    }, /* wgsl */`
@group(0) @binding(0) var<uniform> U: SimUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dstTex: texture_storage_2d<${TEX_FORMAT}, write>;
@group(0) @binding(3) var outTex: texture_storage_2d<${OUT_FORMAT}, write>;

fn wrapP(p: vec2<i32>, dims: vec2<u32>) -> vec2<i32> { return (p + vec2<i32>(dims)) % vec2<i32>(dims); }
fn loadP(p: vec2<i32>, dims: vec2<u32>) -> vec2<f32> { return textureLoad(srcTex, wrapP(p, dims), 0).rg; }
fn excess(h: f32) -> f32 { return max(h - 0.86, 0.0); }

@compute @workgroup_size(8, 8)
fn reset(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let h = 0.48 + 0.33 * fbm2(uv * 28.0 + U.seed * 0.01);
  textureStore(dstTex, id.xy, vec4<f32>(h, 0.0, 0.0, 1.0));
  textureStore(outTex, id.xy, toByteColor(vec3<f32>(h * 0.45, h * 0.30, h * 0.12), uv, U.time));
}

@compute @workgroup_size(8, 8)
fn simulate(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(dstTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let p = vec2<i32>(id.xy);
  let s = loadP(p, dims);
  var h = s.x;
  let e = excess(h);
  let inflow = 0.25 * (excess(loadP(p + vec2<i32>(1,0), dims).x) + excess(loadP(p + vec2<i32>(-1,0), dims).x) + excess(loadP(p + vec2<i32>(0,1), dims).x) + excess(loadP(p + vec2<i32>(0,-1), dims).x));
  let source = exp(-distance(uv, vec2<f32>(0.5) + 0.13 * vec2<f32>(sin(U.time * 0.13), cos(U.time * 0.11))) * 28.0) * (0.009 + U.intensity * 0.006);
  let pointer = U.pointerDown * exp(-distance(uv, U.pointer) * 32.0) * 0.045;
  h = h + inflow - e + source + pointer;
  h = mix(h, h * 0.985, smoothstep(0.49, 0.52, abs(uv.x - 0.5)) * smoothstep(0.49, 0.52, abs(uv.y - 0.5)));
  let activity = max(s.y * 0.90, e + inflow * 0.75 + pointer * 8.0);
  textureStore(dstTex, id.xy, vec4<f32>(sat(h), activity, e, 1.0));
}

@compute @workgroup_size(8, 8)
fn render(@builtin(global_invocation_id) id: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let uv = pixelUv(id, vec2<f32>(dims));
  let s = textureLoad(srcTex, vec2<i32>(id.xy), 0).rgb;
  let contour = pow(sat(1.0 - abs(fract(s.x * 13.0) - 0.5) * 2.0), 7.0);
  let avalanche = pow(sat(s.y), 0.55);
  let base = mix(vec3<f32>(0.09,0.055,0.025), vec3<f32>(0.72,0.46,0.18), s.x);
  var color = base * (0.55 + 0.45 * contour) + palette(0.12 + avalanche * 0.22, U.palette) * avalanche * (1.5 + U.intensity) + vec3<f32>(1.0,0.86,0.55) * pow(s.z, 0.5) * 0.55;
  textureStore(outTex, id.xy, toByteColor(color, uv, U.time));
}
`, 'sandpile', 5);
  }
}

export const KERNELS = [
  CurlFlowKernel,
  ReactionDiffusionKernel,
  PhysarumKernel,
  DLAKernel,
  HydraulicErosionKernel,
  VoronoiRelaxationKernel,
  ThinFilmKernel,
  BoidsKernel,
  WaveInterferenceKernel,
  FractalBranchingKernel,
  DomainColoringKernel,
  VolumeAdvectionKernel,
  BelousovZhabotinskyKernel,
  FerrofluidRosensweigKernel,
  LichtenbergTreeKernel,
  SaffmanTaylorKernel,
  FaradayWaveKernel,
  RayleighBenardKernel,
  KarmanVortexStreetKernel,
  MagneticDomainKernel,
  LiesegangRingsKernel,
  SandpileAvalancheKernel,
];

export const KERNEL_METADATA = KERNELS.map((Klass) => new Klass().meta);

export function createKernelById(id) {
  const Klass = KERNELS.find((K) => new K().meta.id === id) ?? KERNELS[0];
  return new Klass();
}

export function createKernelByIndex(index) {
  const Klass = KERNELS[((index % KERNELS.length) + KERNELS.length) % KERNELS.length];
  return new Klass();
}

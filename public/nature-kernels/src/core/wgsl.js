export const UNIFORM_WGSL = /* wgsl */`
struct SimUniforms {
  resolution: vec2<f32>,
  invResolution: vec2<f32>,
  pointer: vec2<f32>,
  pointerDelta: vec2<f32>,
  time: f32,
  deltaTime: f32,
  frame: f32,
  seed: f32,
  intensity: f32,
  speed: f32,
  quality: f32,
  aspect: f32,
  pointerDown: f32,
  reducedMotion: f32,
  palette: f32,
  _pad0: f32,
  studio0: vec4<f32>,
  studio1: vec4<f32>,
  studio2: vec4<f32>,
  studio3: vec4<f32>,
  studioColor0: vec4<f32>,
  studioColor1: vec4<f32>,
  studioColor2: vec4<f32>,
  studioColor3: vec4<f32>,
  studioColor4: vec4<f32>,
  studioColor5: vec4<f32>,
  studioColor6: vec4<f32>,
  studioColor7: vec4<f32>,
};
`;

export const COMMON_WGSL = /* wgsl */`
const PI: f32 = 3.141592653589793;
const TAU: f32 = 6.283185307179586;

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn sat3(x: vec3<f32>) -> vec3<f32> { return clamp(x, vec3<f32>(0.0), vec3<f32>(1.0)); }
fn safeNormalize(v: vec2<f32>) -> vec2<f32> {
  let l = length(v);
  if (l < 0.00001) { return vec2<f32>(0.0, 0.0); }
  return v / l;
}
fn hash11(p: f32) -> f32 {
  return fract(sin(p * 127.1 + 311.7) * 43758.5453123);
}
fn hash21(p: vec2<f32>) -> f32 {
  return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453123);
}
fn hash31(p: vec3<f32>) -> f32 {
  return fract(sin(dot(p, vec3<f32>(127.1, 311.7, 74.7))) * 43758.5453123);
}
fn rot2(a: f32) -> mat2x2<f32> {
  let c = cos(a);
  let s = sin(a);
  return mat2x2<f32>(vec2<f32>(c, s), vec2<f32>(-s, c));
}
fn noise2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i + vec2<f32>(0.0, 0.0));
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fbm2(p0: vec2<f32>) -> f32 {
  var p = p0;
  var a = 0.5;
  var v = 0.0;
  var m = mat2x2<f32>(vec2<f32>(1.62, 1.17), vec2<f32>(-1.17, 1.62));
  for (var i = 0; i < 5; i = i + 1) {
    v += a * noise2(p);
    p = m * p + vec2<f32>(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}
fn curl2(p: vec2<f32>) -> vec2<f32> {
  let e = 0.035;
  let n1 = fbm2(p + vec2<f32>(0.0, e));
  let n2 = fbm2(p - vec2<f32>(0.0, e));
  let n3 = fbm2(p + vec2<f32>(e, 0.0));
  let n4 = fbm2(p - vec2<f32>(e, 0.0));
  return vec2<f32>(n1 - n2, -(n3 - n4)) / (2.0 * e);
}
fn hsv2rgb(c: vec3<f32>) -> vec3<f32> {
  let p = abs(fract(c.xxx + vec3<f32>(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - vec3<f32>(3.0));
  return c.z * mix(vec3<f32>(1.0), clamp(p - vec3<f32>(1.0), vec3<f32>(0.0), vec3<f32>(1.0)), c.y);
}
fn tonemap(x: vec3<f32>) -> vec3<f32> {
  let y = max(x, vec3<f32>(0.0));
  return sat3(vec3<f32>(1.0) - exp(-y));
}
fn acesApprox(v0: vec3<f32>) -> vec3<f32> {
  let v = max(v0, vec3<f32>(0.0));
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return sat3((v * (a * v + vec3<f32>(b))) / (v * (c * v + vec3<f32>(d)) + vec3<f32>(e)));
}
fn studioPalette(t0: f32) -> vec3<f32> {
  let t = sat(t0);
  if (t < 0.142857) { return mix(U.studioColor0.rgb, U.studioColor1.rgb, smoothstep(0.0, 0.142857, t)); }
  if (t < 0.285714) { return mix(U.studioColor1.rgb, U.studioColor2.rgb, smoothstep(0.142857, 0.285714, t)); }
  if (t < 0.428571) { return mix(U.studioColor2.rgb, U.studioColor3.rgb, smoothstep(0.285714, 0.428571, t)); }
  if (t < 0.571428) { return mix(U.studioColor3.rgb, U.studioColor4.rgb, smoothstep(0.428571, 0.571428, t)); }
  if (t < 0.714285) { return mix(U.studioColor4.rgb, U.studioColor5.rgb, smoothstep(0.571428, 0.714285, t)); }
  if (t < 0.857142) { return mix(U.studioColor5.rgb, U.studioColor6.rgb, smoothstep(0.714285, 0.857142, t)); }
  return mix(U.studioColor6.rgb, U.studioColor7.rgb, smoothstep(0.857142, 1.0, t));
}
fn palette(t0: f32, mode: f32) -> vec3<f32> {
  let warp = sin((t0 + U.seed * 0.001) * TAU) * U.studio2.x * 0.08;
  let t = sat(t0 + warp);
  let banded = mix(t, smoothstep(0.0, 1.0, t), sat(U.studio2.y));
  let aurora = 0.55 + 0.45 * cos(TAU * (vec3<f32>(0.00, 0.25, 0.55) + banded + vec3<f32>(0.0, 0.12, 0.28)));
  let ember = vec3<f32>(1.35, 0.45, 0.12) * pow(max(0.0, 1.0 - abs(banded - 0.22) * 1.4), 0.6) + vec3<f32>(0.08, 0.02, 0.01);
  let pearl = vec3<f32>(0.78, 0.88, 1.0) + 0.25 * cos(TAU * (vec3<f32>(0.0, 0.18, 0.36) + banded));
  let nocturne = vec3<f32>(0.04, 0.08, 0.16) + vec3<f32>(0.18, 0.38, 0.75) * pow(sat(banded), 1.8) + vec3<f32>(0.55, 0.15, 0.65) * pow(sat(1.0 - abs(banded - 0.72) * 2.0), 3.0);
  var base = nocturne;
  if (mode < 0.5) { base = aurora; }
  else if (mode < 1.5) { base = ember; }
  else if (mode < 2.5) { base = pearl; }
  return sat3(mix(base, studioPalette(banded), sat(U.studio0.x)));
}
fn vignette(uv: vec2<f32>) -> f32 {
  let q = uv * (1.0 - uv.yx);
  return pow(sat(q.x * q.y * 16.0), 0.18);
}
fn filmGrain(uv: vec2<f32>, t: f32) -> f32 {
  return hash21(uv * vec2<f32>(1731.0, 971.0) + t) - 0.5;
}
fn pixelUv(id: vec3<u32>, resolution: vec2<f32>) -> vec2<f32> {
  return (vec2<f32>(id.xy) + vec2<f32>(0.5)) / resolution;
}
fn toByteColor(c0: vec3<f32>, uv: vec2<f32>, time: f32) -> vec4<f32> {
  var c = c0;
  let lum = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  c = mix(vec3<f32>(lum), c, max(0.0, U.studio0.y));
  c = (c - vec3<f32>(0.5)) * max(0.0, U.studio0.z) + vec3<f32>(0.5);
  let radial = length(uv - vec2<f32>(0.5));
  let edge = pow(1.0 - sat(abs(radial - 0.36) * 3.1), 2.0) * (0.35 + 0.65 * sat(lum * 1.4));
  c += U.studioColor5.rgb * pow(max(lum - 0.32, 0.0), 1.6) * U.studio0.w * 0.28;
  c += mix(U.studioColor4.rgb, U.studioColor7.rgb, sat(edge)) * edge * U.studio2.z * 0.08;
  c += U.studioColor6.rgb * pow(max(lum, 0.0), 4.0) * U.studio2.w * 0.16;
  c = mix(c, U.studioColor0.rgb + c * c, sat(U.studio1.z) * 0.18);
  c = c / (vec3<f32>(1.0) + c * U.studio1.w * 0.18);
  let grainScale = mix(0.35, 5.0, sat(U.studio1.x));
  let g = filmGrain(uv * grainScale, floor(time * 24.0)) * (0.012 + U.studio3.x * 0.04);
  let v = mix(1.0, vignette(uv), sat(U.studio1.y));
  return vec4<f32>(sat3(acesApprox(c) * v + vec3<f32>(g)), 1.0);
}
`;

export const PRESENT_WGSL = /* wgsl */`
struct VsOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};
@vertex fn vs(@builtin(vertex_index) vertexIndex: u32) -> VsOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -3.0),
    vec2<f32>( 3.0,  1.0),
    vec2<f32>(-1.0,  1.0)
  );
  var out: VsOut;
  out.position = vec4<f32>(p[vertexIndex], 0.0, 1.0);
  out.uv = p[vertexIndex] * 0.5 + vec2<f32>(0.5);
  out.uv.y = 1.0 - out.uv.y;
  return out;
}
@group(0) @binding(0) var presentSampler: sampler;
@group(0) @binding(1) var presentTexture: texture_2d<f32>;
@fragment fn fs(in: VsOut) -> @location(0) vec4<f32> {
  let color = textureSample(presentTexture, presentSampler, in.uv);
  return vec4<f32>(pow(color.rgb, vec3<f32>(1.0 / 2.2)), color.a);
}
`;

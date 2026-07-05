# Architecture

## Intent

This project treats natural processes as interactive compute instruments. Each kernel should feel like a living material, not a static shader wallpaper. The architecture favors durable primitives over one-off tricks: storage buffers, storage textures, ping-pong state, compute dispatches, deterministic initialization, and visible diagnostics.

Version 4 expands the atlas from twelve to twenty-two kernels and adds a reusable stateful field abstraction for phenomena that evolve by local update: chemical waves, dielectric breakdown, viscous fingering, magnetic domains, and sandpile avalanches.

## Major decisions

### WebGPU first

The edition uses WebGPU compute pipelines and WGSL rather than fragment-shader-as-compute tricks. This enables storage buffers, atomics, spatial hashes, 3D storage textures, and direct compute dispatches.

### Static, dependency-free application

The project deliberately avoids a build step. That keeps the artifact inspectable and easy to deploy. ES modules provide enough structure without introducing bundler complexity.

### Hybrid kernel model

The gallery has four classes of kernels:

1. **Texture ping-pong simulations** — curl flow, reaction-diffusion, erosion, Belousov–Zhabotinsky, Lichtenberg, Saffman–Taylor, magnetic domains, sandpile avalanches.
2. **Agent/buffer simulations** — Physarum, DLA, boids, Voronoi seed relaxation.
3. **Compute image synthesis** — thin-film, waves, fractal branching, domain coloring, ferrofluid spikes, Faraday waves, Rayleigh–Bénard cells, Kármán vortex street, Liesegang rings.
4. **Volume synthesis** — 3D volume advection with compute raymarch presentation.

### Diagnostics as product quality

The app exposes `window.__NKG` for snapshotting, switching, probing kernels, and MinimalShade Studio control injection. Host apps can set 8 custom color anchors and 12 material/finish knobs without recompiling any compute kernel. This is intentionally part of maintainability: graphics failures should be discoverable and reproducible.

## Resource lifecycle

1. Request high-performance adapter.
2. Request device with no nonessential optional features.
3. Configure WebGPU canvas context.
4. Create presentation render pipeline.
5. Allocate output storage texture.
6. Allocate the shared uniform buffer, including base simulation uniforms, 16 Studio knob floats, and 8 RGBA Studio color anchors.
7. Compile selected kernel pipelines.
8. Allocate kernel state resources.
9. Per frame:
   - update uniform buffer,
   - dispatch compute passes,
   - render output texture to canvas,
   - update diagnostics.
10. On resize/quality change:
   - recreate output texture,
   - recreate current kernel resources,
   - reseed safely.

## New v4 abstraction: `PingPongFieldKernel`

Many phenomena need the same lifecycle:

```text
reset field → simulate N passes → render current state
```

`PingPongFieldKernel` packages that lifecycle around two `rgba16float` storage textures. Each subclass provides WGSL entry points named `reset`, `simulate`, and `render`. The abstraction keeps the new kernels compact without hiding the simulation logic.

## Performance principles

- Prefer compute passes with large coherent workgroups.
- Use storage buffers for agent state and atomics.
- Use storage textures for spatial fields and final images.
- Avoid optional timestamp-query dependency.
- Cap device pixel ratio and expose resolution scale.
- Keep expensive algorithms scalable with quality tiers.
- Reuse pipelines; recreate only resources affected by resolution/quality.
- Keep persistent field kernels local and cache-friendly.

## Failure states

- No `navigator.gpu`: visible UI error.
- No adapter: visible UI error.
- Shader/pipeline creation error: surfaced in the panel and console.
- Device loss: panel error with reason.
- Headless/CI without WebGPU: optional smoke test reports skip; strict smoke test fails.

## Accessibility and polish

- Controls have labels and keyboard affordances.
- Status uses `aria-live`.
- Reduced-motion preference reduces simulation stepping where appropriate.
- UI can be hidden or softened into cinema mode.
- Touch and pointer input share the same normalized interaction path.

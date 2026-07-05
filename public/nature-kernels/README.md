# Natural Phenomena Kernels · WebGPU Compute Edition v4

A dependency-free WebGPU compute gallery for **22 natural phenomena kernels**. It is designed as an instrument: fast to run, easy to inspect, resilient to failures, visually alive, and structured for long-term extension.

This edition uses WGSL compute pipelines, storage buffers, storage textures, atomics, ping-pong fields, 3D storage textures, async pipeline creation, visible diagnostics, and a single final presentation pass. The v4 expansion adds ten more researched phenomena, introduces a reusable `PingPongFieldKernel` abstraction, and exposes a MinimalShade Studio uniform extension for 8 custom color anchors plus 12 material/finish knobs.

## Included kernels

| Kernel | Compute strategy | Inspired by |
| --- | --- | --- |
| Curl Flow | Ping-pong `rgba16float` dye advection through curl noise | Smoke, oceans, Jupiter |
| Reaction-Diffusion | Multi-pass Gray–Scott solver | Coral, leopard spots, shells |
| Physarum | Adaptive-scale GPU agents + atomic trail deposition | Slime mold networks |
| DLA | Random walkers + atomic occupancy field | Frost, crystals, lightning |
| Hydraulic Erosion | Height / water / sediment ping-pong simulation | Rivers, canyons |
| Voronoi Relaxation | GPU-updated moving seed field + power diagram render | Cells, dragonfly wings |
| Thin-Film Interference | Wavelength-inspired compute image synthesis | Soap bubbles, butterfly wings |
| Boids | Spatial hash + GPU flocking + trail deposition | Birds, fish |
| Wave Interference | Multi-emitter coherent wave field | Water, cymatics |
| Fractal Branching | Recursive vascular / tree distance field | Trees, lungs, roots |
| Domain Coloring | Complex-function phase / magnitude visualization | Complex analysis |
| Volume Advection | 3D `rgba16float` volume advection + raymarch | Nebulae, aurora, smoke |
| Belousov–Zhabotinsky | Stateful excitable chemical-wave field | Oscillating chemical spirals |
| Ferrofluid Rosensweig | Analytic spike-height field with normal shading | Magnetic liquid spikes |
| Lichtenberg Tree | Stateful electric-field-biased growth | Dielectric breakdown |
| Saffman–Taylor Fingers | Stateful radial viscous-fingering growth | Hele-Shaw flow |
| Faraday Waves | Multi-mode parametric standing-wave synthesis | Vibrated liquid surfaces |
| Rayleigh–Bénard Cells | Hexagonal convection-cell synthesis | Heated shallow fluids |
| Kármán Vortex Street | Alternating wake-vortex field | Flow behind bluff bodies |
| Magnetic Domains | Stateful phase-field labyrinth/bubble simulation | Thin magnetic films |
| Liesegang Rings | Log-periodic mineral precipitation bands | Geologic cement bands |
| Sandpile Avalanches | Stateful toppling cellular field | Self-organized criticality |

## Run

```bash
cd nature-kernels-webgpu-plus10
python3 -m http.server 4173
```

Open:

```text
http://localhost:4173
```

WebGPU targets secure contexts. Modern browsers treat `localhost` as a trustworthy development origin; ordinary `file://` usage is not the intended deployment path.

## Test

```bash
npm test
```

This runs deterministic static validation: JavaScript syntax, imports, exported kernel metadata, WGSL module structure, compute entry points, architecture markers, diagnostics, accessibility markers, and package shape.

Optional browser probe:

```bash
npm run test:browser
```

That command launches Chromium with WebGPU flags, serves the app locally, waits for `window.__NKG.ready`, and probes every kernel. In GPU-less CI/container environments it may fail because `navigator.gpu` is unavailable; use `npm run test:browser:optional` when you want the same probe to report the limitation without failing the process.

## Debug API

Open the browser console:

```js
await window.__NKG.ready
window.__NKG.snapshot()
await window.__NKG.switchKernel(12)
await window.__NKG.probeAll(3)
window.__NKG.setStudioKnob(0, 0.85)       // actual color override
window.__NKG.setStudioColor(0, [0.96, 0.36, 0.41])
window.__NKG.resetStudio()
```

## Controls

- Drag / touch: disturb, seed, attract, or magnetize the active system.
- MinimalShade host: proxies 8 editable Studio colors and 12 material/finish knobs through `window.__NKG` into the uniform buffer every frame.
- Left/right arrows: switch kernels.
- Space: pause / resume.
- `R`: reseed.
- `H`: hide / show UI.
- `F`: fullscreen.
- `S` or PNG button: export the canvas.

## Browser notes

The app requires WebGPU. It uses core-oriented primitives: compute pipelines, storage buffers, storage textures, sampled textures, atomics, and a standard canvas render pass. It intentionally avoids optional timestamp queries so the artifact remains more portable across browsers and GPU drivers.

The implementation avoids depending on read-write color storage textures for portability. Simulation state is stored in buffers, write-only storage textures, or ping-pong texture pairs, then resolved to the final output texture.

## Project structure

```text
index.html                 Static shell, visual system, accessible controls
package.json               Local scripts and metadata
README.md                  Run, test, and product notes
docs/ARCHITECTURE.md       System design, lifecycle, and tradeoffs
docs/PHENOMENA.md          Research notes for the ten-kernel expansion
src/
  main.js                  App lifecycle, UI, debug API, animation loop
  core/
    gpu.js                 WebGPU device/context/resource/present helpers
    utils.js               Deterministic seeds, helpers, UI utilities
    wgsl.js                Shared WGSL utilities and present shader
  kernels/
    registry.js            Kernel classes and WGSL compute programs
tools/
  static-validate.mjs      Static architecture validation
  browser-smoke.mjs        Optional headless browser smoke/probe
```

## Deployment

This is static-site deployable. Upload the directory to any HTTPS host that serves ES modules with correct MIME types. No bundler, framework, server process, or external asset pipeline is required.

## Known tradeoffs

- WebGPU support varies by browser/device. The app has a visible fallback panel and runtime diagnostic surface.
- Several kernels are artistic real-time approximations rather than laboratory-grade solvers.
- The v4 persistent additions use ping-pong storage textures rather than sparse adaptive grids. This keeps them portable and inspectable.
- The browser runtime probe requires a machine/browser exposing `navigator.gpu`; the included optional smoke test reports when that is unavailable.

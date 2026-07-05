# MinimalShade

A local AI-assisted studio for beautiful, bespoke, efficient shaders and visual kernels.

It is designed around Alberto's preferred stack:

- **Hermes + xAI/Grok Imagine** for moodboards/reference stills. No FAL key required.
- **Hermes/LLMs** for shader refinement.
- **WebGL2 analytic + asset-aware shaders** for immediate website/background/logo/object previews.
- **Liquid-glass Studio controls** for every WebGL kernel: 32 live uniform knobs, 8 literal color anchors, shader backgrounds, material/light/motion/finish controls, and subject matte tuning.
- **Browser-local subject cutout** through MediaPipe Interactive Segmenter, plus optional FAL BiRefNet precision fallback.
- **Embedded WebGPU compute simulations** from the fixed natural-phenomena gallery for choosing heavier kernels inside the same MinimalShade picker.
- **Export targets** for standalone HTML wallpapers, React Three Fiber materials, and Metal/Core Image port notes.

## Quick start

```bash
cd /Users/albertonunez/Documents/Developer/MinimalShade
npm install
npm run minimalshade
```

Open the printed local URL, usually <http://127.0.0.1:5177>.

`npm run dev` runs the static app only. `npm run minimalshade` runs the Vite app plus local Hermes API endpoints. `npm run shade` is a short alias.

- `POST /api/grok-imagine` → calls `hermes -z` and asks Hermes to use `image_generate`.
- `POST /api/llm-shader` → calls `hermes -z` and asks for strict JSON shader output.
- `POST /api/fal-cutout` → calls fal.ai BiRefNet when `FAL_KEY` or `FAL_API_KEY` is present; otherwise returns a clear 501 so the browser-local path remains the default.

## Hermes xAI/Grok setup used here

This repo assumes Hermes is logged into xAI OAuth and image/video generation is configured for Grok Imagine:

```bash
hermes auth list xai-oauth
hermes config set image_gen.provider xai
hermes config set image_gen.model grok-imagine-image-quality
hermes config set video_gen.provider xai
hermes config set video_gen.model grok-imagine-video-1.5-preview
```

That uses Hermes' built-in xAI OAuth / SuperGrok / X Premium+ path instead of a FAL API key.

## Commands

```bash
npm run build         # TypeScript + Vite production build
npm run test          # unit tests
npm run test:browser  # headless Chrome WebGL smoke + embedded WebGPU 22-kernel probe + screenshot
npm run test:kernels  # headless Chrome compile/draw validation across all 26 preset + effect kernels
npm run test:all      # build + unit + browser smoke + kernel compile/draw gate
```

The browser smoke test writes:

```text
artifacts/minimalshade-smoke.png
artifacts/masterclass-nacre.png
artifacts/masterclass-voltaic.png
```

## Workflow

1. Upload or drop a subject: PNG/SVG/JPG/WebP object render, logo, or image.
2. Choose an original instrument:
   - **Universal wrappers** for Pulse Border Max and Paper-style Gem Smoke: borders/smoke around any uploaded silhouette, text, logo, object, or image edge.
   - **Image instruments** for Spectral Glass, Paper-style Heatmap, Inferno Contours, and Archival Halation.
   - **Brand materials** for Paper-style Liquid Metal, Chrome Vein Signet, and Signal Forge logo kernels.
   - **Product materials** for Crystal Vapor Relight and Spectral Relight object work.
   - **Fields & transitions** for pure procedural Mercury Sheet, Faceted Vapor, Thin Film Iridescence, and Caustic Lattice backgrounds.
   - **WebGPU nature kernels** for the full fixed 22-kernel compute gallery: Curl Flow, Reaction-Diffusion, Physarum, DLA, Hydraulic Erosion, Voronoi Relaxation, Thin-Film Interference, Boids, Wave Interference, Fractal Branching, Domain Coloring, Volume Advection, Belousov–Zhabotinsky, Ferrofluid Rosensweig, Lichtenberg Tree, Saffman–Taylor Fingers, Faraday Waves, Rayleigh–Bénard Cells, Kármán Vortex Street, Magnetic Domains, Liesegang Rings, and Sandpile Avalanches.
3. Click any **✦ Edit** button to open the liquid-glass Studio inline panel:
   - **Actual colors**: 8 editable anchors — shadow, base, mid, highlight, rim, glow, metal, and edge accent — bound directly to `u_palette0..7`.
   - **32 WebGL knobs**: color, material, light, motion, background, subject, and finish controls are all visible in one scrollable panel beside the live preview.
   - **Subject cutout**: click a seed point on the upload, run on-device MediaPipe Magic Touch, restore the original, or use FAL BiRefNet if cloud precision is configured.
   - **WebGPU compute edit**: intensity, time scale, resolution, quality, palette, kernel switching, 8 custom compute colors, 12 compute material knobs, pause/reseed/cinema, and PNG still proxy directly into the embedded WebGPU gallery.
4. Write a taste brief: “liquid mercury pearl hero background with pink/violet glints”.
5. Click **Compile local shader** for instant deterministic WebGL2.
6. Click **Grok Imagine moodboard** to get a reference still through Hermes/xAI.
7. Click **Ask Hermes LLM** to request a bespoke GLSL kernel.
8. Export:
   - **Copy GLSL** for direct website use.
   - **Save PNG still** for a quick visual handoff.
   - **HTML wallpaper** for a standalone desktop background loop.
   - **R3F material** for Three.js / React Three Fiber objects.
   - **Metal notes** for macOS wallpaper / SwiftUI / Core Image porting.

## Design constraints

- Pure shader fields require no textures; image/logo/object instruments bind an optional uploaded texture.
- WebGL2 fragment shaders use a consistent uniform ABI:
  - `u_resolution vec2`
  - `u_mouse vec2`
  - `u_time float`
  - `u_seed float`
  - `u_palette0..7 vec3`, eight literal Studio color anchors
  - `u_asset sampler2D`
  - `u_hasAsset float`
  - `u_assetHasTransparency float`
  - `u_assetResolution vec2`
  - `u_background sampler2D`, `u_hasBackground float`, `u_backgroundMode float`, `u_backgroundColor vec3`
  - `u_control0..31 float`, the stable 32-lane Studio control ABI shared by the UI and shader/post-composite pass
- Presets and local generated shaders are deterministic.
- The app gracefully falls back to local generation if Hermes endpoints fail.
- Renderer adaptively lowers internal resolution on slow frames, then recovers toward 1.0× when headroom returns.
- Uploaded transparent PNG/SVG/logo/object assets use alpha as silhouette; opaque JPG/photo-style uploads use luminance so asset-aware effects do not accidentally wrap the whole rectangle.
- Paper-inspired effects are implemented as original MinimalShade GLSL: Liquid Metal uses edge-distorted stripe bands, Heatmap uses animated inner/outer glow waves, and Gem Smoke composites colored smoke inside/outside the live upload mask.
- WebGPU compute kernels live under `public/nature-kernels/` and are embedded with an iframe lane. The imported gallery keeps its own resource model but now exposes a MinimalShade debug API for 8 custom colors and 12 material/finish knobs, plus the original controls. It has been fixed for Chrome WGSL runtime failures (`interface`/`external` reserved names, `let` reassignments, swizzle assignment, and switch teardown validation errors).

## Subject cutout strategy

Browser on-device AI is feasible for this product class and is the default path here. The app uses MediaPipe Tasks Vision / Interactive Segmenter in the browser: the first run downloads the WASM runtime and Magic Touch model, then segmentation runs locally on the user device with GPU delegate when available and CPU fallback otherwise. That is ideal for privacy, cost, and instant brand/logo workflows.

Tradeoff: browser-local segmentation is not always state-of-the-art for hair, fur, glass, semi-transparent product renders, or chaotic backgrounds. For those cases, `/api/fal-cutout` is wired to fal.ai BiRefNet v2 as the precision cloud fallback. Keep it optional: most users should stay local; high-value jobs can opt into FAL by setting `FAL_KEY`/`FAL_API_KEY` before `npm run minimalshade`.

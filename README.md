# MinimalShade

A local AI-assisted studio for beautiful, bespoke, efficient shaders and visual kernels.

It is designed around Alberto's preferred stack:

- **Hermes + xAI/Grok Imagine** for moodboards/reference stills. No FAL key required.
- **Hermes/LLMs** for shader refinement.
- **WebGL2 analytic shaders** for immediate website/background/object previews.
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
npm run test:browser  # headless Chrome WebGL smoke test + screenshot
npm run test:all      # build + unit + browser smoke
```

The browser smoke test writes:

```text
artifacts/minimalshade-smoke.png
```

## Workflow

1. Write a taste brief: “liquid mercury pearl hero background with pink/violet glints”.
2. Click **Compile local shader** for instant deterministic WebGL2.
3. Click **Grok Imagine moodboard** to get a reference still through Hermes/xAI.
4. Click **Ask Hermes LLM** to request a bespoke GLSL kernel.
5. Export:
   - **Copy GLSL** for direct website use.
   - **HTML wallpaper** for a standalone desktop background loop.
   - **R3F material** for Three.js / React Three Fiber objects.
   - **Metal notes** for macOS wallpaper / SwiftUI / Core Image porting.

## Design constraints

- No textures required.
- WebGL2 fragment shaders use a consistent uniform ABI:
  - `u_resolution vec2`
  - `u_mouse vec2`
  - `u_time float`
  - `u_seed float`
  - `u_palette0..3 vec3`
- Presets and local generated shaders are deterministic.
- The app gracefully falls back to local generation if Hermes endpoints fail.

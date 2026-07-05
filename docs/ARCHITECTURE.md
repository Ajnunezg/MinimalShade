# Architecture

MinimalShade has three layers.

## 1. Taste / direction

A text brief is converted into two things:

- a deterministic local shader candidate (`compileBrief`), and
- a Grok Imagine prompt suitable for Hermes `image_generate`.

The moodboard is not the shader. It is a taste target: material, color, composition, and motion implication. Hand-authored masterclass presets can also carry `referenceImage`, `referencePrompt`, and `researchNotes`, which the UI renders beside the active kernel so the taste target stays attached to the implementation.

## 2. Shader runtimes

The primary WebGL runtime is deliberately small:

- single fullscreen triangle,
- WebGL2 only,
- optional upload texture support for universal/image/logo/object instruments,
- one fragment-shader ABI across all kernels,
- a 32-lane Studio control ABI (`u_control0..31`) plus 8 editable color anchors (`u_palette0..7`) for live customization without recompilation,
- a dual-pass path that can render a second shader preset into `u_background` before the foreground/post-composite pass,
- `prefers-reduced-motion` support: the renderer scales `u_time` to 0.3× and CSS suppresses nonessential UI transitions for reduced-motion users.

The ABI makes generated shaders portable across website backgrounds, logo motion, object materials, and Metal/Core Image ports:

- `u_resolution`, `u_mouse`, `u_time`, `u_seed`
- `u_palette0..7`
- optional `u_asset`, `u_hasAsset`, `u_assetHasTransparency`, `u_assetResolution`
- optional `u_background`, `u_hasBackground`, `u_backgroundMode`, `u_backgroundColor`
- `u_control0..31`

The Studio editor treats those controls as a stable ABI, not as per-component state. `studioControls.ts` maps the lanes into grouped human controls:

- Actual colors: 8 swatches for shadow, base, mid, highlight, rim, glow, metal, and edge accent.
- Color lab: saturation, hue phase, palette warp, band sharpness, literal color override, and accent split.
- Material/light/motion: gloss, metallic mirror, refraction bend, anisotropy, fluidity, turbulence, edge/rim light, bloom, and pointer reactivity.
- Background/subject/finish: shader backgrounds, parallax, matte threshold/feather/expansion, grain, vignette, shadow crush, and highlight rolloff.

The editor is a liquid-glass inline panel — all controls are visible in one scrollable stack beside the live preview. There are no hidden slides, carousels, tabs, or modal overlays for the main editing surface. Range sliders keep live descriptions, formatted value chips, and light-pipe tracks with glowing jewel thumbs. Editor open/close uses spring-cubic-bezier entrance animations. Cutout buttons show inline spinner loading states during async MediaPipe or FAL operations.

The renderer wraps foreground kernels in a post-composite function so every preset immediately gains literal color overrides, brightness/contrast/saturation/hue finishing, material gloss/metal/refraction controls, grain, vignette, rim light, and background blending. Individual GLSL kernels can also read the same lanes directly when they need deep material-specific behavior. `u_control12` and `u_control13` remain matte threshold/feather; `u_control30` expands/contracts matte edges inside `assetMask` and `assetSubjectMask` so uploaded JPGs, PNG logos, MediaPipe cutouts, and FAL cutouts share one edge pipeline.

Pure fields ignore the asset uniforms. Asset-aware kernels use helpers in `shaderLibrary.ts` for cover/contain UV mapping and alpha/luminance masking. Transparent uploads use alpha for exact silhouettes; opaque uploads fall back to luminance so masks do not collapse into full-canvas rectangles.

`Pulse Border Max` is the universal wrapper pattern: it approximates a local signed-distance field from the live asset mask, then layers thickness, softness, bloom, color spots, pulse, and smoke around arbitrary silhouettes. It was built from the product intent of Paper's Pulsing Border shader, but maps the contour to uploaded letters/logos/objects instead of a fixed rounded rectangle.

The canonical Paper-style names are now reserved for Paper-inspired behavior implemented in original MinimalShade GLSL:

- `Liquid Metal` uses stripe bands distorted by live mask contours, with red/blue channel dispersion.
- `Heatmap` uses animated directional heat waves plus inner glow, outer glow, and contour energy.
- `Gem Smoke` uses the universal wrapper path to composite colored smoke fields inside and outside the uploaded silhouette.

Older MinimalShade originals were kept under honest names (`Chrome Vein Signet`, `Inferno Contours`, `Crystal Vapor Relight`, `Faceted Vapor Field`). The attached phenomena lookbook contributed reference-backed pure fields (`Thin Film Iridescence`, `Caustic Lattice`) with their reference PNGs served from `public/references/`.

The renderer binds a 1×1 fallback texture and demo object/logo/image textures so shaders never depend on network assets. Uploaded files are decoded locally and uploaded to WebGL as `CLAMP_TO_EDGE` / `LINEAR` textures.

Subject extraction has three tiers:

1. transparent uploads use alpha directly,
2. opaque uploads use luminance/saliency matte controls for cheap local masks,
3. explicit cutout actions create a transparent PNG via browser-local MediaPipe Interactive Segmenter, with optional FAL BiRefNet v2 cloud precision through `/api/fal-cutout`.

MediaPipe is the product-default because it is private, free at run time, and feasible in-browser via WASM + GPU delegate. FAL remains optional for hard cases such as hair, fur, glass, and complex backgrounds.

The interface also embeds the fixed 22-kernel WebGPU natural-phenomena gallery from `public/nature-kernels/`. Those kernels remain true compute simulations rather than fake WebGL ports: storage textures, buffers, atomics, ping-pong fields, 3D storage textures, and a present pass stay inside the imported gallery iframe. MinimalShade exposes them as normal picker cards and loads the iframe with the selected kernel hash.

WebGPU cards also get the same `✦ Edit` affordance. The liquid-glass editor proxies directly into the iframe controls for intensity, time scale, resolution, quality, palette, kernel switching, pause/reseed/cinema, and PNG export, and it now writes 8 custom compute color anchors plus 12 compute material/finish knobs into the gallery uniform buffer every frame. It does not fake WebGL compositing for compute kernels; instead it keeps the imported gallery’s native WebGPU resource model intact.

The imported WebGPU switcher is hardened so a failed kernel does not poison later selections: it clears stale fatal state, queues rapid switch requests, waits for submitted GPU work before destroying old resources, and makes the debug probe assert that the requested target kernel actually loaded. The gallery source was fixed for Chrome WGSL runtime failures including reserved identifiers (`interface`, `external`), reassigning `let` values, and assigning to vector swizzles.

## 3. AI bridge

`scripts/dev-server.mjs` exposes three local-only endpoints:

- `/api/grok-imagine` asks Hermes to call `image_generate` using the configured xAI/Grok Imagine backend.
- `/api/llm-shader` asks Hermes to return strict JSON for a WebGL2 shader preset.
- `/api/fal-cutout` sends a data URL to fal.ai BiRefNet when `FAL_KEY`/`FAL_API_KEY` is configured and returns a browser-ready PNG data URL.

This intentionally shells out to Hermes instead of storing provider keys in the web app. The user's existing Hermes auth, subscriptions, and provider config stay authoritative.

## Why this shape

- Local shader iteration is instant and free.
- Grok Imagine is used where it is strongest: taste references and material direction.
- LLMs are used where they are strongest: code synthesis/refinement.
- WebGL compile + browser smoke tests catch broken shader output; the integrated smoke also enters the embedded WebGPU lane and probes all 22 imported compute kernels in real Chrome.
- Adaptive internal resolution protects responsiveness on expensive scenes and recovers to 1.0× when frame headroom returns.
- The all-kernel browser gate compiles/draws every preset and effect card in real Chrome WebGL2, verifies selected kernels respond to mouse input, checks reference-card rendering, and proves reduced-motion mode reports `motionScale: 0.3`.

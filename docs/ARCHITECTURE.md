# Architecture

MinimalShade has three layers.

## 1. Taste / direction

A text brief is converted into two things:

- a deterministic local shader candidate (`compileBrief`), and
- a Grok Imagine prompt suitable for Hermes `image_generate`.

The moodboard is not the shader. It is a taste target: material, color, composition, and motion implication.

## 2. Shader runtime

The runtime is deliberately small:

- single fullscreen triangle,
- WebGL2 only,
- no texture dependencies,
- one fragment-shader ABI across all kernels.

The ABI makes generated shaders portable across website backgrounds, object materials, and Metal/Core Image ports.

## 3. AI bridge

`scripts/dev-server.mjs` exposes two local-only endpoints:

- `/api/grok-imagine` asks Hermes to call `image_generate` using the configured xAI/Grok Imagine backend.
- `/api/llm-shader` asks Hermes to return strict JSON for a WebGL2 shader preset.

This intentionally shells out to Hermes instead of storing provider keys in the web app. The user's existing Hermes auth, subscriptions, and provider config stay authoritative.

## Why this shape

- Local shader iteration is instant and free.
- Grok Imagine is used where it is strongest: taste references and material direction.
- LLMs are used where they are strongest: code synthesis/refinement.
- WebGL compile + browser smoke tests catch broken shader output.

# Prompting Grok Imagine and LLMs for shaders

## Grok Imagine moodboard prompt shape

```text
Create a reference still for a procedural shader and GPU kernel, not a flat illustration.
[brief]
Elegant bespoke visual system, refined material language, slow ambient motion implied, clean negative space, premium website hero background, no text, no logos.
Use subtle texture, cinematic lighting, disciplined color palette, high-end design object sensibility.
```

## LLM shader prompt shape

Ask for strict JSON with:

- `fragmentShader` as full `#version 300 es` GLSL,
- no textures,
- no external assets,
- the standard MinimalShade uniform ABI,
- efficient loops only,
- elegant restrained output.

## Repair loop

If compile fails:

1. capture WebGL error log,
2. send the shader + log to Hermes,
3. ask for a minimal diff or replacement shader,
4. compile again,
5. only export once the browser smoke test passes.

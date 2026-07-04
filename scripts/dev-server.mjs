import { createServer } from 'vite';
import { extractImage, extractJson, runHermes } from './hermes-bridge.mjs';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString(); });
    req.on('error', reject);
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch (error) { reject(error); }
    });
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

const server = await createServer({
  configFile: 'vite.config.ts',
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT || 5177),
    strictPort: true,
    middlewareMode: false
  },
  plugins: [{
    name: 'MinimalShade-hermes-api',
    configureServer(vite) {
      vite.middlewares.use('/api/grok-imagine', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST only' });
        try {
          const { prompt, aspect = 'landscape' } = await readBody(req);
          if (!prompt || typeof prompt !== 'string') return sendJson(res, 400, { ok: false, error: 'prompt is required' });
          const hermesPrompt = `Use the image_generate tool exactly once with aspect_ratio=${aspect}. Generate this shader moodboard/reference image. After the tool result, reply with only the final image URL or local image path, no prose. Prompt: ${prompt}`;
          const raw = await runHermes(hermesPrompt, { timeoutMs: 240000 });
          const image = extractImage(raw);
          if (!image) return sendJson(res, 502, { ok: false, raw, error: 'Hermes did not return a parsable image URL/path.' });
          return sendJson(res, 200, { ok: true, image, raw });
        } catch (error) {
          return sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      });

      vite.middlewares.use('/api/llm-shader', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST only' });
        try {
          const { prompt } = await readBody(req);
          if (!prompt || typeof prompt !== 'string') return sendJson(res, 400, { ok: false, error: 'prompt is required' });
          const hermesPrompt = `Return ONLY strict JSON, no markdown. Create a beautiful, efficient WebGL2 fragment shader for this brief: ${prompt}\n\nSchema: {"id":"llm-kernel","name":"short title","tagline":"one line","description":"one sentence","fragmentShader":"full #version 300 es GLSL fragment shader using uniforms u_resolution vec2, u_mouse vec2, u_time float, u_seed float, u_palette0/u_palette1/u_palette2/u_palette3 vec3 and out vec4 fragColor","palette":[[r,g,b],[r,g,b],[r,g,b],[r,g,b]],"seed":number,"uniforms":[{"name":"u_time","type":"float","description":"..."}],"tags":["website","wallpaper"]}. Requirements: no texture samplers, no external assets, compile in WebGL2, avoid dynamic loops, elegant not noisy.`;
          const raw = await runHermes(hermesPrompt, { timeoutMs: 240000 });
          const preset = extractJson(raw);
          return sendJson(res, 200, { ok: true, preset, raw });
        } catch (error) {
          return sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      });
    }
  }]
});

await server.listen();
server.printUrls();
console.log('MinimalShade API ready: /api/grok-imagine and /api/llm-shader');

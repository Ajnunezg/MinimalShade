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

function firstString(...values) {
  for (const value of values) if (typeof value === 'string' && value.length > 0) return value;
  return null;
}

function extractFalImageUrl(payload) {
  return firstString(
    payload?.image?.url,
    payload?.image?.image?.url,
    payload?.image_url,
    payload?.url,
    payload?.data?.image?.url,
    payload?.data?.image?.image?.url
  );
}

function extractFalMaskUrl(payload) {
  return firstString(payload?.mask_image?.url, payload?.image?.mask_image?.url, payload?.mask?.url, payload?.data?.mask_image?.url);
}

async function imageUrlToDataUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`FAL image fetch failed: ${response.status} ${response.statusText}`);
  const contentType = response.headers.get('content-type') || 'image/png';
  const buffer = Buffer.from(await response.arrayBuffer());
  return `data:${contentType};base64,${buffer.toString('base64')}`;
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

      vite.middlewares.use('/api/fal-cutout', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST only' });
        try {
          const { imageDataUrl, model = process.env.FAL_CUTOUT_MODEL || 'fal-ai/birefnet/v2' } = await readBody(req);
          if (!imageDataUrl || typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
            return sendJson(res, 400, { ok: false, error: 'imageDataUrl data:image/* is required' });
          }
          const key = process.env.FAL_KEY || process.env.FAL_API_KEY;
          if (!key) return sendJson(res, 501, { ok: false, error: 'Set FAL_KEY or FAL_API_KEY to enable cloud precision cutouts.' });
          const endpoint = String(model).replace(/^\/+/, '');
          const falResponse = await fetch(`https://fal.run/${endpoint}`, {
            method: 'POST',
            headers: {
              authorization: `Key ${key}`,
              'content-type': 'application/json'
            },
            body: JSON.stringify({ image_url: imageDataUrl })
          });
          const raw = await falResponse.json().catch(() => ({}));
          if (!falResponse.ok) return sendJson(res, falResponse.status, { ok: false, error: raw?.detail || raw?.error || falResponse.statusText, raw });
          const imageUrl = extractFalImageUrl(raw);
          const maskUrl = extractFalMaskUrl(raw);
          if (!imageUrl) return sendJson(res, 502, { ok: false, error: 'FAL returned no output image URL.', raw });
          const imageData = await imageUrlToDataUrl(imageUrl);
          return sendJson(res, 200, { ok: true, model: endpoint, imageUrl, maskUrl, imageDataUrl: imageData, raw });
        } catch (error) {
          return sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      });
    }
  }]
});

await server.listen();
server.printUrls();
console.log('MinimalShade API ready: /api/grok-imagine, /api/llm-shader, /api/fal-cutout');

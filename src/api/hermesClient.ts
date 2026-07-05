import type { FalCutoutResult, HermesImageResult, HermesShaderResult } from '../types';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `${response.status} ${response.statusText}`);
  return data as T;
}

export async function requestGrokImagine(prompt: string, aspect: 'landscape' | 'square' | 'portrait' = 'landscape'): Promise<HermesImageResult> {
  return postJson<HermesImageResult>('/api/grok-imagine', { prompt, aspect });
}

export async function requestHermesShader(prompt: string): Promise<HermesShaderResult> {
  return postJson<HermesShaderResult>('/api/llm-shader', { prompt });
}

export async function requestFalCutout(imageDataUrl: string, model = 'fal-ai/birefnet/v2'): Promise<FalCutoutResult> {
  return postJson<FalCutoutResult>('/api/fal-cutout', { imageDataUrl, model });
}

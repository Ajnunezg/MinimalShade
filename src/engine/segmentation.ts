import { FilesetResolver, InteractiveSegmenter } from '@mediapipe/tasks-vision';
import type { CutoutProvider } from '../types';

export type SubjectPoint = { x: number; y: number };

export interface CutoutOptions {
  point?: SubjectPoint;
  threshold?: number;
  feather?: number;
  maxDimension?: number;
}

export interface CutoutResult {
  provider: CutoutProvider;
  blob: Blob;
  file: File;
  dataUrl: string;
  width: number;
  height: number;
  message: string;
}

const VISION_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';
const MAGIC_TOUCH_MODEL = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';

let segmenterPromise: Promise<InteractiveSegmenter> | null = null;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function outputName(file: File, suffix: string): string {
  return file.name.replace(/\.[^.]+$/, '') + suffix + '.png';
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read generated cutout.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

async function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to encode cutout PNG.');
  return blob;
}

async function decodeBitmap(file: File, maxDimension = 2200): Promise<{ bitmap: ImageBitmap; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'premultiply' });
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  return { bitmap, width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) };
}

async function getInteractiveSegmenter(): Promise<InteractiveSegmenter> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(VISION_WASM);
      try {
        return await InteractiveSegmenter.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MAGIC_TOUCH_MODEL, delegate: 'GPU' },
          outputConfidenceMasks: true,
          outputCategoryMask: true
        });
      } catch {
        return InteractiveSegmenter.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MAGIC_TOUCH_MODEL, delegate: 'CPU' },
          outputConfidenceMasks: true,
          outputCategoryMask: true
        });
      }
    })();
  }
  return segmenterPromise;
}

function readMask(result: Awaited<ReturnType<InteractiveSegmenter['segment']>>): { values: Float32Array | Uint8Array; width: number; height: number; category: boolean } {
  const confidence = result.confidenceMasks?.[0];
  if (confidence) return { values: confidence.getAsFloat32Array(), width: confidence.width, height: confidence.height, category: false };
  const category = result.categoryMask;
  if (category) return { values: category.getAsUint8Array(), width: category.width, height: category.height, category: true };
  throw new Error('MediaPipe did not return a subject mask.');
}

function renderCutoutFromMask(file: File, bitmap: ImageBitmap, targetWidth: number, targetHeight: number, mask: { values: Float32Array | Uint8Array; width: number; height: number; category: boolean }, options: CutoutOptions): Promise<CutoutResult> {
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is unavailable for cutout compositing.');
  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  const image = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const data = image.data;
  const threshold = options.threshold ?? 0.45;
  const feather = options.feather ?? 0.16;
  const seedX = Math.min(mask.width - 1, Math.max(0, Math.floor(clamp01(options.point?.x ?? 0.5) * mask.width)));
  const seedY = Math.min(mask.height - 1, Math.max(0, Math.floor(clamp01(options.point?.y ?? 0.5) * mask.height)));
  const selectedCategory = mask.category ? mask.values[seedY * mask.width + seedX] : 0;
  for (let y = 0; y < targetHeight; y++) {
    const my = Math.min(mask.height - 1, Math.max(0, Math.floor((y / targetHeight) * mask.height)));
    for (let x = 0; x < targetWidth; x++) {
      const mx = Math.min(mask.width - 1, Math.max(0, Math.floor((x / targetWidth) * mask.width)));
      const m = mask.values[my * mask.width + mx];
      const confidence = mask.category ? (m === selectedCategory ? 1 : 0) : Number(m);
      const matte = smoothstep(threshold - feather, threshold + feather, confidence);
      const i = (y * targetWidth + x) * 4;
      data[i + 3] = Math.round(data[i + 3] * matte);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvasToPng(canvas).then(async (blob) => {
    const cutoutFile = new File([blob], outputName(file, '.mediapipe-cutout'), { type: 'image/png' });
    return {
      provider: 'mediapipe-local' as const,
      blob,
      file: cutoutFile,
      dataUrl: await blobToDataUrl(blob),
      width: targetWidth,
      height: targetHeight,
      message: 'On-device MediaPipe Magic Touch segmented the selected subject locally in the browser. No image upload was required.'
    };
  });
}

export async function cutOutWithOnDeviceAI(file: File, options: CutoutOptions = {}): Promise<CutoutResult> {
  const decoded = await decodeBitmap(file, options.maxDimension);
  const point = options.point ?? { x: 0.5, y: 0.5 };
  try {
    const segmenter = await getInteractiveSegmenter();
    const result = segmenter.segment(decoded.bitmap, { keypoint: { x: clamp01(point.x), y: clamp01(point.y) } });
    const mask = readMask(result);
    const rendered = await renderCutoutFromMask(file, decoded.bitmap, decoded.width, decoded.height, mask, options);
    result.close?.();
    decoded.bitmap.close();
    return rendered;
  } catch (error) {
    decoded.bitmap.close();
    console.warn('MediaPipe local segmentation unavailable, falling back to saliency cutout.', error);
    return cutOutWithLocalSaliency(file, options);
  }
}

export async function cutOutWithLocalSaliency(file: File, options: CutoutOptions = {}): Promise<CutoutResult> {
  const decoded = await decodeBitmap(file, options.maxDimension);
  const { bitmap, width, height } = decoded;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is unavailable for fallback cutout.');
  ctx.drawImage(bitmap, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const border = Math.max(4, Math.round(Math.min(width, height) * 0.045));
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x > border && x < width - border && y > border && y < height - border) continue;
      const i = (y * width + x) * 4;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  r /= Math.max(1, n); g /= Math.max(1, n); b /= Math.max(1, n);
  const threshold = options.threshold ?? 0.22;
  const feather = options.feather ?? 0.22;
  for (let y = 0; y < height; y++) {
    const ny = (y / Math.max(1, height - 1)) - 0.5;
    for (let x = 0; x < width; x++) {
      const nx = (x / Math.max(1, width - 1)) - 0.5;
      const i = (y * width + x) * 4;
      const dr = (data[i] - r) / 255;
      const dg = (data[i + 1] - g) / 255;
      const db = (data[i + 2] - b) / 255;
      const colorDistance = Math.sqrt(dr * dr + dg * dg + db * db);
      const chroma = (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2])) / 255;
      const centerPrior = Math.max(0, 1 - Math.sqrt(nx * nx * 1.25 + ny * ny * 1.65) * 1.5);
      const matte = smoothstep(threshold, threshold + feather, colorDistance + chroma * 0.32 + centerPrior * 0.16);
      data[i + 3] = Math.round(data[i + 3] * matte);
    }
  }
  ctx.putImageData(image, 0, 0);
  bitmap.close();
  const blob = await canvasToPng(canvas);
  const cutoutFile = new File([blob], outputName(file, '.local-saliency-cutout'), { type: 'image/png' });
  return {
    provider: 'saliency-local',
    blob,
    file: cutoutFile,
    dataUrl: await blobToDataUrl(blob),
    width,
    height,
    message: 'Browser-local saliency matte produced a transparent PNG fallback. Use FAL precision when hair, fur, glass, or busy backgrounds need a stronger model.'
  };
}

export async function fileToDataUrl(file: File): Promise<string> {
  return blobToDataUrl(file);
}

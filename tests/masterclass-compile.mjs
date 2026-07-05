// Headless WebGL2 compile + link + draw validation for every studio kernel.
// Runs each shader through the real Chrome WebGL2 compiler to prove the GLSL
// is valid, links, responds to pointer input where intended, and produces non-empty output.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT || 5177);
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const PRESET_IDS = [
  'liquid-mercury-pearl',
  'aurora-silk-kernel',
  'obsidian-bloom-object',
  'moss-gold-topology',
  'ember-filigree',
  'abyssal-caustics',
  'porcelain-chrome-ripple',
  'nacre-iridescence',
  'sumi-calligraphy',
  'gilded-mandala',
  'voltaic-plasma'
];

const EFFECT_IDS = [
  'asset-pulse-border',
  'asset-gem-smoke',
  'image-spectral-glass',
  'image-heatmap',
  'image-inferno-contours',
  'image-archival-halation',
  'logo-liquid-metal',
  'logo-chrome-vein-signet',
  'logo-signal-forge',
  'object-crystal-vapor-relight',
  'object-spectral-relight',
  'field-mercury-sheet',
  'field-faceted-vapor',
  'field-thin-film-iridescence',
  'field-caustic-lattice'
];

const ALL_IDS = [...EFFECT_IDS, ...PRESET_IDS];
const REFERENCE_IDS = new Set(['abyssal-caustics', 'nacre-iridescence', 'sumi-calligraphy', 'gilded-mandala', 'voltaic-plasma']);
const MOUSE_REACTIVE_IDS = new Set([
  // Center-pixel sensitivity gate: these kernels intentionally move or refract
  // through the screen center when the pointer changes, making the assertion
  // deterministic instead of dependent on symmetric center geometry.
  'asset-pulse-border',
  'asset-gem-smoke',
  'abyssal-caustics',
  'nacre-iridescence',
  'image-spectral-glass',
  'logo-liquid-metal'
]);

function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const response = await fetch(url);
        if (response.ok) return resolve();
      } catch {}
      if (Date.now() - started > timeoutMs) return reject(new Error(`Server not ready: ${url}`));
      setTimeout(tick, 400);
    };
    tick();
  });
}

const child = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(port)], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, BROWSER: 'none' }
});

let log = '';
child.stdout.on('data', (chunk) => { log += chunk.toString(); });
child.stderr.on('data', (chunk) => { log += chunk.toString(); });

try {
  await waitForServer(`http://127.0.0.1:${port}/`);
  const browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => globalThis.__minimalShadeReady === true, null, { timeout: 10000 });

  const readCenterPixel = async () => page.evaluate(() => {
    const c = document.getElementById('shader-canvas');
    const gl = c.getContext('webgl2');
    const buf = new Uint8Array(4);
    gl.readPixels(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return Array.from(buf);
  });

  const diffPixel = (a, b) => a.slice(0, 3).reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0);

  // Load each kernel by clicking its card, wait for compile + draw,
  // then read back the rendered buffer to confirm it produced real pixels.
  const results = [];
  for (const id of ALL_IDS) {
    const selector = `[data-id="${id}"]`;
    await page.click(selector);
    await page.waitForFunction(() => {
      const s = globalThis.__minimalShadeStatus;
      return s?.compiled === true && s?.fps > 0;
    }, null, { timeout: 12000 });
    await page.waitForTimeout(180);
    const status = await page.evaluate(() => globalThis.__minimalShadeStatus);
    const pixel = await readCenterPixel();
    const referenceVisible = await page.evaluate(() => {
      const card = document.querySelector('#reference-card');
      return !!card && !card.classList.contains('hidden') && !!card.querySelector('img');
    });
    let mouseDelta = null;
    if (MOUSE_REACTIVE_IDS.has(id)) {
      const rect = await page.evaluate(() => {
        const c = document.getElementById('shader-canvas');
        const r = c.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      });
      await page.mouse.move(rect.left + rect.width * 0.22, rect.top + rect.height * 0.24);
      await page.waitForTimeout(160);
      const a = await readCenterPixel();
      await page.mouse.move(rect.left + rect.width * 0.82, rect.top + rect.height * 0.76);
      await page.waitForTimeout(220);
      const b = await readCenterPixel();
      mouseDelta = diffPixel(a, b);
    }
    results.push({ id, compiled: status.compiled, fps: Math.round(status.fps), centerPixel: pixel, mouseDelta, referenceVisible });
  }

  await mkdir(path.join(root, 'artifacts'), { recursive: true });
  // Screenshot one representative masterclass kernel.
  await page.click('[data-id="nacre-iridescence"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(root, 'artifacts', 'masterclass-nacre.png'), fullPage: true });
  await page.click('[data-id="voltaic-plasma"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(root, 'artifacts', 'masterclass-voltaic.png'), fullPage: true });

  const reducedPage = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 });
  await reducedPage.emulateMedia({ reducedMotion: 'reduce' });
  await reducedPage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await reducedPage.waitForFunction(() => globalThis.__minimalShadeReady === true, null, { timeout: 10000 });
  await reducedPage.waitForFunction(() => globalThis.__minimalShadeStatus?.compiled === true && globalThis.__minimalShadeStatus?.motionScale === 0.3, null, { timeout: 12000 });
  const reducedStatus = await reducedPage.evaluate(() => globalThis.__minimalShadeStatus);
  await reducedPage.close();

  await browser.close();

  const failed = results.filter((r) => !r.compiled || r.fps <= 0);
  const empty = results.filter((r) => r.centerPixel.every((v) => v === 0));
  const mouseFlat = results.filter((r) => MOUSE_REACTIVE_IDS.has(r.id) && (r.mouseDelta ?? 0) < 1);
  const missingReferences = results.filter((r) => REFERENCE_IDS.has(r.id) && !r.referenceVisible);
  if (errors.length) throw new Error(`Browser console errors:\n${errors.join('\n')}`);
  if (failed.length) throw new Error(`Kernels failed to compile/render:\n${JSON.stringify(failed, null, 2)}`);
  if (empty.length) throw new Error(`Kernels rendered empty center pixel:\n${JSON.stringify(empty, null, 2)}`);
  if (mouseFlat.length) throw new Error(`Mouse-reactive kernels did not visibly respond:\n${JSON.stringify(mouseFlat, null, 2)}`);
  if (missingReferences.length) throw new Error(`Reference moodboards did not render:\n${JSON.stringify(missingReferences, null, 2)}`);

  console.log(JSON.stringify({ ok: true, kernels: results.length, results, reducedMotion: reducedStatus.motionScale, screenshots: ['artifacts/masterclass-nacre.png', 'artifacts/masterclass-voltaic.png'] }, null, 2));
} finally {
  child.kill('SIGTERM');
  setTimeout(() => child.kill('SIGKILL'), 1000).unref();
}

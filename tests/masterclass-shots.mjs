// Capture full-page screenshots of each masterclass kernel for visual QA.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT || 5177);
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const SHOTS = [
  'asset-pulse-border',
  'asset-gem-smoke',
  'image-spectral-glass',
  'image-heatmap',
  'image-inferno-contours',
  'logo-liquid-metal',
  'logo-chrome-vein-signet',
  'object-crystal-vapor-relight',
  'field-mercury-sheet',
  'field-faceted-vapor',
  'field-thin-film-iridescence',
  'field-caustic-lattice',
  'abyssal-caustics',
  'nacre-iridescence',
  'sumi-calligraphy',
  'gilded-mandala',
  'voltaic-plasma'
];

function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try { const r = await fetch(url); if (r.ok) return resolve(); } catch {}
      if (Date.now() - started > timeoutMs) return reject(new Error(`Server not ready: ${url}`));
      setTimeout(tick, 400);
    };
    tick();
  });
}

const child = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(port)], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' }
});

try {
  await waitForServer(`http://127.0.0.1:${port}/`);
  const browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => globalThis.__minimalShadeReady === true, null, { timeout: 10000 });
  await mkdir(path.join(root, 'artifacts', 'masterclass'), { recursive: true });
  for (const id of SHOTS) {
    await page.click(`[data-id="${id}"]`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(root, 'artifacts', 'masterclass', `${id}.png`) });
    console.log(`captured ${id}`);
  }
  await browser.close();
  console.log(JSON.stringify({ ok: true, shots: SHOTS.length }));
} finally {
  child.kill('SIGTERM');
  setTimeout(() => child.kill('SIGKILL'), 1000).unref();
}

import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import path from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT || 5177);
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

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

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

function makeOrientationPng(width = 64, height = 64) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4);
    row[0] = 0; // no filter
    const top = y < height / 2;
    for (let x = 0; x < width; x++) {
      const i = 1 + x * 4;
      row[i] = top ? 255 : 0;
      row[i + 1] = 0;
      row[i + 2] = top ? 0 : 255;
      row[i + 3] = 255;
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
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
  await mkdir(path.join(root, 'artifacts'), { recursive: true });
  const assetPath = path.join(root, 'artifacts', 'smoke-logo.svg');
  const orientationPath = path.join(root, 'artifacts', 'orientation-red-top-blue-bottom.png');
  await writeFile(assetPath, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="transparent"/><path d="M88 378 160 118l96 164 96-164 72 260h-78l-28-112-62 101-62-101-28 112z" fill="white"/><circle cx="256" cy="256" r="214" fill="none" stroke="#f45b69" stroke-width="22"/></svg>`);
  await writeFile(orientationPath, makeOrientationPng());

  await waitForServer(`http://127.0.0.1:${port}/`);
  const browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => globalThis.__minimalShadeReady === true, null, { timeout: 15000 });
  await page.waitForFunction(() => globalThis.__minimalShadeStatus?.compiled === true && globalThis.__minimalShadeStatus?.fps > 0, null, { timeout: 30000 }).catch(async (error) => {
    const debug = await page.evaluate(() => ({
      ready: globalThis.__minimalShadeReady,
      status: globalThis.__minimalShadeStatus ?? null,
      title: document.querySelector('#shader-title')?.textContent ?? null,
      canvas: [...document.querySelectorAll('canvas')].map((canvas) => ({ width: canvas.width, height: canvas.height, classes: canvas.className })),
      statusText: document.querySelector('#status')?.textContent ?? null
    }));
    throw new Error(`MinimalShade renderer did not become ready: ${error.message}\n${JSON.stringify(debug, null, 2)}`);
  });

  await page.setInputFiles('#asset-input', assetPath);
  await page.locator('[data-id="logo-liquid-metal"]').click();
  await page.waitForFunction(() => globalThis.__minimalShadeStatus?.asset === true && globalThis.__minimalShadeStatus?.assetHasTransparency === true && globalThis.__minimalShadeStatus?.assetResolution?.[0] > 1, null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const liquidMetalStats = await page.evaluate(() => {
    const c = document.getElementById('shader-canvas');
    const gl = c.getContext('webgl2');
    const buf = new Uint8Array(c.width * c.height * 4);
    gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let bright = 0;
    let colorful = 0;
    for (let y = 0; y < c.height; y += 10) {
      for (let x = 0; x < c.width; x += 10) {
        const i = (y * c.width + x) * 4;
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
        if (hi > 90) bright++;
        if (hi > 70 && hi - lo > 24) colorful++;
      }
    }
    return { bright, colorful };
  });
  if (liquidMetalStats.bright < 250 || liquidMetalStats.colorful < 40) {
    throw new Error(`Liquid Metal is not visibly affecting the uploaded logo: ${JSON.stringify(liquidMetalStats)}`);
  }

  await page.locator('[data-id="asset-pulse-border"]').click();
  await page.waitForFunction(() => document.querySelector('#shader-title')?.textContent?.includes('Pulse Border'), null, { timeout: 5000 });
  await page.waitForTimeout(800);
  const pulseStats = await page.evaluate(() => {
    const c = document.getElementById('shader-canvas');
    const gl = c.getContext('webgl2');
    const buf = new Uint8Array(c.width * c.height * 4);
    gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let neon = 0;
    let bloom = 0;
    for (let y = 0; y < c.height; y += 8) {
      for (let x = 0; x < c.width; x += 8) {
        const i = (y * c.width + x) * 4;
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
        if (hi > 110 && hi - lo > 55) neon++;
        if (hi > 35) bloom++;
      }
    }
    return { neon, bloom };
  });
  if (pulseStats.neon < 120 || pulseStats.bloom < 800) {
    throw new Error(`Pulse Border is not visibly wrapping/glowing around the uploaded logo: ${JSON.stringify(pulseStats)}`);
  }

  await page.locator('[data-id="asset-gem-smoke"]').click();
  await page.waitForFunction(() => document.querySelector('#shader-title')?.textContent === 'Gem Smoke', null, { timeout: 5000 });
  await page.waitForTimeout(800);
  const gemSmokeStats = await page.evaluate(() => {
    const c = document.getElementById('shader-canvas');
    const gl = c.getContext('webgl2');
    const buf = new Uint8Array(c.width * c.height * 4);
    gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let saturated = 0;
    let glow = 0;
    for (let y = 0; y < c.height; y += 8) {
      for (let x = 0; x < c.width; x += 8) {
        const i = (y * c.width + x) * 4;
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
        if (hi > 115 && hi - lo > 65) saturated++;
        if (hi > 45) glow++;
      }
    }
    return { saturated, glow };
  });
  if (gemSmokeStats.saturated < 220 || gemSmokeStats.glow < 1200) {
    throw new Error(`Gem Smoke is not visibly compositing colored smoke around the uploaded logo: ${JSON.stringify(gemSmokeStats)}`);
  }

  await page.locator('[data-demo="image"]').click();
  await page.locator('[data-id="image-spectral-glass"]').click();
  await page.waitForFunction(() => document.querySelector('#shader-title')?.textContent?.includes('Spectral Glass Lab'), null, { timeout: 5000 });

  await page.setInputFiles('#asset-input', orientationPath);
  await page.locator('[data-id="image-heatmap"]').click();
  await page.waitForFunction(() => document.querySelector('#shader-title')?.textContent === 'Heatmap' && globalThis.__minimalShadeStatus?.assetResolution?.[0] === 64, null, { timeout: 10000 });
  await page.waitForTimeout(700);
  const heatmapStats = await page.evaluate(() => {
    const c = document.getElementById('shader-canvas');
    const gl = c.getContext('webgl2');
    const buf = new Uint8Array(c.width * c.height * 4);
    gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let hot = 0;
    let coverage = 0;
    for (let y = 0; y < c.height; y += 8) {
      for (let x = 0; x < c.width; x += 8) {
        const i = (y * c.width + x) * 4;
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        const hi = Math.max(r, g, b);
        if (hi > 50) coverage++;
        if (r > 140 && g > 40 && b < 210) hot++;
      }
    }
    return { hot, coverage };
  });
  if (heatmapStats.hot < 80 || heatmapStats.coverage < 900) {
    throw new Error(`Heatmap is not visibly creating animated heat coverage on the uploaded image: ${JSON.stringify(heatmapStats)}`);
  }

  await page.locator('[data-id="image-archival-halation"]').click();
  await page.waitForFunction(() => document.querySelector('#shader-title')?.textContent?.includes('Archival Halation') && globalThis.__minimalShadeStatus?.assetResolution?.[0] === 64, null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const orientation = await page.evaluate(() => {
    const c = document.getElementById('shader-canvas');
    const gl = c.getContext('webgl2');
    const top = new Uint8Array(4);
    const bottom = new Uint8Array(4);
    gl.readPixels(Math.floor(c.width / 2), Math.floor(c.height * 0.82), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, top);
    gl.readPixels(Math.floor(c.width / 2), Math.floor(c.height * 0.18), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bottom);
    return { top: Array.from(top), bottom: Array.from(bottom) };
  });
  if (orientation.top[0] <= orientation.top[2] + 35 || orientation.bottom[2] <= orientation.bottom[0] + 35) {
    throw new Error(`Uploaded image orientation is inverted or ambiguous: ${JSON.stringify(orientation)}`);
  }

  await page.locator('[data-kind="effect"][data-id="image-heatmap"] [data-card-action="edit"]').click();
  await page.waitForSelector('#main-panel.isEditing', { timeout: 5000 });
  const editorProbe = await page.evaluate(async () => {
    const panel = document.querySelector('#studio-panel');
    if (!(panel instanceof HTMLElement)) throw new Error('Studio panel missing');
    const slider = panel.querySelector('input[data-control-index="0"]');
    if (!(slider instanceof HTMLInputElement)) throw new Error('Primary studio slider missing');
    slider.value = '1.35';
    slider.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const palette = panel.querySelector('input[data-palette-index="0"]');
    if (!(palette instanceof HTMLInputElement)) throw new Error('Palette editor missing');
    palette.value = '#f45b69';
    palette.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const shaderBg = panel.querySelector('[data-background-mode="shader"]');
    if (!(shaderBg instanceof HTMLButtonElement)) throw new Error('Shader background mode missing');
    shaderBg.click();
    await new Promise((resolve) => setTimeout(resolve, 900));
    const subjectCanvas = panel.querySelector('#subject-canvas');
    if (!(subjectCanvas instanceof HTMLCanvasElement)) throw new Error('Subject selection canvas missing');
    subjectCanvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: subjectCanvas.getBoundingClientRect().left + subjectCanvas.getBoundingClientRect().width * 0.33, clientY: subjectCanvas.getBoundingClientRect().top + subjectCanvas.getBoundingClientRect().height * 0.42 }));
    await new Promise((resolve) => setTimeout(resolve, 150));
    return {
      groupCount: panel.querySelectorAll('.studioGroup').length,
      controlCount: panel.querySelectorAll('input[data-control-index]').length,
      paletteCount: panel.querySelectorAll('input[data-palette-index]').length,
      hasBackButton: !!panel.querySelector('#studio-back'),
      hasSubjectCanvas: !!subjectCanvas,
      hasBackgroundControls: !!panel.querySelector('.backgroundDock'),
      statusText: document.querySelector('#status')?.textContent ?? '',
      runtimeStatus: globalThis.__minimalShadeStatus
    };
  });
  if (editorProbe.groupCount < 8 || editorProbe.controlCount < 32 || editorProbe.paletteCount !== 8 || !editorProbe.hasBackButton) {
    throw new Error(`Inline studio panel did not expose the expected controls: ${JSON.stringify(editorProbe)}`);
  }
  if (Math.abs((editorProbe.runtimeStatus?.controls?.[0] ?? 0) - 1.35) > 0.01 || editorProbe.runtimeStatus?.controls?.length !== 32 || editorProbe.runtimeStatus?.palette?.length !== 8 || editorProbe.runtimeStatus?.backgroundMode !== 'shader') {
    throw new Error(`Studio controls did not reach the renderer uniform ABI/background pass: ${JSON.stringify(editorProbe)}`);
  }
  if (!editorProbe.statusText.includes('Subject seed point')) {
    throw new Error(`Subject point selection did not update studio state: ${JSON.stringify(editorProbe)}`);
  }
  // Verify back button closes the studio
  await page.locator('#studio-back').click();
  await page.waitForFunction(() => !document.querySelector('#main-panel')?.classList.contains('isEditing'), null, { timeout: 5000 });

  const webgpuCardSelector = '[data-kind="webgpu"][data-id="saffman-taylor"]';
  await page.waitForFunction((selector) => !!document.querySelector(selector), webgpuCardSelector, { timeout: 10000 }).catch(async (error) => {
    const picker = await page.evaluate(() => ({
      cardCount: document.querySelectorAll('.effectCard').length,
      webgpuCount: document.querySelectorAll('[data-kind="webgpu"]').length,
      webgpuIds: [...document.querySelectorAll('[data-kind="webgpu"]')].map((el) => el.getAttribute('data-id')),
      groups: [...document.querySelectorAll('.collection')].map((el) => el.getAttribute('data-group'))
    }));
    throw new Error(`Saffman–Taylor WebGPU card was not rendered in MinimalShade picker: ${error.message}\n${JSON.stringify(picker, null, 2)}`);
  });
  await page.evaluate((selector) => {
    const card = document.querySelector(selector);
    if (!(card instanceof HTMLElement)) throw new Error(`Expected element for ${selector}`);
    card.scrollIntoView({ block: 'center', inline: 'center' });
    card.click();
  }, webgpuCardSelector);
  await page.waitForFunction(() => {
    const frame = document.querySelector('#webgpu-frame');
    return frame instanceof HTMLIFrameElement && !frame.classList.contains('hidden') && frame.src.includes('/nature-kernels/');
  }, null, { timeout: 10000 });
  const webgpuHandle = await page.waitForSelector('#webgpu-frame:not(.hidden)', { timeout: 10000 });
  let webgpuFrame = await webgpuHandle.contentFrame();
  for (let attempt = 0; !webgpuFrame && attempt < 20; attempt++) {
    await page.waitForTimeout(250);
    webgpuFrame = await webgpuHandle.contentFrame();
  }
  if (!webgpuFrame) throw new Error('Embedded WebGPU nature-kernels iframe did not load.');
  await webgpuFrame.waitForFunction(() => globalThis.__NKG?.ready, null, { timeout: 15000 });
  const webgpuProbe = await webgpuFrame.evaluate(async () => {
    const ready = await globalThis.__NKG.ready;
    const snapshot = globalThis.__NKG.snapshot();
    const results = await globalThis.__NKG.probeAll(3);
    return {
      ready,
      count: globalThis.__NKG.metadata.length,
      first: globalThis.__NKG.metadata[0]?.id,
      requested: snapshot.kernel?.id,
      failures: results.filter((result) => !result.ok),
      results
    };
  });
  if (webgpuProbe.ready !== true || webgpuProbe.count !== 22 || webgpuProbe.failures.length) {
    throw new Error(`Embedded WebGPU kernels failed probe: ${JSON.stringify(webgpuProbe, null, 2)}`);
  }

  await page.locator(`${webgpuCardSelector} [data-card-action="edit"]`).click();
  await page.waitForSelector('#main-panel.isEditing', { timeout: 5000 });
  const webgpuEditorHandle = await page.waitForSelector('#webgpu-frame:not(.hidden)', { timeout: 10000 });
  let webgpuEditorFrame = await webgpuEditorHandle.contentFrame();
  for (let attempt = 0; !webgpuEditorFrame && attempt < 20; attempt++) {
    await page.waitForTimeout(250);
    webgpuEditorFrame = await webgpuEditorHandle.contentFrame();
  }
  if (!webgpuEditorFrame) throw new Error('Embedded WebGPU frame disappeared while opening the liquid-glass editor.');
  await webgpuEditorFrame.waitForFunction(() => globalThis.__NKG?.snapshot?.()?.kernel?.id === 'saffman-taylor', null, { timeout: 15000 });
  const webgpuEditorProbe = await page.evaluate(async () => {
    const sheet = document.querySelector('#studio-panel');
    if (!(sheet instanceof HTMLElement)) throw new Error('WebGPU editor sheet missing');
    const slider = sheet.querySelector('input[data-webgpu-range="intensity"]');
    if (!(slider instanceof HTMLInputElement)) throw new Error('WebGPU intensity slider missing');
    slider.value = '1.44';
    slider.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const palette = sheet.querySelector('select[data-webgpu-select="palette"]');
    if (!(palette instanceof HTMLSelectElement)) throw new Error('WebGPU palette selector missing');
    palette.value = 'pearl';
    palette.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rebuilt = document.querySelector('#studio-panel');
    if (!(rebuilt instanceof HTMLElement)) throw new Error('WebGPU editor sheet disappeared after palette reset');
    const knob = rebuilt.querySelector('input[data-webgpu-knob="0"]');
    if (!(knob instanceof HTMLInputElement)) throw new Error('WebGPU actual-color knob missing');
    knob.value = '0.88';
    knob.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const color = rebuilt.querySelector('input[data-webgpu-color="0"]');
    if (!(color instanceof HTMLInputElement)) throw new Error('WebGPU custom color chip missing');
    color.value = '#f45b69';
    color.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 250));
    return {
      groupCount: rebuilt.querySelectorAll('.studioGroup').length,
      rangeCount: rebuilt.querySelectorAll('[data-webgpu-range]').length,
      knobCount: rebuilt.querySelectorAll('[data-webgpu-knob]').length,
      colorCount: rebuilt.querySelectorAll('[data-webgpu-color]').length,
      selectCount: rebuilt.querySelectorAll('[data-webgpu-select]').length,
      statusText: document.querySelector('#status')?.textContent ?? ''
    };
  });
  const webgpuEditorState = await webgpuEditorFrame.evaluate(() => globalThis.__NKG.snapshot().state);
  if (webgpuEditorProbe.groupCount < 6 || webgpuEditorProbe.rangeCount !== 3 || webgpuEditorProbe.knobCount !== 12 || webgpuEditorProbe.colorCount !== 8 || webgpuEditorProbe.selectCount !== 3 || Math.abs(webgpuEditorState.intensity - 1.44) > 0.01 || webgpuEditorState.palette !== 'pearl' || Math.abs((webgpuEditorState.studioKnobs?.[0] ?? 0) - 0.88) > 0.01 || Math.abs((webgpuEditorState.studioColors?.[0]?.[0] ?? 0) - 244 / 255) > 0.01) {
    throw new Error(`WebGPU inline studio did not proxy controls into the compute iframe: ${JSON.stringify({ webgpuEditorProbe, webgpuEditorState }, null, 2)}`);
  }
  await page.locator('#studio-back').click();
  await page.waitForFunction(() => !document.querySelector('#main-panel')?.classList.contains('isEditing'), null, { timeout: 5000 });
  await page.waitForTimeout(1200);

  const status = await page.evaluate(() => globalThis.__minimalShadeStatus);
  if (!status || status.fps <= 0 || status.compiled !== true) throw new Error(`Invalid renderer status: ${JSON.stringify(status)}`);
  if (errors.length) throw new Error(`Browser console errors:\n${errors.join('\n')}`);
  await page.screenshot({ path: path.join(root, 'artifacts', 'minimalshade-smoke.png'), fullPage: true });
  await browser.close();
  console.log(JSON.stringify({ ok: true, status, liquidMetalStats, pulseStats, gemSmokeStats, heatmapStats, orientation, editorProbe: { groupCount: editorProbe.groupCount, controlCount: editorProbe.controlCount, paletteCount: editorProbe.paletteCount, backgroundMode: editorProbe.runtimeStatus?.backgroundMode, control0: editorProbe.runtimeStatus?.controls?.[0] }, webgpuProbe: { ready: webgpuProbe.ready, count: webgpuProbe.count, failures: webgpuProbe.failures.length, first: webgpuProbe.first, requested: webgpuProbe.requested }, webgpuEditorProbe: { ...webgpuEditorProbe, intensity: webgpuEditorState.intensity, palette: webgpuEditorState.palette, studioKnob0: webgpuEditorState.studioKnobs?.[0], studioColor0: webgpuEditorState.studioColors?.[0] }, screenshot: 'artifacts/minimalshade-smoke.png', asset: 'artifacts/smoke-logo.svg', orientationAsset: 'artifacts/orientation-red-top-blue-bottom.png' }, null, 2));
} finally {
  child.kill('SIGTERM');
  setTimeout(() => child.kill('SIGKILL'), 1000).unref();
}

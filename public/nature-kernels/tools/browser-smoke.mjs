import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';
import { tmpdir } from 'node:os';

const optional = process.argv.includes('--optional');

if (!process.env.NKG_RUN_BROWSER_SMOKE && !process.argv.includes('--force')) {
  console.log('Browser smoke skipped. Set NKG_RUN_BROWSER_SMOKE=1 or pass --force to launch Chromium/WebGPU probes.');
  process.exit(0);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const chromium = process.env.CHROMIUM_BIN || '/usr/bin/chromium';
let activeChild = null;
let activeServer = null;
let activeUserDataDir = null;

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)),
  ]);
}

async function cleanup() {
  if (activeChild?.pid) {
    try { process.kill(-activeChild.pid, 'SIGKILL'); }
    catch { try { activeChild.kill('SIGKILL'); } catch {} }
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 1500);
      activeChild.once?.('exit', () => { clearTimeout(t); resolve(); });
    });
  }
  if (activeServer) {
    await new Promise((resolve) => {
      try { activeServer.close(() => resolve()); }
      catch { resolve(); }
    });
  }
  if (activeUserDataDir) await rm(activeUserDataDir, { recursive: true, force: true }).catch(() => {});
}
process.on('exit', () => {
  if (activeChild?.pid) {
    try { process.kill(-activeChild.pid, 'SIGKILL'); } catch { try { activeChild.kill('SIGKILL'); } catch {} }
  }
});

const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.md', 'text/markdown; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
]);

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let path = normalize(join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      if (!path.startsWith(root)) throw new Error('forbidden');
      const s = await stat(path);
      if (s.isDirectory()) path = join(path, 'index.html');
      res.writeHead(200, { 'content-type': mime.get(extname(path)) || 'application/octet-stream', 'cache-control': 'no-store' });
      createReadStream(path).pipe(res);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function cdpRequest(ws, id, method, params = {}) {
  ws.send(JSON.stringify({ id, method, params }));
}

async function run() {
  const server = await serve();
  activeServer = server;
  const { port } = server.address();
  const userDataDir = await mkdtemp(join(tmpdir(), 'nkg-webgpu-chromium-'));
  activeUserDataDir = userDataDir;
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-default-apps',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=800,600',
    '--single-process',
    '--in-process-gpu',
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan,WebGPUDeveloperFeatures',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  let stderr = '';
  const child = spawn(chromium, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  activeChild = child;
  child.stderr.on('data', (d) => { stderr += d.toString(); });

  const endpoint = await withTimeout(new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Chromium did not expose DevTools endpoint. Stderr:\n${stderr}`)), 9000);
    child.stderr.on('data', () => {
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timeout); resolve(m[1]); }
    });
    child.on('exit', (code) => reject(new Error(`Chromium exited early with code ${code}. Stderr:\n${stderr}`)));
  }), 12000, 'Chromium DevTools endpoint');

  const browserUrl = new URL(endpoint);
  const tabs = await fetch(`http://127.0.0.1:${browserUrl.port}/json/list`).then((r) => r.json());
  const page = tabs.find((t) => t.type === 'page') || tabs[0];
  if (!page?.webSocketDebuggerUrl) throw new Error(`No page target found. Targets: ${JSON.stringify(tabs)}`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map();
  let seq = 1;
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
  const call = (method, params = {}) => withTimeout(new Promise((resolve, reject) => {
    const id = seq++;
    pending.set(id, { resolve, reject });
    cdpRequest(ws, id, method, params);
  }), 22000, method);

  try {
    await call('Runtime.enable');
    await call('Page.enable');
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
    const init = await call('Runtime.evaluate', {
      expression: `new Promise(async (resolve) => {
        const deadline = performance.now() + 16000;
        while (performance.now() < deadline) {
          if (window.__NKG) {
            const ok = await window.__NKG.ready;
            resolve({ ready: ok, snapshot: window.__NKG.snapshot() });
            return;
          }
          await new Promise(r => setTimeout(r, 100));
        }
        resolve({ ready: false, timeout: true, hasGPU: !!navigator.gpu });
      })`,
      awaitPromise: true,
      returnByValue: true,
    });
    const initValue = init.result.value;
    if (!initValue?.ready) {
      const msg = `Browser smoke skipped/failed to initialize WebGPU: ${JSON.stringify(initValue)}`;
      if (optional) { console.log(msg); return; }
      throw new Error(msg);
    }

    const probe = await call('Runtime.evaluate', {
      expression: 'window.__NKG.probeAll(2)',
      awaitPromise: true,
      returnByValue: true,
    });
    const results = probe.result.value;
    const failed = results.filter((r) => !r.ok);
    if (failed.length) throw new Error(`Kernel probe failures: ${JSON.stringify(failed, null, 2)}`);
    console.log(`Browser smoke OK · ${results.length} kernels probed`);
  } finally {
    ws.close();
    await cleanup();
  }
}

run().catch(async (error) => {
  if (optional) {
    console.log(`Browser smoke optional: ${error.message}`);
    await cleanup();
    process.exit(0);
  }
  console.error(error);
  await cleanup();
  process.exit(1);
});

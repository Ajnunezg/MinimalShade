import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  'src/main.js',
  'src/core/gpu.js',
  'src/core/utils.js',
  'src/core/wgsl.js',
  'src/kernels/registry.js',
].map((p) => join(root, p));

for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
}

for (const file of files) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/import\s+[^'";]+['"](.+?)['"]/g)) {
    const target = resolve(dirname(file), m[1]);
    if (!existsSync(target)) throw new Error(`Broken import in ${file}: ${m[1]}`);
  }
}

const html = readFileSync(join(root, 'index.html'), 'utf8');
const registry = readFileSync(join(root, 'src/kernels/registry.js'), 'utf8');
const wgslSrc = files.map((f) => readFileSync(f, 'utf8')).join('\n');

const expectedNames = [
  'Curl Flow', 'Reaction-Diffusion', 'Physarum', 'DLA', 'Hydraulic Erosion', 'Voronoi Relaxation',
  'Thin-Film Interference', 'Boids', 'Wave Interference', 'Fractal Branching', 'Domain Coloring', 'Volume Advection',
  'Belousov–Zhabotinsky', 'Ferrofluid Rosensweig', 'Lichtenberg Tree', 'Saffman–Taylor Fingers',
  'Faraday Waves', 'Rayleigh–Bénard Cells', 'Kármán Vortex Street', 'Magnetic Domains',
  'Liesegang Rings', 'Sandpile Avalanches'
];
for (const name of expectedNames) {
  if (!registry.includes(`name: '${name}'`) && !registry.includes(`name: \"${name}\"`)) {
    throw new Error(`Missing kernel metadata: ${name}`);
  }
}



const { KERNEL_METADATA } = await import(pathToFileURL(join(root, 'src/kernels/registry.js')).href);
if (KERNEL_METADATA.length !== expectedNames.length) {
  throw new Error(`Expected ${expectedNames.length} exported kernels, found ${KERNEL_METADATA.length}.`);
}
const exportedNames = new Set(KERNEL_METADATA.map((meta) => meta.name));
for (const name of expectedNames) {
  if (!exportedNames.has(name)) throw new Error(`Kernel metadata not exported: ${name}`);
}

const requiredHtmlIds = [
  'stage', 'panel', 'kernelSelect', 'kernelTagline', 'quality', 'palette',
  'intensity', 'intensityOut', 'speed', 'speedOut', 'resolution', 'resolutionOut',
  'pause', 'reset', 'cinema', 'export', 'adapterName', 'frameInfo', 'workInfo', 'status', 'toast', 'live'
];
for (const id of requiredHtmlIds) {
  if (!html.includes(`id="${id}"`) && !html.includes(`id='${id}'`)) {
    throw new Error(`Missing required UI id: ${id}`);
  }
}
if (!html.includes('aria-live')) throw new Error('Missing aria-live status region.');
if (!html.includes('type="module"') || !html.includes('./src/main.js')) throw new Error('Missing module app entrypoint.');

const wgslBlocks = [...wgslSrc.matchAll(/\/\*\s*wgsl\s*\*\/`([\s\S]*?)`/g)].map((m) => m[1]);
if (wgslBlocks.length < 24) throw new Error(`Expected many WGSL modules, found ${wgslBlocks.length}.`);
let computeEntries = 0;
let renderEntries = 0;
for (const [i, code] of wgslBlocks.entries()) {
  const expanded = code.replace(/\$\{[^}]+\}/g, '0');
  const cleaned = expanded.replace(/\/\/.*$/gm, '');
  const opens = (cleaned.match(/\{/g) || []).length;
  const closes = (cleaned.match(/\}/g) || []).length;
  if (opens !== closes) throw new Error(`WGSL block ${i} has unbalanced braces (${opens}/${closes}).`);
  if (/TODO|stub|placeholder|lazy/i.test(cleaned)) throw new Error(`WGSL block ${i} contains unfinished placeholder text.`);
  computeEntries += (cleaned.match(/@compute/g) || []).length;
  renderEntries += (cleaned.match(/@vertex|@fragment/g) || []).length;
}
if (computeEntries < 44) throw new Error(`Expected at least 24 compute entry points, found ${computeEntries}.`);
if (renderEntries < 2) throw new Error('Missing final render presentation shader.');

const requiredMarkers = [
  'navigator.gpu.requestAdapter',
  'createComputePipelineAsync',
  'getCompilationInfo',
  'texture_storage_2d',
  'var<storage',
  'atomicAdd',
  'atomicLoad',
  'cellCounts',
  'probeAll',
  'device.lost',
  'uncapturederror',
  'prefers-reduced-motion',
  'toBlob',
  'PingPongFieldKernel',
  'Belousov–Zhabotinsky',
  'Ferrofluid Rosensweig',
  'Lichtenberg Tree',
  'Saffman–Taylor Fingers',
  'Faraday Waves',
  'Rayleigh–Bénard Cells',
  'Kármán Vortex Street',
  'Magnetic Domains',
  'Liesegang Rings',
  'Sandpile Avalanches',
];
for (const marker of requiredMarkers) {
  if (!wgslSrc.includes(marker) && !html.includes(marker)) throw new Error(`Missing architecture marker: ${marker}`);
}

const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (packageJson.type !== 'module') throw new Error('package.json must use type=module.');

console.log(`Static validation OK · ${expectedNames.length} kernels · ${computeEntries} compute entry points · ${wgslBlocks.length} WGSL modules · ${files.length} JS modules`);

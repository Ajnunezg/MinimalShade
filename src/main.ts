import './styles.css';
import type { CompiledShaderBrief, ShaderPreset } from './types';
import { downloadText, makeMetalNotes, makeReactThreeFiberSnippet, makeStandaloneHtml } from './engine/exporters';
import { compileBrief, sanitizeShaderSource } from './engine/promptCompiler';
import { PRESETS } from './engine/shaderLibrary';
import { ShaderRenderer } from './engine/webgl';
import { requestGrokImagine, requestHermesShader } from './api/hermesClient';

const appRoot = document.querySelector<HTMLDivElement>('#app');
if (!appRoot) throw new Error('Missing #app root');
const app = appRoot;

let activePreset: ShaderPreset = PRESETS[0];
let activeBrief: CompiledShaderBrief = compileBrief('beautiful bespoke elegant efficient shader for a quiet luxury website hero');
let renderer: ShaderRenderer | null = null;

function el<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

function renderShell(): void {
  app.innerHTML = `
    <section class="stage">
      <canvas id="shader-canvas" aria-label="Live shader preview"></canvas>
      <div class="stageOverlay">
        <div>
          <p class="eyebrow">Hermes / Grok MinimalShade</p>
          <h1 id="shader-title">${activePreset.name}</h1>
          <p id="shader-tagline">${activePreset.tagline}</p>
        </div>
        <div class="perf" aria-label="Performance readout">
          <span id="fps">-- fps</span>
          <span id="compile">compile --</span>
          <span id="scale">1.00×</span>
        </div>
      </div>
    </section>
    <aside class="panel">
      <div class="brand">
        <div class="sigil"></div>
        <div><strong>MinimalShade</strong><span>bespoke visual kernels</span></div>
      </div>

      <label class="field">
        <span>Creative brief</span>
        <textarea id="brief" rows="5" spellcheck="true">luxury pearl mercury shader, elegant website hero, subtle pink and violet highlights, efficient analytic motion</textarea>
      </label>

      <div class="actions grid2">
        <button id="compile-local" class="primary">Compile local shader</button>
        <button id="ask-hermes">Ask Hermes LLM</button>
        <button id="ask-grok">Grok Imagine moodboard</button>
        <button id="copy-imagine">Copy Imagine prompt</button>
      </div>

      <div id="moodboard" class="moodboard hidden"></div>
      <div id="status" class="status">Ready. WebGL2 shader compiled locally; Hermes xAI/Grok endpoints are optional.</div>

      <section>
        <div class="sectionHead"><h2>Presets</h2><span>${PRESETS.length} kernels</span></div>
        <div id="presets" class="presets"></div>
      </section>

      <section>
        <div class="sectionHead"><h2>Export</h2><span>web · desktop · object</span></div>
        <div class="actions grid2">
          <button id="copy-shader">Copy GLSL</button>
          <button id="download-html">HTML wallpaper</button>
          <button id="download-r3f">R3F material</button>
          <button id="download-metal">Metal notes</button>
        </div>
      </section>

      <section class="codeBox">
        <div class="sectionHead"><h2>Fragment shader</h2><span id="shader-lines">0 lines</span></div>
        <pre id="shader-code"></pre>
      </section>
    </aside>
  `;
}

function setStatus(message: string, tone: 'ok' | 'warn' | 'bad' = 'ok'): void {
  const status = el<HTMLDivElement>('#status');
  status.textContent = message;
  status.dataset.tone = tone;
}

function renderPresetCards(): void {
  const wrap = el<HTMLDivElement>('#presets');
  wrap.innerHTML = PRESETS.map((preset) => `
    <button class="presetCard" data-preset="${preset.id}" aria-label="Load ${preset.name}">
      <strong>${preset.name}</strong>
      <span>${preset.tagline}</span>
      <em>${preset.tags.slice(0, 3).join(' · ')}</em>
    </button>
  `).join('');
  wrap.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      const preset = PRESETS.find((item) => item.id === button.dataset.preset);
      if (preset) setActivePreset(preset, `Loaded ${preset.name}.`);
    });
  });
}

function setActivePreset(preset: ShaderPreset, message?: string): void {
  activePreset = preset;
  el<HTMLHeadingElement>('#shader-title').textContent = preset.name;
  el<HTMLParagraphElement>('#shader-tagline').textContent = preset.tagline;
  const code = el<HTMLPreElement>('#shader-code');
  code.textContent = preset.fragmentShader;
  el<HTMLSpanElement>('#shader-lines').textContent = `${preset.fragmentShader.split('\n').length} lines`;
  const status = renderer?.setPreset(preset);
  if (message) setStatus(message, status?.ok === false ? 'bad' : 'ok');
}

function bootRenderer(): void {
  const canvas = el<HTMLCanvasElement>('#shader-canvas');
  renderer = new ShaderRenderer(canvas, activePreset);
  renderer.onStatus = (status) => {
    el<HTMLSpanElement>('#compile').textContent = status.ok ? `${status.compileMs.toFixed(1)}ms compile` : 'compile failed';
    if (!status.ok) setStatus(status.message, 'bad');
  };
  renderer.onPerf = (perf) => {
    el<HTMLSpanElement>('#fps').textContent = `${Math.round(perf.fps)} fps`;
    el<HTMLSpanElement>('#scale').textContent = `${perf.resolutionScale.toFixed(2)}×`;
  };
  renderer.startLoop();
}

function bindActions(): void {
  el<HTMLButtonElement>('#compile-local').addEventListener('click', () => {
    activeBrief = compileBrief(el<HTMLTextAreaElement>('#brief').value);
    setActivePreset(activeBrief.preset, activeBrief.rationale.join(' '));
  });

  el<HTMLButtonElement>('#copy-imagine').addEventListener('click', async () => {
    activeBrief = compileBrief(el<HTMLTextAreaElement>('#brief').value);
    await navigator.clipboard.writeText(activeBrief.imaginePrompt);
    setStatus('Copied Grok Imagine prompt. Paste it into Grok Imagine or use the moodboard button.', 'ok');
  });

  el<HTMLButtonElement>('#ask-grok').addEventListener('click', async () => {
    activeBrief = compileBrief(el<HTMLTextAreaElement>('#brief').value);
    setStatus('Calling Hermes image_generate through xAI/Grok Imagine… this may take 10–30s.', 'warn');
    try {
      const result = await requestGrokImagine(activeBrief.imaginePrompt, 'landscape');
      if (!result.ok || !result.image) throw new Error(result.error || 'No image returned.');
      const mood = el<HTMLDivElement>('#moodboard');
      mood.classList.remove('hidden');
      mood.innerHTML = `<img src="${result.image}" alt="Grok Imagine shader moodboard"/><a href="${result.image}" target="_blank" rel="noreferrer">open reference</a>`;
      setStatus('Grok Imagine reference returned. Use it as taste direction, then refine the shader.', 'ok');
    } catch (error) {
      setStatus(`Grok Imagine endpoint unavailable: ${error instanceof Error ? error.message : String(error)}. The prompt is still copied/exportable.`, 'bad');
    }
  });

  el<HTMLButtonElement>('#ask-hermes').addEventListener('click', async () => {
    const prompt = el<HTMLTextAreaElement>('#brief').value;
    setStatus('Asking Hermes LLM for a bespoke GLSL kernel…', 'warn');
    try {
      const result = await requestHermesShader(prompt);
      if (!result.ok || !result.preset) throw new Error(result.error || 'No shader returned.');
      const preset = { ...result.preset, fragmentShader: sanitizeShaderSource(result.preset.fragmentShader) };
      setActivePreset(preset, 'Hermes LLM shader compiled and loaded.');
    } catch (error) {
      activeBrief = compileBrief(prompt);
      setActivePreset(activeBrief.preset, `Hermes LLM endpoint unavailable, compiled local shader instead: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  el<HTMLButtonElement>('#copy-shader').addEventListener('click', async () => {
    await navigator.clipboard.writeText(activePreset.fragmentShader);
    setStatus('Copied GLSL fragment shader.', 'ok');
  });

  el<HTMLButtonElement>('#download-html').addEventListener('click', () => {
    downloadText(`${activePreset.id}.wallpaper.html`, makeStandaloneHtml(activePreset), 'text/html;charset=utf-8');
  });

  el<HTMLButtonElement>('#download-r3f').addEventListener('click', () => {
    downloadText(`${activePreset.id}.r3f.tsx`, makeReactThreeFiberSnippet(activePreset), 'text/typescript;charset=utf-8');
  });

  el<HTMLButtonElement>('#download-metal').addEventListener('click', () => {
    downloadText(`${activePreset.id}.metal-port.md`, makeMetalNotes(activePreset), 'text/markdown;charset=utf-8');
  });
}

renderShell();
renderPresetCards();
bootRenderer();
bindActions();
setActivePreset(activePreset, 'Loaded first MinimalShade kernel.');

(window as unknown as { __minimalShadeReady?: boolean }).__minimalShadeReady = true;

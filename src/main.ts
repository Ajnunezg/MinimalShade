import './styles.css';
import type { AssetKind, BackgroundMode, CompiledShaderBrief, EffectSpec, ShaderPreset, Vec3 } from './types';
import { requestFalCutout, requestGrokImagine, requestHermesShader } from './api/hermesClient';
import { EFFECT_GROUPS, EFFECTS } from './engine/effectLibrary';
import { downloadText, makeMetalNotes, makeReactThreeFiberSnippet, makeStandaloneHtml } from './engine/exporters';
import { compileBrief, sanitizeShaderSource } from './engine/promptCompiler';
import { PRESETS } from './engine/shaderLibrary';
import { cutOutWithOnDeviceAI, fileToDataUrl, type SubjectPoint } from './engine/segmentation';
import { STUDIO_COLOR_LABELS, clonePalette, controlsForPreset, createStudioState, formatControlValue, hexToVec3, resetControlsForPreset, vec3ToHex } from './engine/studioControls';
import { ShaderRenderer } from './engine/webgl';
import { WEBGPU_KERNEL_BASE_URL, WEBGPU_KERNELS, type WebGpuKernelSpec } from './engine/webgpuKernelCatalog';
import { initMotion, refreshMotion } from './motion';

const appRoot = document.querySelector<HTMLDivElement>('#app');
if (!appRoot) throw new Error('Missing #app root');
const app = appRoot;

type Tone = 'ok' | 'warn' | 'bad';
type ShaderCatalogItem =
  | { id: string; kind: 'preset'; preset: ShaderPreset }
  | { id: string; kind: 'effect'; preset: ShaderPreset; effect: EffectSpec };
type CatalogItem = ShaderCatalogItem | { id: string; kind: 'webgpu'; webgpu: WebGpuKernelSpec };
type StageMode = 'webgl' | 'webgpu';

const DEFAULT_EFFECT = EFFECTS.find((effect) => effect.id === 'asset-pulse-border') ?? EFFECTS[0];

let activePreset: ShaderPreset = DEFAULT_EFFECT.preset;
let activeEffect: EffectSpec | null = DEFAULT_EFFECT;
let activeMode: StageMode = 'webgl';
let activeWebGpuKernel: WebGpuKernelSpec | null = null;
let activeBrief: CompiledShaderBrief = compileBrief('beautiful bespoke elegant efficient shader for a quiet luxury website hero');
let assetState: { kind: AssetKind; label: string; custom: boolean; cutout?: string } = { kind: 'object', label: 'Demo pearl object', custom: false };
let studioState = createStudioState(activePreset);
let assetPreviewUrl: string | null = null;
let lastOriginalAssetFile: File | null = null;
let lastAssetFile: File | null = null;
let subjectPoint: SubjectPoint = { x: 0.5, y: 0.5 };
let renderer: ShaderRenderer | null = null;
let appliedBackgroundPresetId: string | null = null;

function el<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

function escapeHtml(input: string): string {
  return input.replace(/[&<>'"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]!));
}

function renderShell(): void {
  app.innerHTML = `
    <section class="stage">
      <canvas id="shader-canvas" aria-label="Live shader preview"></canvas>
      <iframe id="webgpu-frame" class="webgpuFrame hidden" title="Live WebGPU natural phenomena kernel preview" loading="eager" allow="fullscreen"></iframe>
      <div class="stageScrim"></div>
      <div class="stageGrain" aria-hidden="true"></div>
      <div class="stageOverlay">
        <div class="titleBlock">
          <p class="eyebrow" data-boot>MinimalShade / original shader instruments</p>
          <h1 id="shader-title" data-boot>${activePreset.name}</h1>
          <p id="shader-tagline" data-boot>${activePreset.tagline}</p>
          <div class="stageChips" aria-label="Active shader metadata" data-boot>
            <span id="active-category">logo choreography</span>
            <span id="active-asset">demo object</span>
            <span id="active-options">studio controls armed</span>
            <span id="active-runtime">WebGL2</span>
          </div>
        </div>
        <div class="perf" aria-label="Performance readout" data-boot>
          <span id="fps">-- fps</span>
          <span id="compile">compile --</span>
          <span id="scale">1.00×</span>
        </div>
      </div>
      <button class="editHint" id="hint-edit" type="button" aria-label="Open the liquid glass editor" data-cursor-label="Edit kernel" data-magnetic>
        <span data-magnetic-inner>✦</span>
        <em>edit</em>
      </button>
    </section>

    <aside class="panel" id="main-panel">
      <div class="panelGallery">
      <div class="brand" data-boot>
        <div class="sigil" aria-hidden="true"></div>
        <div><strong>MinimalShade</strong><span>asset-aware visual kernels</span></div>
      </div>

      <section class="intentCard" data-reveal>
        <span class="kicker">effects studio</span>
        <h2 class="intentTitle">Every kernel, <em>fully instrumented.</em></h2>
        <p>Liquid-glass editor with Basic &amp; Ultra lanes, live palette overrides, solid or shader backgrounds, and browser-local subject cutout. FAL BiRefNet is the precision cloud fallback.</p>
      </section>

      <section class="assetDock" aria-label="Upload object, logo, or image" data-reveal>
        <div class="sectionHead"><h2><span class="num">01</span> Give it a subject</h2><span id="asset-label">${assetState.label}</span></div>
        <button id="asset-drop" class="assetDrop" type="button" aria-label="Upload image, logo, or object render" data-cursor-label="Drop image" data-magnetic>
          <input id="asset-input" type="file" accept="image/*" hidden />
          <span id="asset-preview" class="assetPreview" aria-hidden="true">MS</span>
          <span class="assetCopy" data-magnetic-inner><strong>Drop a logo, product render, or brand asset</strong><em>Cut it out locally, wrap it in any effect, place it over solids or other shaders.</em></span>
        </button>
        <div class="miniActions" aria-label="Demo asset selectors">
          <button data-demo="object" type="button">Object</button>
          <button data-demo="logo" type="button">Logo</button>
          <button data-demo="image" type="button">Image</button>
          <button data-demo="none" type="button">Field only</button>
        </div>
      </section>

      <section data-reveal>
        <div class="sectionHead"><h2><span class="num">02</span> Choose the instrument</h2><span>${EFFECTS.length + PRESETS.length + WEBGPU_KERNELS.length} kernels</span></div>
        <div id="collections" class="collections"></div>
      </section>

      <section class="promptLab" data-reveal>
        <div class="sectionHead"><h2><span class="num">03</span> Ask the machine</h2><span>taste → code</span></div>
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
      </section>

      <div id="moodboard" class="moodboard hidden"></div>
      <div id="reference-card" class="referenceCard hidden" aria-live="polite"></div>
      <div id="status" class="status" data-tone="ok">Ready. Open any kernel’s Edit button for the liquid-glass studio controls.</div>

      <section data-reveal>
        <div class="sectionHead"><h2><span class="num">04</span> Export</h2><span>web · desktop · object</span></div>
        <div class="actions grid2">
          <button id="copy-shader">Copy GLSL</button>
          <button id="download-png">Save PNG still</button>
          <button id="download-html">HTML wallpaper</button>
          <button id="download-r3f">R3F material</button>
          <button id="download-metal">Metal notes</button>
        </div>
      </section>

      <section class="codeBox" data-reveal>
        <div class="sectionHead"><h2><span class="num">05</span> Fragment shader</h2><span id="shader-lines">0 lines</span></div>
        <pre id="shader-code"></pre>
      </section>
      <footer class="panelFoot" aria-hidden="true">MinimalShade — crafted shaders, kernels &amp; brand mattes</footer>
    </div>

    <div id="studio-panel" class="studioPanel"></div>
    </aside>
  `;

  // Wire the floating edit hint to open the editor for the active kernel.
  document.querySelector<HTMLButtonElement>('#hint-edit')?.addEventListener('click', () => {
    if (activeMode === 'webgpu') openWebGpuEditor();
    else openEditor();
  });
}

function setStatus(message: string, tone: Tone = 'ok'): void {
  const status = el<HTMLDivElement>('#status');
  status.textContent = message;
  status.dataset.tone = tone;
}

function categoryLabel(effect: EffectSpec | null): string {
  if (!effect) return 'shader field';
  return EFFECT_GROUPS.find((group) => group.id === effect.category)?.title.toLowerCase() ?? effect.category;
}

function itemName(item: CatalogItem): string {
  return item.kind === 'webgpu' ? item.webgpu.name : item.preset.name;
}

function itemTagline(item: CatalogItem): string {
  return item.kind === 'webgpu' ? item.webgpu.tagline : item.preset.tagline;
}

function itemDescription(item: CatalogItem): string {
  return item.kind === 'webgpu' ? item.webgpu.inspiredBy : item.preset.description;
}

function setStageMode(mode: StageMode): void {
  activeMode = mode;
  el<HTMLCanvasElement>('#shader-canvas').classList.toggle('hidden', mode === 'webgpu');
  el<HTMLIFrameElement>('#webgpu-frame').classList.toggle('hidden', mode === 'webgl');
  // In WebGPU mode the iframe carries its own title chrome, so hide the
  // shell's editorial overlay + edit hint to avoid a duplicate title.
  const overlay = document.querySelector<HTMLElement>('.stageOverlay');
  const hint = document.querySelector<HTMLElement>('.editHint');
  const grain = document.querySelector<HTMLElement>('.stageGrain');
  const isWebGpu = mode === 'webgpu';
  overlay?.classList.toggle('isHidden', isWebGpu);
  hint?.classList.toggle('isHidden', isWebGpu);
  grain?.classList.toggle('isHidden', isWebGpu);
  if (renderer) {
    if (mode === 'webgpu') renderer.stopLoop();
    else renderer.startLoop();
  }
}

function webglItems(): ShaderCatalogItem[] {
  return [
    ...EFFECTS.map((effect) => ({ id: effect.id, kind: 'effect' as const, effect, preset: effect.preset })),
    ...PRESETS.map((preset) => ({ id: preset.id, kind: 'preset' as const, preset }))
  ];
}

function allCatalogItems(): CatalogItem[] {
  return [
    ...webglItems(),
    ...WEBGPU_KERNELS.map((webgpu) => ({ id: webgpu.id, kind: 'webgpu' as const, webgpu }))
  ];
}

function backgroundItems(): ShaderCatalogItem[] {
  return webglItems();
}

function renderCollections(): void {
  const groups = [
    ...EFFECT_GROUPS.map((group) => ({
      ...group,
      items: EFFECTS.filter((effect) => effect.category === group.id).map((effect) => ({ id: effect.id, kind: 'effect' as const, effect, preset: effect.preset }))
    })),
    {
      id: 'webgpu',
      title: 'WebGPU nature kernels',
      kicker: 'compute simulations',
      description: 'The full fixed 22-kernel WebGPU gallery from both HTML drops, embedded here so you can pick from the MinimalShade interface.',
      items: WEBGPU_KERNELS.map((webgpu) => ({ id: webgpu.id, kind: 'webgpu' as const, webgpu }))
    },
    {
      id: 'field',
      title: 'Shader fields',
      kicker: 'ambient systems',
      description: 'Texture-free originals for wallpapers, hero sections, and atmospheric UI.',
      items: PRESETS.map((preset) => ({ id: preset.id, kind: 'preset' as const, preset }))
    }
  ];

  el<HTMLDivElement>('#collections').innerHTML = groups.map((group) => `
    <article class="collection" data-group="${group.id}" data-reveal>
      <header><span class="kicker">${group.kicker}</span><h3>${group.title}</h3><p>${group.description}</p></header>
      <div class="effectGrid">
        ${group.items.map((item, index) => `
          <article class="effectCard" data-kind="${item.kind}" data-id="${item.id}" role="button" tabindex="0" aria-label="Load ${escapeHtml(itemName(item))}" title="${escapeHtml(itemDescription(item))}" data-reveal data-reveal-delay="${(index % 4) * 60}">
            <span class="orb"></span>
            <strong>${escapeHtml(itemName(item))}</strong>
            <em>${escapeHtml(itemTagline(item))}</em>
            <div class="cardActions">
              <button data-card-action="load" type="button">Load</button>
              <button data-card-action="edit" type="button">✦ Edit</button>
            </div>
          </article>
        `).join('')}
      </div>
    </article>
  `).join('');

  document.querySelectorAll<HTMLElement>('.effectCard').forEach((card) => {
    const activate = (edit = false) => {
      const item = allCatalogItems().find((candidate) => candidate.id === card.dataset.id && candidate.kind === card.dataset.kind);
      if (!item) return;
      if (item.kind === 'effect') applyEffect(item.effect);
      else if (item.kind === 'webgpu') applyWebGpuKernel(item.webgpu);
      else if (item.kind === 'preset') {
        activeEffect = null;
        setActivePreset(item.preset, `Loaded ${item.preset.name}.`);
      }
      if (edit) item.kind === 'webgpu' ? openWebGpuEditor() : openEditor();
    };
    card.addEventListener('click', (event) => {
      const action = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-card-action]')?.dataset.cardAction;
      activate(action === 'edit');
    });
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate(event.shiftKey);
      }
    });
  });
  syncActiveCard();
  refreshMotion(document.querySelector('.collections') ?? document);
}

function syncActiveCard(): void {
  const activeId = activeMode === 'webgpu' ? activeWebGpuKernel?.id : activePreset.id;
  document.querySelectorAll<HTMLElement>('.effectCard').forEach((card) => {
    card.classList.toggle('isActive', card.dataset.id === activeId);
  });
  el<HTMLSpanElement>('#active-category').textContent = activeMode === 'webgpu' ? 'webgpu nature kernel' : categoryLabel(activeEffect);
  el<HTMLSpanElement>('#active-asset').textContent = activeMode === 'webgpu' ? 'native compute' : assetState.label;
  el<HTMLSpanElement>('#asset-label').textContent = assetState.label;
  el<HTMLSpanElement>('#active-options').textContent = activeMode === 'webgpu' ? `${activeWebGpuKernel?.inspiredBy ?? 'natural system'} · iframe` : `${studioState.backgroundMode} bg · ${assetState.cutout ?? 'source matte'}`;
  el<HTMLSpanElement>('#active-runtime').textContent = activeMode === 'webgpu' ? 'WebGPU' : 'WebGL2';
}


function renderReferenceCard(preset: ShaderPreset): void {
  const card = el<HTMLDivElement>('#reference-card');
  if (!preset.referenceImage) {
    card.classList.add('hidden');
    card.innerHTML = '';
    return;
  }
  const notes = preset.researchNotes?.length ? `<ul>${preset.researchNotes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>` : '';
  card.classList.remove('hidden');
  card.innerHTML = `
    <img src="${escapeHtml(preset.referenceImage)}" alt="Reference still for ${escapeHtml(preset.name)}" loading="lazy" />
    <div>
      <span>reference image</span>
      <strong>${escapeHtml(preset.name)}</strong>
      <p>${escapeHtml(preset.referencePrompt ?? preset.description)}</p>
      ${notes}
      <a href="${escapeHtml(preset.referenceImage)}" target="_blank" rel="noreferrer">open moodboard</a>
    </div>
  `;
}

function syncStudioToRenderer(compileBackground = false): void {
  renderer?.setControls(studioState.controls);
  renderer?.setPalette(studioState.palette);
  renderer?.setBackgroundColor(studioState.backgroundColor);
  renderer?.setBackgroundMode(studioState.backgroundMode);
  if (compileBackground || (studioState.backgroundMode === 'shader' && appliedBackgroundPresetId !== studioState.backgroundPresetId)) {
    const bg = backgroundItems().find((item) => item.id === studioState.backgroundPresetId)?.preset ?? null;
    renderer?.setBackgroundPreset(bg);
    appliedBackgroundPresetId = bg?.id ?? null;
  }
  syncActiveCard();
}

function setActivePreset(preset: ShaderPreset, message?: string, resetStudio = true): void {
  setStageMode('webgl');
  activeWebGpuKernel = null;
  activePreset = preset;
  if (resetStudio) {
    studioState.palette = clonePalette(preset.palette);
    studioState.controls = resetControlsForPreset(preset, activeEffect);
  }
  el<HTMLHeadingElement>('#shader-title').textContent = preset.name;
  el<HTMLParagraphElement>('#shader-tagline').textContent = preset.tagline;
  const code = el<HTMLPreElement>('#shader-code');
  code.textContent = preset.fragmentShader;
  el<HTMLSpanElement>('#shader-lines').textContent = `${preset.fragmentShader.split('\n').length} lines`;
  const status = renderer?.setPreset(preset);
  syncStudioToRenderer(false);
  renderReferenceCard(preset);
  syncActiveCard();
  if (document.querySelector<HTMLDivElement>('#main-panel')?.classList.contains('isEditing')) renderEditor();
  if (status?.ok === false) setStatus(status.message, 'bad');
  else if (message) setStatus(message, 'ok');
}

function applyWebGpuKernel(webgpu: WebGpuKernelSpec): void {
  activeEffect = null;
  activeWebGpuKernel = webgpu;
  setStageMode('webgpu');
  el<HTMLHeadingElement>('#shader-title').textContent = webgpu.name;
  el<HTMLParagraphElement>('#shader-tagline').textContent = webgpu.tagline;
  el<HTMLPreElement>('#shader-code').textContent = `WebGPU compute kernel: ${webgpu.name}\n\nInspired by: ${webgpu.inspiredBy}\n\nSource: public/nature-kernels/src/kernels/registry.js\nRuntime: ${WEBGPU_KERNEL_BASE_URL}#${webgpu.id}`;
  el<HTMLSpanElement>('#shader-lines').textContent = 'WGSL compute';
  el<HTMLSpanElement>('#compile').textContent = 'WebGPU iframe';
  el<HTMLSpanElement>('#fps').textContent = '-- fps';
  el<HTMLSpanElement>('#scale').textContent = 'native';
  const reference = el<HTMLDivElement>('#reference-card');
  reference.classList.add('hidden');
  reference.innerHTML = '';
  const editor = document.querySelector<HTMLDivElement>('#main-panel');
  if (editor) editor.classList.remove('isEditing');
  const frame = el<HTMLIFrameElement>('#webgpu-frame');
  frame.src = `${WEBGPU_KERNEL_BASE_URL}?embed=${Date.now()}#${encodeURIComponent(webgpu.id)}`;
  syncActiveCard();
  setStatus(`${webgpu.name} loaded from the fixed 22-kernel WebGPU gallery. Use the embedded controls for quality, palette, speed, reseed, PNG, and arrow-key switching.`, 'ok');
}

function bootRenderer(): void {
  const canvas = el<HTMLCanvasElement>('#shader-canvas');
  renderer = new ShaderRenderer(canvas, activePreset);
  renderer.onStatus = (status) => {
    (window as unknown as { __minimalShadeCompileStatus?: unknown }).__minimalShadeCompileStatus = status;
    if (activeMode !== 'webgl') return;
    el<HTMLSpanElement>('#compile').textContent = status.ok ? `${status.compileMs.toFixed(1)}ms compile` : 'compile failed';
    if (!status.ok) setStatus(status.message, 'bad');
  };
  renderer.onPerf = (perf) => {
    if (activeMode !== 'webgl') return;
    el<HTMLSpanElement>('#fps').textContent = `${Math.round(perf.fps)} fps`;
    el<HTMLSpanElement>('#scale').textContent = `${perf.resolutionScale.toFixed(2)}×`;
  };
  syncStudioToRenderer(true);
  renderer.startLoop();
}

function applyEffect(effect: EffectSpec): void {
  activeEffect = effect;
  if (effect.assetKind !== 'none' && !assetState.custom && assetState.kind !== effect.assetKind) setDemoAsset(effect.assetKind);
  setActivePreset(effect.preset, `${effect.name} loaded. ${effect.description}`);
}

function setDemoAsset(kind: AssetKind): void {
  renderer?.setDemoAsset(kind);
  assetState = {
    kind,
    label: kind === 'none' ? 'Field only' : `Demo ${kind}`,
    custom: false
  };
  lastAssetFile = null;
  lastOriginalAssetFile = null;
  const preview = el<HTMLSpanElement>('#asset-preview');
  if (assetPreviewUrl) URL.revokeObjectURL(assetPreviewUrl);
  assetPreviewUrl = null;
  preview.style.backgroundImage = '';
  preview.textContent = kind === 'logo' ? 'MS' : kind === 'image' ? 'IMG' : kind === 'none' ? '∅' : 'OBJ';
  preview.dataset.kind = kind;
  syncActiveCard();
  if (document.querySelector<HTMLDivElement>('#main-panel')?.classList.contains('isEditing')) renderEditor();
}

async function setUploadedAsset(file: File, options: { keepOriginal?: boolean; cutout?: string } = {}): Promise<void> {
  await renderer?.setAssetFromFile(file);
  const kind = activeEffect?.assetKind === 'none' ? 'image' : activeEffect?.assetKind ?? 'image';
  assetState = { kind, label: file.name, custom: true, cutout: options.cutout };
  if (!options.keepOriginal) lastOriginalAssetFile = file;
  lastAssetFile = file;
  const preview = el<HTMLSpanElement>('#asset-preview');
  if (assetPreviewUrl) URL.revokeObjectURL(assetPreviewUrl);
  assetPreviewUrl = URL.createObjectURL(file);
  preview.textContent = '';
  preview.style.backgroundImage = `url(${assetPreviewUrl})`;
  preview.dataset.kind = 'custom';
  syncActiveCard();
  renderEditor();
  setStatus(`Uploaded ${file.name}. Every asset-aware kernel now takes on its shape, alpha, and color.`, 'ok');
}

function bindAssetDock(): void {
  const drop = el<HTMLButtonElement>('#asset-drop');
  const input = el<HTMLInputElement>('#asset-input');
  drop.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try { await setUploadedAsset(file); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'bad'); }
  });
  for (const eventName of ['dragenter', 'dragover']) {
    drop.addEventListener(eventName, (event) => {
      event.preventDefault();
      drop.classList.add('isDragging');
    });
  }
  for (const eventName of ['dragleave', 'drop']) {
    drop.addEventListener(eventName, () => drop.classList.remove('isDragging'));
  }
  drop.addEventListener('drop', async (event) => {
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    try { await setUploadedAsset(file); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'bad'); }
  });
  document.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((button) => {
    button.addEventListener('click', () => setDemoAsset((button.dataset.demo ?? 'object') as AssetKind));
  });
}

function downloadDataUrl(filename: string, dataUrl: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function sliderFillPercent(control: { min: number; max: number }, value: number): string {
  const range = control.max - control.min;
  if (range <= 0) return '0%';
  return `${Math.max(0, Math.min(100, ((value - control.min) / range) * 100))}%`;
}

function renderControl(control: ReturnType<typeof controlsForPreset>[number]): string {
  const value = studioState.controls[control.uniformIndex] ?? control.default;
  const fill = sliderFillPercent(control, value);
  return `
    <label class="controlRow" data-control-id="${escapeHtml(control.id)}">
      <span><strong>${escapeHtml(control.label)}</strong><em>${escapeHtml(control.description)}</em></span>
      <output>${escapeHtml(formatControlValue(control, value))}</output>
      <input type="range" min="${control.min}" max="${control.max}" step="${control.step}" value="${value}" data-control-index="${control.uniformIndex}" style="--fill: ${fill}" />
    </label>
  `;
}

function renderPaletteControls(): string {
  return studioState.palette.map((color, index) => `
    <label class="colorChip">
      <span>${escapeHtml(STUDIO_COLOR_LABELS[index] ?? `Color ${index + 1}`)}</span>
      <input type="color" value="${vec3ToHex(color)}" data-palette-index="${index}" />
    </label>
  `).join('');
}

function renderControlGroup(controls: ReturnType<typeof controlsForPreset>, group: ReturnType<typeof controlsForPreset>[number]['group']): string {
  return controls.filter((control) => control.group === group).map(renderControl).join('');
}

function renderBackgroundOptions(): string {
  return backgroundItems().map((item) => `<option value="${escapeHtml(item.id)}" ${studioState.backgroundPresetId === item.id ? 'selected' : ''}>${escapeHtml(item.preset.name)}</option>`).join('');
}

function renderEditor(): void {
  const panel = document.querySelector<HTMLDivElement>('#studio-panel');
  if (!panel) return;
  const controls = controlsForPreset(activePreset, activeEffect);
  panel.innerHTML = `
    <div class="studioHeader">
      <button id="studio-back" class="studioBack" type="button" data-cursor-label="Back to gallery" data-magnetic><span data-magnetic-inner>← Gallery</span></button>
      <span class="eyebrow">hyper-instrumented kernel studio</span>
      <h2 id="editor-title">${escapeHtml(activePreset.name)}</h2>
      <p>${escapeHtml(activePreset.description)}</p>
      <div class="studioMeta">
        <span>${categoryLabel(activeEffect)}</span>
        <span>${activePreset.fragmentShader.split('\n').length} GLSL lines</span>
        <span>${controls.length} real knobs</span>
        <span>${studioState.palette.length} editable colors</span>
      </div>
    </div>

    <div class="studioGroup studioGroupHero">
      <div class="studioGroupHead"><h3>Actual colors</h3><span>8 anchors</span><span class="groupHint">literal brand/material swatches</span></div>
      <div class="paletteGrid paletteGridWide">${renderPaletteControls()}</div>
      <p class="finePrint">These are not theme labels. They bind to <code>u_palette0..7</code>: shadow, base, mid, highlight, rim, glow, metal, and edge accent. The “Actual color override” knob decides how literally every shader follows them.</p>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Color lab</h3><span>${controls.filter((control) => control.group === 'color').length} knobs</span></div>
      <div class="controlGrid">${renderControlGroup(controls, 'color')}</div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Material physics</h3><span>${controls.filter((control) => control.group === 'material').length} knobs</span><span class="groupHint">glass · metal · pearl · vapor</span></div>
      <div class="controlGrid">${renderControlGroup(controls, 'material')}</div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Light transport</h3><span>${controls.filter((control) => control.group === 'light').length} knobs</span></div>
      <div class="controlGrid">${renderControlGroup(controls, 'light')}</div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Motion field</h3><span>${controls.filter((control) => control.group === 'motion').length} knobs</span></div>
      <div class="controlGrid">${renderControlGroup(controls, 'motion')}</div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Background scene</h3><span>${controls.filter((control) => control.group === 'background').length} knobs</span></div>
      <div class="backgroundDock">
        <label class="colorChip wide"><span>Background color</span><input id="background-color" type="color" value="${vec3ToHex(studioState.backgroundColor)}" /></label>
        <label class="selectField"><span>Shader background</span><select id="background-kernel">${renderBackgroundOptions()}</select></label>
        <div class="segmented" role="group" aria-label="Background mode">
          ${(['none', 'color', 'shader'] as BackgroundMode[]).map((mode) => `<button type="button" data-background-mode="${mode}" class="${studioState.backgroundMode === mode ? 'isActive' : ''}">${mode}</button>`).join('')}
        </div>
      </div>
      <div class="controlGrid">${renderControlGroup(controls, 'background')}</div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Subject cutout</h3><span>${controls.filter((control) => control.group === 'subject').length} knobs</span><span class="groupHint">on-device first</span></div>
      <canvas id="subject-canvas" class="subjectCanvas" width="512" height="320" aria-label="Uploaded subject selection canvas"></canvas>
      <div class="subjectTools">
        <button id="cutout-local" class="primary" type="button">On-device AI cutout</button>
        <button id="cutout-fal" type="button">FAL precision cutout</button>
        <button id="restore-original" type="button">Restore original</button>
      </div>
      <div class="controlGrid">${renderControlGroup(controls, 'subject')}</div>
      <p class="finePrint">Browser local is feasible and implemented with MediaPipe Interactive Segmenter: images stay on-device after the model loads. FAL BiRefNet v2 is wired as the cheapest high-quality cloud fallback available through fal.ai when <code>FAL_KEY</code> is set.</p>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Finish &amp; output</h3><span>${controls.filter((control) => control.group === 'finish').length} knobs</span></div>
      <div class="controlGrid">${renderControlGroup(controls, 'finish')}</div>
    </div>

    <div class="studioFooter">
      <button id="reset-controls" type="button">Reset 32 knobs + colors</button>
      <button id="copy-settings" type="button">Copy JSON</button>
    </div>
  `;
  bindEditorEvents();
  drawSubjectCanvas();
  refreshMotion(panel);
}

function webGpuDoc(): Document | null {
  const frame = document.querySelector<HTMLIFrameElement>('#webgpu-frame');
  return frame?.contentDocument ?? frame?.contentWindow?.document ?? null;
}

function webGpuSnapshot(): { state?: Record<string, unknown>; kernel?: WebGpuKernelSpec } | null {
  const win = el<HTMLIFrameElement>('#webgpu-frame').contentWindow as (Window & { __NKG?: { snapshot: () => { state?: Record<string, unknown>; kernel?: WebGpuKernelSpec } } }) | null;
  try { return win?.__NKG?.snapshot?.() ?? null; }
  catch { return null; }
}

function setWebGpuInput(id: string, value: string, eventType: 'input' | 'change' = 'input'): boolean {
  const control = webGpuDoc()?.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  if (!control) return false;
  control.value = value;
  control.dispatchEvent(new Event(eventType, { bubbles: true }));
  return true;
}

function clickWebGpuButton(id: string): boolean {
  const button = webGpuDoc()?.getElementById(id) as HTMLButtonElement | null;
  if (!button) return false;
  button.click();
  return true;
}

const WEBGPU_STUDIO_KNOBS = [
  ['actual-color', 'Actual color override', 'Blend every compute kernel toward the eight custom color anchors.'],
  ['saturation', 'Saturation', 'Final perceptual saturation inside the WebGPU present path.'],
  ['contrast', 'Contrast', 'Global contrast after compute simulation but before output.'],
  ['bloom', 'Bloom / emission', 'Bright-pixel lift for plasma, chemical waves, fluids, and pearl highlights.'],
  ['grain-scale', 'Grain scale', 'Frequency of output grain and microscopic finish texture.'],
  ['vignette', 'Vignette', 'Edge falloff amount for hero crops and wallpaper stills.'],
  ['shadow-crush', 'Shadow crush', 'Dark-end density for mineral, ink, and metallic kernels.'],
  ['highlight-rolloff', 'Highlight rolloff', 'Bright-end compression for chrome versus soft porcelain.'],
  ['palette-warp', 'Palette warp', 'Warps the ramp before lookup for aurora/oil/thermal color travel.'],
  ['band-sharpness', 'Band sharpness', 'Makes custom color ramps smooth or sharply stratified.'],
  ['edge-light', 'Edge / rim light', 'Derivative-based rim color injected into every compute output.'],
  ['material-gloss', 'Material gloss', 'Specular material tint for fluid, metal, pearl, and glass reads.']
] as const;

function webGpuApi(): { setStudioKnob?: (index: number, value: number) => boolean; setStudioColor?: (index: number, color: Vec3) => boolean; resetStudio?: () => boolean } | null {
  const win = el<HTMLIFrameElement>('#webgpu-frame').contentWindow as (Window & { __NKG?: { setStudioKnob?: (index: number, value: number) => boolean; setStudioColor?: (index: number, color: Vec3) => boolean; resetStudio?: () => boolean } }) | null;
  return win?.__NKG ?? null;
}

function setWebGpuStudioKnob(index: number, value: number): boolean {
  return webGpuApi()?.setStudioKnob?.(index, value) === true;
}

function setWebGpuStudioColor(index: number, color: Vec3): boolean {
  return webGpuApi()?.setStudioColor?.(index, color) === true;
}

function webGpuRange(id: string, label: string, description: string, min: number, max: number, step: number, value: number): string {
  const fill = sliderFillPercent({ min, max }, value);
  return `
    <label class="controlRow" data-webgpu-row="${id}">
      <span><strong>${escapeHtml(label)}</strong><em>${escapeHtml(description)}</em></span>
      <output>${value.toFixed(2)}×</output>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-webgpu-range="${id}" style="--fill: ${fill}" />
    </label>
  `;
}

function webGpuKnobRange(index: number, value: number): string {
  const [, label, description] = WEBGPU_STUDIO_KNOBS[index];
  const fill = sliderFillPercent({ min: 0, max: 1.6 }, value);
  return `
    <label class="controlRow" data-webgpu-knob-row="${index}">
      <span><strong>${escapeHtml(label)}</strong><em>${escapeHtml(description)}</em></span>
      <output>${value.toFixed(2)}×</output>
      <input type="range" min="0" max="1.6" step="0.01" value="${value}" data-webgpu-knob="${index}" style="--fill: ${fill}" />
    </label>
  `;
}

function renderWebGpuColorControls(colors: Vec3[]): string {
  return colors.map((color, index) => `
    <label class="colorChip">
      <span>${escapeHtml(STUDIO_COLOR_LABELS[index] ?? `Color ${index + 1}`)}</span>
      <input type="color" value="${vec3ToHex(color)}" data-webgpu-color="${index}" />
    </label>
  `).join('');
}

function webGpuSelect(id: string, label: string, options: Array<[string, string]>, value: string): string {
  return `<label class="selectField"><span>${escapeHtml(label)}</span><select data-webgpu-select="${id}">${options.map(([key, text]) => `<option value="${escapeHtml(key)}" ${value === key ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select></label>`;
}

function renderWebGpuEditor(): void {
  const panel = document.querySelector<HTMLDivElement>('#studio-panel');
  if (!panel) return;
  const kernel = activeWebGpuKernel ?? WEBGPU_KERNELS[0];
  const snapshot = webGpuSnapshot();
  const state = snapshot?.state ?? {};
  const intensity = Number(state.intensity ?? 1);
  const speed = Number(state.speed ?? 1);
  const resolutionScale = Number(state.resolutionScale ?? 0.85);
  const quality = String(state.quality ?? 'balanced');
  const palette = String(state.palette ?? 'aurora');
  const studioKnobs = Array.isArray(state.studioKnobs) ? state.studioKnobs.map((value) => Number(value) || 0) : [0, 1, 1, 0.22, 0.45, 0.42, 0.28, 0.35, 0.18, 0.22, 0.32, 0.26];
  const studioColors = Array.isArray(state.studioColors) ? state.studioColors.map((color) => Array.isArray(color) ? [Number(color[0]) || 0, Number(color[1]) || 0, Number(color[2]) || 0] as Vec3 : [0, 0, 0] as Vec3) : clonePalette(activePreset.palette);
  const kernelIndex = Math.max(0, WEBGPU_KERNELS.findIndex((item) => item.id === kernel.id));
  panel.innerHTML = `
    <div class="studioHeader">
      <button id="studio-back" class="studioBack" type="button" data-cursor-label="Back to gallery" data-magnetic><span data-magnetic-inner>← Gallery</span></button>
      <span class="eyebrow">compute studio</span>
      <h2 id="editor-title">${escapeHtml(kernel.name)}</h2>
      <p>${escapeHtml(kernel.tagline)}</p>
      <div class="studioMeta">
        <span>WebGPU compute</span>
        <span>${escapeHtml(kernel.inspiredBy)}</span>
        <span>${WEBGPU_KERNELS.length} natural phenomena kernels</span>
        <span>${WEBGPU_STUDIO_KNOBS.length} material knobs</span>
        <span>${studioColors.length} editable colors</span>
      </div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Simulation feel</h3><span>basic</span></div>
      <div class="controlGrid">
        ${webGpuRange('intensity', 'Intensity', 'Energy injected into the active compute phenomenon.', 0, 2, 0.01, intensity)}
        ${webGpuRange('speed', 'Time scale', 'Simulation time multiplier. Drop to zero for still-life art direction.', 0, 2, 0.01, speed)}
        ${webGpuRange('resolution', 'Resolution', 'Internal compute resolution scale: lower for battery, higher for gallery stills.', 0.35, 1.5, 0.01, resolutionScale)}
      </div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Quality &amp; palette</h3><span>art direction</span></div>
      <div class="backgroundDock">
        ${webGpuSelect('quality', 'Quality', [['low', 'Eco'], ['balanced', 'Balanced'], ['ultra', 'Ultra']], quality)}
        ${webGpuSelect('palette', 'Palette', [['aurora', 'Aurora'], ['ember', 'Ember'], ['pearl', 'Pearl'], ['nocturne', 'Nocturne']], palette)}
      </div>
    </div>

    <div class="studioGroup studioGroupHero">
      <div class="studioGroupHead"><h3>Actual compute colors</h3><span>8 anchors</span><span class="groupHint">shader-present uniforms</span></div>
      <div class="paletteGrid paletteGridWide">${renderWebGpuColorControls(studioColors.slice(0, 8) as Vec3[])}</div>
      <p class="finePrint">These chips feed the iframe's WebGPU uniform buffer every frame, so curl flow, Gray-Scott, rivers, cells, plasma, ferrofluid, and every other compute kernel can be forced into literal brand/material colors.</p>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Compute material knobs</h3><span>${WEBGPU_STUDIO_KNOBS.length} knobs</span><span class="groupHint">post + palette + finish</span></div>
      <div class="controlGrid">${WEBGPU_STUDIO_KNOBS.map((_, index) => webGpuKnobRange(index, studioKnobs[index] ?? 0)).join('')}</div>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Phenomenon</h3><span>swap compute system</span></div>
      <label class="selectField"><span>Natural kernel</span><select id="webgpu-kernel-select" data-webgpu-select="kernelSelect">${WEBGPU_KERNELS.map((item, index) => `<option value="${index}" ${index === kernelIndex ? 'selected' : ''}>${escapeHtml(item.name)} — ${escapeHtml(item.inspiredBy)}</option>`).join('')}</select></label>
      <p class="finePrint">Changing this select calls the iframe’s native kernel switch path, which queues rapid switches and keeps the previous kernel alive if a compile fails.</p>
    </div>

    <div class="studioGroup">
      <div class="studioGroupHead"><h3>Actions</h3><span>gallery controls</span></div>
      <div class="subjectTools webgpuActions">
        <button data-webgpu-action="pause" type="button">Pause / resume</button>
        <button data-webgpu-action="reset" class="primary" type="button">Reseed</button>
        <button data-webgpu-action="cinema" type="button">Cinema</button>
        <button data-webgpu-action="export" type="button">PNG still</button>
      </div>
    </div>

    <div class="studioFooter">
      <button id="reset-webgpu-studio" type="button">Reset compute colors + knobs</button>
      <button id="copy-webgpu-settings" type="button">Copy compute snapshot</button>
    </div>
  `;
  bindWebGpuEditorEvents();
  refreshMotion(panel);
}

function bindWebGpuEditorEvents(): void {
  const panel = document.querySelector<HTMLDivElement>('#studio-panel');
  if (!panel) return;
  panel.querySelector<HTMLElement>('#studio-back')?.addEventListener('click', closeEditor);
  panel.querySelectorAll<HTMLInputElement>('[data-webgpu-range]').forEach((input) => {
    input.addEventListener('input', () => {
      const id = input.dataset.webgpuRange ?? '';
      const ok = setWebGpuInput(id, input.value, 'input');
      const output = input.parentElement?.querySelector('output');
      if (output) output.textContent = `${Number(input.value).toFixed(2)}×`;
      const num = Number(input.value);
      input.style.setProperty('--fill', sliderFillPercent({ min: Number(input.min), max: Number(input.max) }, num));
      setStatus(ok ? `WebGPU ${id} set to ${Number(input.value).toFixed(2)}.` : 'WebGPU iframe is still booting; try again in a moment.', ok ? 'ok' : 'warn');
    });
  });
  panel.querySelectorAll<HTMLInputElement>('[data-webgpu-knob]').forEach((input) => {
    input.addEventListener('input', () => {
      const index = Number(input.dataset.webgpuKnob);
      const value = Number(input.value);
      const ok = setWebGpuStudioKnob(index, value);
      const output = input.parentElement?.querySelector('output');
      if (output) output.textContent = `${value.toFixed(2)}×`;
      input.style.setProperty('--fill', sliderFillPercent({ min: Number(input.min), max: Number(input.max) }, value));
      const label = WEBGPU_STUDIO_KNOBS[index]?.[1] ?? `Knob ${index + 1}`;
      setStatus(ok ? `WebGPU ${label} set to ${value.toFixed(2)}.` : 'WebGPU iframe is still booting; try again in a moment.', ok ? 'ok' : 'warn');
    });
  });
  panel.querySelectorAll<HTMLInputElement>('[data-webgpu-color]').forEach((input) => {
    input.addEventListener('input', () => {
      const index = Number(input.dataset.webgpuColor);
      const ok = setWebGpuStudioColor(index, hexToVec3(input.value));
      setStatus(ok ? `WebGPU ${STUDIO_COLOR_LABELS[index] ?? `color ${index + 1}`} updated.` : 'WebGPU iframe is still booting; try again in a moment.', ok ? 'ok' : 'warn');
    });
  });
  panel.querySelectorAll<HTMLSelectElement>('[data-webgpu-select]').forEach((select) => {
    select.addEventListener('change', () => {
      const id = select.dataset.webgpuSelect ?? '';
      const ok = setWebGpuInput(id, select.value, 'change');
      if (id === 'kernelSelect') {
        activeWebGpuKernel = WEBGPU_KERNELS[Number(select.value)] ?? activeWebGpuKernel;
        if (activeWebGpuKernel) {
          el<HTMLHeadingElement>('#shader-title').textContent = activeWebGpuKernel.name;
          el<HTMLParagraphElement>('#shader-tagline').textContent = activeWebGpuKernel.tagline;
        }
        syncActiveCard();
      }
      setStatus(ok ? `WebGPU ${id} updated.` : 'WebGPU iframe is still booting; try again in a moment.', ok ? 'ok' : 'warn');
      if (id === 'palette') requestAnimationFrame(renderWebGpuEditor);
    });
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-webgpu-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.webgpuAction ?? '';
      const ok = clickWebGpuButton(id);
      setStatus(ok ? `WebGPU ${id} sent to the compute gallery.` : 'WebGPU iframe is still booting; try again in a moment.', ok ? 'ok' : 'warn');
    });
  });
  panel.querySelector<HTMLButtonElement>('#reset-webgpu-studio')?.addEventListener('click', () => {
    const ok = webGpuApi()?.resetStudio?.() === true;
    renderWebGpuEditor();
    setStatus(ok ? 'Reset WebGPU compute colors and material knobs.' : 'WebGPU iframe is still booting; try again in a moment.', ok ? 'ok' : 'warn');
  });
  panel.querySelector<HTMLButtonElement>('#copy-webgpu-settings')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(JSON.stringify(webGpuSnapshot() ?? { kernel: activeWebGpuKernel }, null, 2));
    setStatus('Copied WebGPU compute snapshot JSON.', 'ok');
  });
}

function openWebGpuEditor(): void {
  const panel = document.querySelector<HTMLDivElement>('#main-panel');
  if (!panel) return;
  renderWebGpuEditor();
  panel.classList.add('isEditing');
  panel.scrollTop = 0;
}

function openEditor(): void {
  const panel = document.querySelector<HTMLDivElement>('#main-panel');
  if (!panel) return;
  renderEditor();
  panel.classList.add('isEditing');
  panel.scrollTop = 0;
}

function closeEditor(): void {
  const panel = document.querySelector<HTMLDivElement>('#main-panel');
  if (panel) panel.classList.remove('isEditing');
}

function drawSubjectCanvas(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#subject-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(512, Math.round(rect.width || 512));
  canvas.height = Math.max(320, Math.round(rect.height || 320));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#070510');
  gradient.addColorStop(0.48, '#18142a');
  gradient.addColorStop(1, '#f45b69');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (assetPreviewUrl) {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / img.width, canvas.height / img.height) * 0.86;
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      drawSubjectPoint(ctx, canvas);
    };
    img.src = assetPreviewUrl;
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.78)';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Upload an image to select a subject', canvas.width / 2, canvas.height / 2);
    drawSubjectPoint(ctx, canvas);
  }
}

function drawSubjectPoint(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const x = subjectPoint.x * canvas.width;
  const y = subjectPoint.y * canvas.height;
  ctx.save();
  ctx.strokeStyle = '#f45b69';
  ctx.fillStyle = 'rgba(244,91,105,.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 25, y); ctx.lineTo(x + 25, y);
  ctx.moveTo(x, y - 25); ctx.lineTo(x, y + 25);
  ctx.stroke();
  ctx.restore();
}

function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, base64] = dataUrl.split(',');
  const mime = header.match(/data:(.*?);base64/)?.[1] ?? 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
}

function bindEditorEvents(): void {
  const panel = document.querySelector<HTMLDivElement>('#studio-panel');
  if (!panel) return;
  panel.querySelector<HTMLElement>('#studio-back')?.addEventListener('click', closeEditor);
  panel.querySelectorAll<HTMLInputElement>('[data-control-index]').forEach((input) => {
    input.addEventListener('input', () => {
      const index = Number(input.dataset.controlIndex);
      const value = Number(input.value);
      const control = controlsForPreset(activePreset, activeEffect).find((candidate) => candidate.uniformIndex === index);
      studioState.controls[index] = value;
      renderer?.setControl(index, value);
      const output = input.parentElement?.querySelector('output');
      if (output && control) output.textContent = formatControlValue(control, value);
      syncActiveCard();
    });
  });
  panel.querySelectorAll<HTMLInputElement>('[data-palette-index]').forEach((input) => {
    input.addEventListener('input', () => {
      const index = Number(input.dataset.paletteIndex);
      studioState.palette[index] = hexToVec3(input.value);
      renderer?.setPalette(studioState.palette);
    });
  });
  panel.querySelector<HTMLInputElement>('#background-color')?.addEventListener('input', (event) => {
    studioState.backgroundColor = hexToVec3((event.target as HTMLInputElement).value);
    syncStudioToRenderer(false);
  });
  panel.querySelector<HTMLSelectElement>('#background-kernel')?.addEventListener('change', (event) => {
    studioState.backgroundPresetId = (event.target as HTMLSelectElement).value;
    if (studioState.backgroundMode !== 'shader') studioState.backgroundMode = 'shader';
    syncStudioToRenderer(true);
    renderEditor();
    setStatus(`Shader background set to ${backgroundItems().find((item) => item.id === studioState.backgroundPresetId)?.preset.name ?? 'selected kernel'}.`, 'ok');
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-background-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      studioState.backgroundMode = (button.dataset.backgroundMode ?? 'none') as BackgroundMode;
      syncStudioToRenderer(studioState.backgroundMode === 'shader');
      renderEditor();
    });
  });
  panel.querySelector<HTMLButtonElement>('#reset-controls')?.addEventListener('click', () => {
    studioState.controls = resetControlsForPreset(activePreset, activeEffect);
    studioState.palette = clonePalette(activePreset.palette);
    syncStudioToRenderer(false);
    renderEditor();
    setStatus(`Reset ${activePreset.name} controls and palette.`, 'ok');
  });
  panel.querySelector<HTMLButtonElement>('#copy-settings')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(JSON.stringify({ preset: activePreset.id, effect: activeEffect?.id ?? null, studioState }, null, 2));
    setStatus('Copied studio settings JSON.', 'ok');
  });
  panel.querySelector<HTMLCanvasElement>('#subject-canvas')?.addEventListener('click', (event) => {
    const canvas = event.currentTarget as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    subjectPoint = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
    drawSubjectCanvas();
    setStatus(`Subject seed point set to ${Math.round(subjectPoint.x * 100)}%, ${Math.round(subjectPoint.y * 100)}%.`, 'ok');
  });
  panel.querySelector<HTMLButtonElement>('#cutout-local')?.addEventListener('click', async (event) => {
    if (!lastOriginalAssetFile) return setStatus('Upload an image first, then run the browser-local AI cutout.', 'warn');
    const button = event.currentTarget as HTMLButtonElement;
    button.classList.add('loading');
    button.textContent = 'Segmenting…';
    setStatus('Running on-device MediaPipe subject cutout… first run downloads the model, then stays local.', 'warn');
    try {
      const result = await cutOutWithOnDeviceAI(lastOriginalAssetFile, { point: subjectPoint });
      await setUploadedAsset(result.file, { keepOriginal: true, cutout: result.provider });
      setStatus(result.message, 'ok');
    } catch (error) {
      setStatus(`Local cutout failed: ${error instanceof Error ? error.message : String(error)}`, 'bad');
    } finally {
      button.classList.remove('loading');
      button.textContent = 'On-device AI cutout';
    }
  });
  panel.querySelector<HTMLButtonElement>('#cutout-fal')?.addEventListener('click', async (event) => {
    if (!lastOriginalAssetFile) return setStatus('Upload an image first, then run the FAL precision cutout.', 'warn');
    const button = event.currentTarget as HTMLButtonElement;
    button.classList.add('loading');
    button.textContent = 'Cloud processing…';
    setStatus('Sending image to FAL BiRefNet v2 for precision background removal…', 'warn');
    try {
      const result = await requestFalCutout(await fileToDataUrl(lastOriginalAssetFile));
      if (!result.ok || !result.imageDataUrl) throw new Error(result.error || 'FAL returned no cutout image.');
      const file = dataUrlToFile(result.imageDataUrl, lastOriginalAssetFile.name.replace(/\.[^.]+$/, '') + '.fal-birefnet-cutout.png');
      await setUploadedAsset(file, { keepOriginal: true, cutout: 'fal-birefnet' });
      setStatus(`FAL ${result.model ?? 'BiRefNet'} cutout applied.`, 'ok');
    } catch (error) {
      setStatus(`FAL cutout unavailable: ${error instanceof Error ? error.message : String(error)}`, 'bad');
    } finally {
      button.classList.remove('loading');
      button.textContent = 'FAL precision cutout';
    }
  });
  panel.querySelector<HTMLButtonElement>('#restore-original')?.addEventListener('click', async () => {
    if (!lastOriginalAssetFile) return setStatus('No original upload to restore.', 'warn');
    await setUploadedAsset(lastOriginalAssetFile, { keepOriginal: true });
    assetState.cutout = undefined;
    setStatus('Restored the original uploaded asset.', 'ok');
  });
}

function bindActions(): void {
  bindAssetDock();

  el<HTMLButtonElement>('#compile-local').addEventListener('click', () => {
    activeEffect = null;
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
      activeEffect = null;
      const preset = { ...result.preset, fragmentShader: sanitizeShaderSource(result.preset.fragmentShader) };
      setActivePreset(preset, 'Hermes LLM shader compiled and loaded.');
    } catch (error) {
      activeEffect = null;
      activeBrief = compileBrief(prompt);
      setActivePreset(activeBrief.preset, `Hermes LLM endpoint unavailable, compiled local shader instead: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  el<HTMLButtonElement>('#copy-shader').addEventListener('click', async () => {
    await navigator.clipboard.writeText(activePreset.fragmentShader);
    setStatus('Copied GLSL fragment shader.', 'ok');
  });

  el<HTMLButtonElement>('#download-png').addEventListener('click', () => {
    downloadDataUrl(`${activePreset.id}.minimalshade.png`, renderer?.capturePng() ?? '');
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

  window.addEventListener('keydown', (event) => {
    const panel = document.querySelector<HTMLDivElement>('#main-panel');
    if (!panel || !panel.classList.contains('isEditing')) return;
    if (event.key === 'Escape') closeEditor();
  });
}

renderShell();
renderCollections();
renderEditor();
bootRenderer();
bindActions();
setDemoAsset('object');
setActivePreset(activePreset, `Loaded ${activePreset.name} with a demo object. Upload anything to make the effect inherit it.`);

// Wire the bespoke motion + interaction layer after first paint.
requestAnimationFrame(() => {
  initMotion();
  refreshMotion();
});

window.addEventListener('beforeunload', () => {
  if (assetPreviewUrl) URL.revokeObjectURL(assetPreviewUrl);
});

(window as unknown as { __minimalShadeReady?: boolean }).__minimalShadeReady = true;

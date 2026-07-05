import { WebGPUContext } from './core/gpu.js';
import { clamp, debounce, downloadBlob, makeSeed, supportsReducedMotion } from './core/utils.js';
import { KERNEL_METADATA, createKernelByIndex } from './kernels/registry.js';

const $ = (id) => document.getElementById(id);

const els = {
  canvas: $('stage'),
  panel: $('panel'),
  kernelSelect: $('kernelSelect'),
  kernelTagline: $('kernelTagline'),
  quality: $('quality'),
  palette: $('palette'),
  intensity: $('intensity'),
  intensityOut: $('intensityOut'),
  speed: $('speed'),
  speedOut: $('speedOut'),
  resolution: $('resolution'),
  resolutionOut: $('resolutionOut'),
  pause: $('pause'),
  reset: $('reset'),
  cinema: $('cinema'),
  export: $('export'),
  adapterName: $('adapterName'),
  frameInfo: $('frameInfo'),
  workInfo: $('workInfo'),
  status: $('status'),
  toast: $('toast'),
};

const STUDIO_KNOB_DEFAULTS = [
  0.0, 1.0, 1.0, 0.22,
  0.45, 0.42, 0.28, 0.35,
  0.18, 0.22, 0.32, 0.26,
  0.02, 0.0, 0.0, 0.0,
];
const PALETTE_COLORS = {
  aurora: [[0.012, 0.018, 0.052], [0.02, 0.53, 0.62], [0.76, 0.42, 1.0], [1.0, 0.82, 0.48], [0.92, 0.34, 1.0], [0.50, 0.95, 1.0], [0.58, 0.62, 0.92], [1.0, 0.34, 0.42]],
  ember: [[0.045, 0.012, 0.008], [0.32, 0.045, 0.035], [1.0, 0.29, 0.18], [1.0, 0.77, 0.37], [1.0, 0.42, 0.18], [1.0, 0.86, 0.34], [0.62, 0.42, 0.32], [1.0, 0.17, 0.08]],
  pearl: [[0.045, 0.039, 0.07], [0.72, 0.70, 0.83], [0.92, 0.84, 0.66], [1.0, 0.34, 0.42], [0.80, 0.58, 1.0], [1.0, 0.76, 0.82], [0.62, 0.58, 0.72], [0.50, 0.86, 0.82]],
  nocturne: [[0.006, 0.007, 0.012], [0.04, 0.08, 0.16], [0.18, 0.38, 0.75], [0.55, 0.15, 0.65], [0.38, 0.22, 1.0], [0.22, 0.75, 1.0], [0.16, 0.18, 0.28], [0.78, 0.22, 0.94]],
};
function cloneStudioColors(name) {
  return (PALETTE_COLORS[name] ?? PALETTE_COLORS.aurora).map((color) => [...color]);
}


const state = {
  seed: makeSeed(),
  time: 0,
  lastNow: performance.now(),
  deltaTime: 1 / 60,
  frame: 0,
  paused: false,
  intensity: Number(els.intensity.value),
  speed: Number(els.speed.value),
  resolutionScale: Number(els.resolution.value),
  quality: els.quality.value,
  palette: els.palette.value,
  studioKnobs: [...STUDIO_KNOB_DEFAULTS],
  studioColors: cloneStudioColors(els.palette.value),
  reducedMotion: supportsReducedMotion(),
  pointer: { x: 0.5, y: 0.5 },
  pointerDelta: { x: 0, y: 0 },
  pointerDown: false,
  kernelIndex: 0,
  switching: false,
  lastSwitchError: null,
  fatal: null,
};

let gpu = null;
let kernel = null;
let raf = 0;
let toastTimer = 0;
let queuedSwitch = null;
let readyResolve;
const readyPromise = new Promise((resolve) => { readyResolve = resolve; });

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3200);
}

function setStatus(message) {
  els.status.textContent = message;
}

function populateKernelSelect() {
  els.kernelSelect.innerHTML = '';
  KERNEL_METADATA.forEach((meta, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = `${meta.name} — ${meta.inspiredBy}`;
    els.kernelSelect.append(option);
  });
}

async function switchKernel(index, { announce = true } = {}) {
  if (!gpu) return;
  const targetIndex = ((index % KERNEL_METADATA.length) + KERNEL_METADATA.length) % KERNEL_METADATA.length;
  if (state.switching) {
    queuedSwitch = { index: targetIndex, announce };
    return;
  }

  state.switching = true;
  state.lastSwitchError = null;
  const previousKernel = kernel;
  const previousIndex = state.kernelIndex;
  const previousSelectValue = els.kernelSelect.value;

  try {
    state.kernelIndex = targetIndex;
    els.kernelSelect.value = String(targetIndex);
    const nextKernel = createKernelByIndex(targetIndex);
    gpu.writeUniforms(state);
    els.kernelTagline.textContent = nextKernel.meta.tagline;
    setStatus(`Compiling ${nextKernel.meta.name}…`);
    await nextKernel.init(gpu);
    nextKernel.reset?.();
    kernel = nextKernel;
    await gpu.device.queue.onSubmittedWorkDone().catch(() => {});
    previousKernel?.destroy?.();
    setStatus('Running');
    if (announce) toast(nextKernel.meta.name);
  } catch (error) {
    console.error(error);
    state.lastSwitchError = error;
    state.kernelIndex = previousIndex;
    els.kernelSelect.value = previousSelectValue;
    if (kernel?.meta?.tagline) els.kernelTagline.textContent = kernel.meta.tagline;
    setStatus(error.message ?? String(error));
    toast('Kernel failed to initialize; previous kernel kept running.');
  } finally {
    state.switching = false;
    const queued = queuedSwitch;
    queuedSwitch = null;
    if (queued && queued.index !== state.kernelIndex) await switchKernel(queued.index, { announce: queued.announce });
  }
}

function resize() {
  if (!gpu) return;
  const changed = gpu.resize({ resolutionScale: state.resolutionScale });
  if (changed && kernel?.ready) {
    kernel.resize?.();
    kernel.reset?.();
    toast(`${gpu.width}×${gpu.height}`);
  }
}
const debouncedResize = debounce(resize, 120);

function updateControls() {
  els.intensityOut.value = state.intensity.toFixed(2);
  els.speedOut.value = state.speed.toFixed(2);
  els.resolutionOut.value = state.resolutionScale.toFixed(2);
  els.pause.textContent = state.paused ? 'Resume' : 'Pause';
  els.pause.setAttribute('aria-pressed', String(state.paused));
  els.cinema.setAttribute('aria-pressed', String(document.body.classList.contains('cinema')));
}

function installEvents() {
  els.kernelSelect.addEventListener('change', () => switchKernel(Number(els.kernelSelect.value)));
  els.quality.addEventListener('change', async () => {
    state.quality = els.quality.value;
    await switchKernel(state.kernelIndex, { announce: false });
    toast(`Quality: ${state.quality}`);
  });
  els.palette.addEventListener('change', () => {
    state.palette = els.palette.value;
    state.studioColors = cloneStudioColors(state.palette);
  });
  els.intensity.addEventListener('input', () => { state.intensity = Number(els.intensity.value); updateControls(); });
  els.speed.addEventListener('input', () => { state.speed = Number(els.speed.value); updateControls(); });
  els.resolution.addEventListener('input', () => {
    state.resolutionScale = Number(els.resolution.value);
    updateControls();
    debouncedResize();
  });
  els.pause.addEventListener('click', () => { state.paused = !state.paused; updateControls(); });
  els.reset.addEventListener('click', () => {
    state.seed = makeSeed();
    kernel?.reset?.();
    toast('Reseeded');
  });
  els.cinema.addEventListener('click', () => {
    document.body.classList.toggle('cinema');
    updateControls();
  });
  els.export.addEventListener('click', () => {
    els.canvas.toBlob((blob) => {
      if (blob) downloadBlob(`natural-kernel-${kernel?.meta?.id ?? 'capture'}-${Date.now()}.png`, blob);
    }, 'image/png');
  });

  const pointerMove = (event) => {
    const rect = els.canvas.getBoundingClientRect();
    const x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    state.pointerDelta.x = x - state.pointer.x;
    state.pointerDelta.y = y - state.pointer.y;
    state.pointer.x = x;
    state.pointer.y = y;
  };
  els.canvas.addEventListener('pointerdown', (event) => {
    els.canvas.setPointerCapture?.(event.pointerId);
    state.pointerDown = true;
    pointerMove(event);
  });
  els.canvas.addEventListener('pointermove', pointerMove);
  els.canvas.addEventListener('pointerup', (event) => {
    state.pointerDown = false;
    els.canvas.releasePointerCapture?.(event.pointerId);
  });
  els.canvas.addEventListener('pointercancel', () => { state.pointerDown = false; });

  window.addEventListener('resize', debouncedResize);
  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); switchKernel(state.kernelIndex + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); switchKernel(state.kernelIndex - 1); }
    if (event.key.toLowerCase() === 'r') { state.seed = makeSeed(); kernel?.reset?.(); toast('Reseeded'); }
    if (event.key === ' ') { event.preventDefault(); state.paused = !state.paused; updateControls(); }
    if (event.key.toLowerCase() === 'h') { document.body.classList.toggle('hide-ui'); }
    if (event.key.toLowerCase() === 'f') {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.();
    }
    if (event.key.toLowerCase() === 's') {
      els.canvas.toBlob((blob) => {
        if (blob) downloadBlob(`natural-kernel-${kernel?.meta?.id ?? 'capture'}-${Date.now()}.png`, blob);
      }, 'image/png');
    }
  });
}

function frame(now) {
  raf = requestAnimationFrame(frame);
  if (!gpu || !kernel || state.switching || state.fatal) return;
  const rawDt = clamp((now - state.lastNow) / 1000, 0.001, 0.05);
  state.lastNow = now;
  state.deltaTime = state.paused ? 0 : rawDt;
  if (!state.paused) state.time += rawDt * state.speed;
  state.frame++;
  gpu.writeUniforms(state);

  try {
    const encoder = gpu.device.createCommandEncoder({ label: 'frame.encoder' });
    kernel.step(encoder, state);
    gpu.present(encoder);
    gpu.device.queue.submit([encoder.finish()]);
    els.frameInfo.textContent = `${state.frame.toLocaleString()} · ${gpu.width}×${gpu.height}`;
    els.workInfo.textContent = kernel.workInfo;
  } catch (error) {
    console.error(error);
    state.fatal = error;
    setStatus(error.message ?? String(error));
  }

  state.pointerDelta.x *= 0.72;
  state.pointerDelta.y *= 0.72;
}

async function probe(index, framesToWait = 8) {
  await readyPromise;
  await switchKernel(index, { announce: false });
  const expected = KERNEL_METADATA[((index % KERNEL_METADATA.length) + KERNEL_METADATA.length) % KERNEL_METADATA.length]?.id;
  return new Promise((resolve) => {
    let left = framesToWait;
    function tick() {
      if (left-- <= 0) {
        resolve({
          ok: !state.fatal && !state.lastSwitchError && kernel?.meta?.id === expected,
          kernel: kernel?.meta?.id,
          expected,
          frame: state.frame,
          work: kernel?.workInfo,
          size: [gpu?.width, gpu?.height],
          error: state.lastSwitchError?.message ?? state.fatal?.message ?? null,
        });
      } else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

async function probeAll(framesToWait = 4) {
  const results = [];
  for (let i = 0; i < KERNEL_METADATA.length; i++) {
    results.push(await probe(i, framesToWait));
  }
  return results;
}

function exposeDebugApi() {
  window.__NKG = {
    version: '4.0.0-webgpu-compute-plus10',
    get ready() { return readyPromise; },
    metadata: KERNEL_METADATA,
    snapshot() {
      return {
        webgpu: Boolean(navigator.gpu),
        adapter: gpu?.adapterInfo,
        features: gpu?.features,
        limits: gpu?.limits,
        kernel: kernel?.meta,
        state: { ...state, pointer: { ...state.pointer }, pointerDelta: { ...state.pointerDelta }, studioKnobs: [...state.studioKnobs], studioColors: state.studioColors.map((color) => [...color]) },
        canvas: { width: gpu?.width, height: gpu?.height, dpr: gpu?.dpr },
        work: kernel?.workInfo,
        memory: kernel?.bytes ?? 0,
      };
    },
    switchKernel,
    probe,
    probeAll,
    setStudioKnob(index, value) {
      if (index < 0 || index >= state.studioKnobs.length || !Number.isFinite(value)) return false;
      state.studioKnobs[index] = value;
      return true;
    },
    setStudioColor(index, color) {
      if (index < 0 || index >= state.studioColors.length || !Array.isArray(color)) return false;
      state.studioColors[index] = [Number(color[0]) || 0, Number(color[1]) || 0, Number(color[2]) || 0];
      return true;
    },
    setStudio(next = {}) {
      if (Array.isArray(next.knobs)) next.knobs.forEach((value, index) => this.setStudioKnob(index, Number(value)));
      if (Array.isArray(next.colors)) next.colors.forEach((color, index) => this.setStudioColor(index, color));
      return true;
    },
    resetStudio() {
      state.studioKnobs = [...STUDIO_KNOB_DEFAULTS];
      state.studioColors = cloneStudioColors(state.palette);
      return true;
    },
    reset() { kernel?.reset?.(); },
  };
}

async function boot() {
  populateKernelSelect();
  updateControls();
  installEvents();
  exposeDebugApi();
  try {
    gpu = new WebGPUContext(els.canvas, {
      status: setStatus,
      onDeviceLost(info) {
        state.fatal = new Error(`GPU device lost: ${info.message || info.reason}`);
        setStatus(state.fatal.message);
      },
    });
    setStatus('Requesting WebGPU adapter…');
    await gpu.init();
    els.adapterName.textContent = gpu.adapterInfo;
    resize();
    const fromHash = KERNEL_METADATA.findIndex((m) => `#${m.id}` === location.hash);
    await switchKernel(fromHash >= 0 ? fromHash : 0, { announce: false });
    setStatus('Running');
    readyResolve(true);
    raf = requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    state.fatal = error;
    readyResolve(false);
    setStatus(error.message ?? String(error));
    els.kernelTagline.textContent = 'WebGPU could not start on this browser/device. The project is intact; run it in a browser with WebGPU enabled.';
    toast('WebGPU unavailable or failed to initialize.');
  }
}

boot();

window.addEventListener('beforeunload', () => cancelAnimationFrame(raf));

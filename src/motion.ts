/**
 * motion.ts — MinimalShade interaction & motion layer.
 *
 * Bespoke, dependency-light motion system that makes the studio feel alive
 * without a heavy framework. Provides:
 *   - A physics-based custom cursor (spring follow + state morphing)
 *   - Magnetic element attraction (buttons, cards)
 *   - Staggered reveal-on-scroll for collections and sections
 *   - Pointer parallax for the stage / title block
 *   - Lightweight ticker exposed on window.__MS for engine sync
 *
 * Everything is no-op-safe: if the host environment doesn't support
 * pointer events or prefers reduced motion, the module gracefully degrades.
 */

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type AnyEl = HTMLElement;

interface CursorState {
  x: number;
  y: number;
  tx: number; // target
  ty: number;
  vx: number;
  vy: number;
  scale: number;
  tscale: number;
  ring: number;
  tring: number;
}

let cursor: CursorState | null = null;
let cursorDot: AnyEl | null = null;
let cursorRing: AnyEl | null = null;
let cursorLabel: AnyEl | null = null;
let rafCursor = 0;
let hasPointer = window.matchMedia('(pointer: fine)').matches;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createCursor(): void {
  if (!hasPointer || REDUCED) return;
  const host = document.createElement('div');
  host.className = 'msCursor';
  host.setAttribute('aria-hidden', 'true');
  host.innerHTML = `
    <div class="msCursor__dot"></div>
    <div class="msCursor__ring"></div>
    <div class="msCursor__label"></div>
  `;
  document.body.appendChild(host);
  cursorDot = host.querySelector('.msCursor__dot');
  cursorRing = host.querySelector('.msCursor__ring');
  cursorLabel = host.querySelector('.msCursor__label');
  cursor = { x: window.innerWidth / 2, y: window.innerHeight / 2, tx: 0, ty: 0, vx: 0, vy: 0, scale: 1, tscale: 1, ring: 0.16, tring: 0.16 };
  cursor.tx = cursor.x;
  cursor.ty = cursor.y;

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', () => setCursorState('down'));
  window.addEventListener('pointerup', () => setCursorState('idle'));
  window.addEventListener('pointerout', (e) => {
    if (!e.relatedTarget) setCursorState('hidden');
  });
  window.addEventListener('pointerover', () => setCursorState('idle'));
  tickCursor();
}

function onPointerMove(e: PointerEvent): void {
  if (!cursor) return;
  cursor.tx = e.clientX;
  cursor.ty = e.clientY;
  if (cursorLabel?.textContent) {
    // keep label near pointer but it lerps via ring transform
  }
}

function setCursorState(state: 'idle' | 'down' | 'hidden' | 'hover' | 'text'): void {
  if (!cursor || !cursorDot) return;
  cursor.tscale = state === 'hover' ? 1.8 : state === 'down' ? 0.7 : 1;
  cursor.tring = state === 'hover' ? 0.9 : state === 'down' ? 1.2 : 0.16;
  cursorDot.dataset.state = state;
  cursorRing!.dataset.state = state;
  cursorLabel!.style.opacity = state === 'hover' ? '1' : '0';
}

function tickCursor(): void {
  if (!cursor || !cursorDot) return;
  // Spring toward target with slight inertia for premium feel
  cursor.x = lerp(cursor.x, cursor.tx, 0.32);
  cursor.y = lerp(cursor.y, cursor.ty, 0.32);
  cursor.scale = lerp(cursor.scale, cursor.tscale, 0.2);
  cursor.ring = lerp(cursor.ring, cursor.tring, 0.14);
  const dx = cursor.tx - cursor.x;
  const dy = cursor.ty - cursor.y;
  cursorDot.style.transform = `translate3d(${cursor.x}px, ${cursor.y}px, 0) translate(-50%, -50%) scale(${cursor.scale})`;
  // Ring lags more — leads the eye
  cursorRing!.style.transform = `translate3d(${cursor.x + dx * 0.35}px, ${cursor.y + dy * 0.35}px, 0) translate(-50%, -50%) scale(${1 + cursor.ring})`;
  cursorLabel!.style.transform = `translate3d(${cursor.x}px, ${cursor.y + 26}px, 0) translate(-50%, 0)`;
  rafCursor = requestAnimationFrame(tickCursor);
}

/** Attach hover labels to magnetic/interactive elements */
function bindCursorTargets(root: ParentNode = document): void {
  if (!hasPointer || REDUCED || !cursor) return;
  root.querySelectorAll<AnyEl>('[data-cursor-label]').forEach((node) => {
    node.addEventListener('pointerenter', () => {
      if (cursorLabel) cursorLabel.textContent = node.dataset.cursorLabel ?? '';
      setCursorState('hover');
    });
    node.addEventListener('pointerleave', () => {
      if (cursorLabel) cursorLabel.textContent = '';
      setCursorState('idle');
    });
  });
}

/** Magnetic attraction: element drifts toward the pointer within radius */
function makeMagnetic(el: AnyEl, strength = 0.35, radius = 90): void {
  if (!hasPointer || REDUCED) return;
  let raf = 0;
  let currentX = 0;
  let currentY = 0;
  const inner = el.querySelector<AnyEl>('[data-magnetic-inner]') ?? el;
  el.addEventListener('pointermove', (e) => {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > radius) {
      currentX = lerp(currentX, 0, 0.25);
      currentY = lerp(currentY, 0, 0.25);
    } else {
      currentX = lerp(currentX, dx * strength, 0.2);
      currentY = lerp(currentY, dy * strength, 0.2);
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      inner.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
    });
  });
  el.addEventListener('pointerleave', () => {
    const animate = () => {
      currentX = lerp(currentX, 0, 0.18);
      currentY = lerp(currentY, 0, 0.18);
      inner.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
      if (Math.abs(currentX) > 0.1 || Math.abs(currentY) > 0.1) raf = requestAnimationFrame(animate);
    };
    animate();
  });
}

/** Staggered entrance reveal for any [data-reveal] element */
interface RevealEntry {
  el: AnyEl;
  delay: number;
}
const revealObserver: IntersectionObserver | null = REDUCED
  ? null
  : new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as AnyEl;
            const delay = Number(el.dataset.revealDelay ?? '0');
            el.style.transitionDelay = `${delay}ms`;
            el.classList.add('isRevealed');
            revealObserver?.unobserve(el);
            window.setTimeout(() => {
              el.style.transitionDelay = '';
            }, delay + 800);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -8% 0px' }
    );

function observeReveals(root: ParentNode = document): void {
  if (REDUCED) {
    root.querySelectorAll<AnyEl>('[data-reveal]').forEach((el) => el.classList.add('isRevealed'));
    return;
  }
  root.querySelectorAll<AnyEl>('[data-reveal]:not(.isRevealed)').forEach((el) => {
    revealObserver?.observe(el);
  });
}

/** Stage parallax: title block and scrim react to pointer position */
function bindStageParallax(stage: AnyEl): void {
  if (REDUCED) return;
  const title = stage.querySelector<AnyEl>('.titleBlock');
  const scrim = stage.querySelector<AnyEl>('.stageScrim');
  const overlay = stage.querySelector<AnyEl>('.stageOverlay');
  let raf = 0;
  let px = 0;
  let py = 0;
  stage.addEventListener('pointermove', (e) => {
    const rect = stage.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    cancelAnimationFrame(raf);
    const animate = () => {
      px = lerp(px, nx, 0.08);
      py = lerp(py, ny, 0.08);
      if (title) title.style.transform = `translate3d(${px * -22}px, ${py * -14}px, 0)`;
      if (overlay) overlay.style.setProperty('--px', `${px.toFixed(4)}`);
      if (overlay) overlay.style.setProperty('--py', `${py.toFixed(4)}`);
      if (scrim) scrim.style.transform = `translate3d(${px * 10}px, ${py * 8}px, 0) scale(1.05)`;
      if (Math.abs(nx - px) > 0.001 || Math.abs(ny - py) > 0.001) raf = requestAnimationFrame(animate);
    };
    animate();
  });
}

/** One-time cinematic boot reveal sequence */
function playBootReveal(): void {
  if (REDUCED) return;
  const sequence = document.querySelectorAll<AnyEl>('[data-boot]');
  sequence.forEach((el, i) => {
    el.style.transitionDelay = `${i * 70 + 120}ms`;
    requestAnimationFrame(() => el.classList.add('isRevealed'));
    window.setTimeout(() => {
      el.style.transitionDelay = '';
    }, i * 70 + 900);
    void i;
  });
}

/** Re-bind dynamic content (called after main.ts re-renders) */
function refresh(root: ParentNode = document): void {
  bindCursorTargets(root);
  observeReveals(root);
  root.querySelectorAll<AnyEl>('[data-magnetic]').forEach((el) => makeMagnetic(el));
}

export function initMotion(): void {
  createCursor();
  const stage = document.querySelector<AnyEl>('.stage');
  if (stage) bindStageParallax(stage);
  refresh();
  playBootReveal();
}

export function refreshMotion(root?: ParentNode): void {
  refresh(root ?? document);
}

/** Public API for re-rendering after main.ts DOM updates */
(window as unknown as { __MS?: { refresh: typeof refreshMotion } }).__MS = { refresh: refreshMotion };

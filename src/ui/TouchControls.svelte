<script lang="ts">
  import { onMount } from 'svelte';
  import { hudStore } from '../state/hudStore.svelte';

  // Floating-origin thumb stick: the base appears wherever the thumb lands in the
  // lower-left play area and follows the thumb when it outruns the knob radius,
  // so movement never needs a fixed pad or an extreme thumb stretch.
  const RADIUS = 64; // knob travel in px (normalized output deadzone lives in InputManager)
  const BASE = 134; // visual base diameter in px
  const KNOB = 58;

  let touchCapable = $state(
    typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)),
  );
  let hasMoved = $state(false);
  let activePointerId = $state<number | null>(null);
  let originX = $state(0);
  let originY = $state(0);
  let knobX = $state(0);
  let knobY = $state(0);
  // Brief fade-out ghost so the stick visibly snaps home on release instead of vanishing.
  let ghost = $state<{ x: number; y: number; kx: number; ky: number } | null>(null);
  let ghostTimer: ReturnType<typeof setTimeout> | undefined;
  let wasFullDeflection = false;

  const active = $derived(activePointerId !== null);
  const rawLen = $derived(Math.hypot(knobX, knobY));
  // Visual magnitude mirrors InputManager's radial deadzone rescale (0.12 of full travel).
  const magnitude = $derived(Math.min(1, Math.max(0, (rawLen / RADIUS - 0.12) / 0.88)));
  const stemDeg = $derived((Math.atan2(knobY, knobX) * 180) / Math.PI);
  const showStem = $derived(active && rawLen > 10);

  function clampOrigin(x: number, y: number): { x: number; y: number } {
    const half = BASE / 2 + 6;
    const maxX = Math.max(half, window.innerWidth - half);
    const maxY = Math.max(half, window.innerHeight - half);
    return {
      x: Math.min(maxX, Math.max(half, x)),
      y: Math.min(maxY, Math.max(half, y)),
    };
  }

  function pushVector(): void {
    const len = Math.hypot(knobX, knobY);
    if (len < 0.001) {
      hudStore.setMoveVector(0, 0);
      return;
    }
    const mag = Math.min(1, len / RADIUS);
    hudStore.setMoveVector((knobX / len) * mag, (knobY / len) * mag);
  }

  function release(): void {
    if (activePointerId === null) return;
    activePointerId = null;
    ghost = { x: originX, y: originY, kx: knobX, ky: knobY };
    knobX = 0;
    knobY = 0;
    wasFullDeflection = false;
    hudStore.setMoveVector(0, 0);
    clearTimeout(ghostTimer);
    ghostTimer = setTimeout(() => {
      ghost = null;
    }, 180);
  }

  function onPointerDown(e: PointerEvent): void {
    if (activePointerId !== null) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') touchCapable = true;
    clearTimeout(ghostTimer);
    ghost = null;
    const clamped = clampOrigin(e.clientX, e.clientY);
    activePointerId = e.pointerId;
    originX = clamped.x;
    originY = clamped.y;
    knobX = 0;
    knobY = 0;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Pointer already gone; move/up handlers still release safely.
    }
    hudStore.setMoveVector(0, 0);
    if (navigator.vibrate) navigator.vibrate(6);
  }

  function onPointerMove(e: PointerEvent): void {
    if (e.pointerId !== activePointerId) return;
    let dx = e.clientX - originX;
    let dy = e.clientY - originY;
    let len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      // Recentering: the base chases the thumb at 55% of the overshoot so the
      // knob keeps analog range instead of pinning at full deflection.
      const excess = len - RADIUS;
      const clamped = clampOrigin(
        originX + (dx / len) * excess * 0.55,
        originY + (dy / len) * excess * 0.55,
      );
      originX = clamped.x;
      originY = clamped.y;
      dx = e.clientX - originX;
      dy = e.clientY - originY;
      len = Math.hypot(dx, dy);
    }
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    knobX = dx;
    knobY = dy;
    if (len > RADIUS * 0.18) hasMoved = true;
    const full = len >= RADIUS * 0.98;
    if (full && !wasFullDeflection && navigator.vibrate) navigator.vibrate(4);
    wasFullDeflection = full;
    pushVector();
  }

  function endPointer(e: PointerEvent): void {
    if (e.pointerId !== activePointerId) return;
    release();
  }

  onMount(() => {
    const onFirstTouch = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') touchCapable = true;
    };
    const onBlur = (): void => {
      release();
      hudStore.setMoveVector(0, 0);
    };
    window.addEventListener('pointerdown', onFirstTouch, { passive: true });
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);
    return () => {
      window.removeEventListener('pointerdown', onFirstTouch);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onBlur);
      clearTimeout(ghostTimer);
      hudStore.setMoveVector(0, 0);
    };
  });
</script>

<!-- Thumb zone: lower-left play area. Must re-enable pointer events — the App shell
     overlay is pointer-events-none so HUD buttons stay tappable above it. Width stops
     short of the right-thumb ability pads so a stick press never lands under a pad. -->
<div
  class="pointer-events-auto absolute bottom-0 left-0 h-[64%] w-[50%] touch-none select-none"
  style="-webkit-touch-callout: none"
  role="presentation"
  aria-hidden="true"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={endPointer}
  onpointercancel={endPointer}
  onlostpointercapture={endPointer}
></div>

{#if touchCapable && !active && !hasMoved}
  <!-- Resting hint where the left thumb naturally lands; gone for good after the first drag -->
  <div
    class="pointer-events-none absolute bottom-[calc(122px+max(env(safe-area-inset-bottom),0px))] left-[max(1.15rem,env(safe-area-inset-left))] flex flex-col items-center gap-1.5"
    aria-hidden="true"
  >
    <div class="stick-hint relative flex h-[104px] w-[104px] items-center justify-center rounded-full border border-sky-200/30 bg-white/[0.04] backdrop-blur-[2px]">
      <span class="absolute inset-0 rounded-full border border-sky-200/25"></span>
      <div class="flex h-12 w-12 items-center justify-center rounded-full border border-sky-300/50 bg-sky-300/15">
        <span class="h-2 w-2 rotate-45 bg-sky-200/80"></span>
      </div>
    </div>
    <span class="bg-black/50 px-2 py-0.5 text-[9px] font-bold tracking-[0.24em] text-zinc-200 uppercase">
      Drag to move
    </span>
  </div>
{/if}

{#snippet stick(gx: number, gy: number, kx: number, ky: number, ghosting: boolean)}
  <div
    class="pointer-events-none fixed z-[70] {ghosting ? 'stick-release' : ''}"
    style:left="{gx}px"
    style:top="{gy}px"
    aria-hidden="true"
  >
    <div
      class="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-white/[0.05] backdrop-blur-[2px]"
      style:width="{BASE}px"
      style:height="{BASE}px"
      style:border-color={magnitude > 0.04 ? 'rgba(125,211,252,0.8)' : 'rgba(255,255,255,0.3)'}
      style:box-shadow={magnitude > 0.92 ? '0 0 22px rgba(125,211,252,0.45)' : 'none'}
    >
      <!-- Magnitude ring: conic sweep fills as the thumb deflects -->
      <div
        class="absolute inset-0 rounded-full"
        style:background="conic-gradient(from -90deg, rgba(125,211,252,0.4) {magnitude * 360}deg, transparent 0deg)"
        style:mask="radial-gradient(circle, transparent 58px, black 59px)"
        style:-webkit-mask="radial-gradient(circle, transparent 58px, black 59px)"
      ></div>
      <div class="absolute h-[88px] w-[88px] rounded-full border border-dashed border-white/25"></div>
      <!-- Direction ticks (brighten toward thumb travel) -->
      <span
        class="absolute top-2 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45"
        style:background={ky < -RADIUS * 0.45 ? '#7dd3fc' : 'rgba(255,255,255,0.35)'}
      ></span>
      <span
        class="absolute bottom-2 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45"
        style:background={ky > RADIUS * 0.45 ? '#7dd3fc' : 'rgba(255,255,255,0.35)'}
      ></span>
      <span
        class="absolute top-1/2 left-2 h-2 w-2 -translate-y-1/2 rotate-45"
        style:background={kx < -RADIUS * 0.45 ? '#7dd3fc' : 'rgba(255,255,255,0.35)'}
      ></span>
      <span
        class="absolute top-1/2 right-2 h-2 w-2 -translate-y-1/2 rotate-45"
        style:background={kx > RADIUS * 0.45 ? '#7dd3fc' : 'rgba(255,255,255,0.35)'}
      ></span>
      {#if showStem && !ghosting}
        <!-- Direction stem from base center to knob -->
        <div
          class="absolute top-1/2 left-1/2 h-[3px] origin-left rounded-full bg-gradient-to-r from-sky-300/70 to-sky-200/10"
          style:width="{Math.hypot(kx, ky)}px"
          style:transform="rotate({stemDeg}deg)"
        ></div>
      {/if}
      <div
        class="absolute top-1/2 left-1/2 flex items-center justify-center rounded-full border shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
        style:width="{KNOB}px"
        style:height="{KNOB}px"
        style:transform="translate(calc(-50% + {kx}px), calc(-50% + {ky}px))"
        style:border-color={magnitude > 0.92 ? '#7dd3fc' : 'rgba(255,255,255,0.5)'}
        style:background={magnitude > 0.04
          ? 'radial-gradient(circle at 35% 30%, rgba(125,211,252,0.6), rgba(9,12,18,0.92) 70%)'
          : 'rgba(9,12,18,0.88)'}
      >
        <span class="h-2 w-2 rotate-45 bg-white/85"></span>
      </div>
    </div>
  </div>
{/snippet}

{#if active}
  {@render stick(originX, originY, knobX, knobY, false)}
{:else if ghost}
  {@render stick(ghost.x, ghost.y, ghost.kx, ghost.ky, true)}
{/if}

<style>
  @media (prefers-reduced-motion: no-preference) {
    .stick-hint {
      animation: stick-hint-pulse 2.2s ease-out infinite;
    }
    @keyframes stick-hint-pulse {
      0% {
        transform: scale(1);
        opacity: 0.85;
      }
      55% {
        transform: scale(1.06);
        opacity: 0.55;
      }
      100% {
        transform: scale(1);
        opacity: 0.85;
      }
    }
    .stick-release {
      animation: stick-release 180ms ease-out both;
    }
    @keyframes stick-release {
      from {
        opacity: 1;
      }
      to {
        opacity: 0;
        transform: scale(0.94);
      }
    }
  }
</style>

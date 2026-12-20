<script lang="ts">
  import { onMount } from 'svelte';
  import { hudStore } from '../state/hudStore.svelte';

  // Floating-origin thumb stick: the base appears wherever the thumb lands in the
  // lower-left play area, so movement never needs a fixed pad or target precision.
  const RADIUS = 56;
  const DEADZONE = 0.12;

  let touchEnabled = $state(
    typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.innerWidth < 1024)),
  );
  let activePointerId = $state<number | null>(null);
  let originX = $state(0);
  let originY = $state(0);
  let knobX = $state(0);
  let knobY = $state(0);

  const active = $derived(activePointerId !== null);
  const magnitude = $derived(Math.min(1, Math.hypot(knobX, knobY) / RADIUS));

  function pushVector(): void {
    const len = Math.hypot(knobX, knobY);
    if (len < RADIUS * DEADZONE || len < 0.001) {
      hudStore.setMoveVector(0, 0);
      return;
    }
    const mag = Math.min(1, len / RADIUS);
    hudStore.setMoveVector((knobX / len) * mag, (knobY / len) * mag);
  }

  function release(): void {
    activePointerId = null;
    knobX = 0;
    knobY = 0;
    hudStore.setMoveVector(0, 0);
  }

  function onPointerDown(e: PointerEvent): void {
    if (activePointerId !== null) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') touchEnabled = true;
    activePointerId = e.pointerId;
    originX = e.clientX;
    originY = e.clientY;
    knobX = 0;
    knobY = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    hudStore.setMoveVector(0, 0);
    if (navigator.vibrate) navigator.vibrate(6);
  }

  function onPointerMove(e: PointerEvent): void {
    if (e.pointerId !== activePointerId) return;
    let dx = e.clientX - originX;
    let dy = e.clientY - originY;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    knobX = dx;
    knobY = dy;
    pushVector();
  }

  function onPointerUp(e: PointerEvent): void {
    if (e.pointerId !== activePointerId) return;
    release();
  }

  onMount(() => {
    const onFirstTouch = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') touchEnabled = true;
    };
    window.addEventListener('pointerdown', onFirstTouch, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstTouch);
      hudStore.setMoveVector(0, 0);
    };
  });
</script>

<!-- Thumb zone: lower-left play area. HUD buttons sit above this layer and keep their taps. -->
<div
  class="absolute bottom-0 left-0 h-[58%] w-[58%] touch-none"
  role="presentation"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
></div>

{#if touchEnabled && !active}
  <!-- Resting hint where the left thumb naturally lands -->
  <div
    class="pointer-events-none absolute bottom-[calc(104px+max(env(safe-area-inset-bottom),0px))] left-[max(1.1rem,env(safe-area-inset-left))] flex flex-col items-center gap-1.5 opacity-70"
    aria-hidden="true"
  >
    <div
      class="flex h-[104px] w-[104px] items-center justify-center rounded-full border border-white/22 bg-white/[0.04] backdrop-blur-[2px]"
    >
      <div class="h-12 w-12 rounded-full border border-sky-300/50 bg-sky-300/15"></div>
    </div>
    <span
      class="bg-black/45 px-2 py-0.5 text-[9px] font-bold tracking-[0.24em] text-zinc-300 uppercase"
    >
      Drag to move
    </span>
  </div>
{/if}

{#if active}
  <!-- Floating stick base + knob following the thumb -->
  <div
    class="pointer-events-none fixed z-[60]"
    style:left="{originX}px"
    style:top="{originY}px"
    aria-hidden="true"
  >
    <div
      class="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-white/[0.05] backdrop-blur-[2px] transition-[border-color] duration-100"
      style:width="{RADIUS * 2}px"
      style:height="{RADIUS * 2}px"
      style:border-color={magnitude > DEADZONE ? 'rgba(125,211,252,0.75)' : 'rgba(255,255,255,0.28)'}
    >
      <div class="absolute h-[42px] w-[42px] rounded-full border border-dashed border-white/25"></div>
      <!-- Direction ticks -->
      <span class="absolute top-1.5 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-white/35"></span>
      <span class="absolute bottom-1.5 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-white/35"></span>
      <span class="absolute top-1/2 left-1.5 h-2 w-2 -translate-y-1/2 rotate-45 bg-white/35"></span>
      <span class="absolute top-1/2 right-1.5 h-2 w-2 -translate-y-1/2 rotate-45 bg-white/35"></span>
      <div
        class="flex items-center justify-center rounded-full border shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
        style:width="52px"
        style:height="52px"
        style:transform="translate({knobX}px, {knobY}px)"
        style:border-color={magnitude > 0.92 ? '#7dd3fc' : 'rgba(255,255,255,0.45)'}
        style:background={magnitude > DEADZONE
          ? 'radial-gradient(circle at 35% 30%, rgba(125,211,252,0.55), rgba(9,12,18,0.9) 70%)'
          : 'rgba(9,12,18,0.85)'}
      >
        <span class="h-2 w-2 rotate-45 bg-white/80"></span>
      </div>
    </div>
  </div>
{/if}

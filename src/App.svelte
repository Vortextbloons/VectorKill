<script lang="ts">
  import { BloomFilter, RGBSplitFilter, ShockwaveFilter } from 'pixi-filters';
  import { Application } from 'pixi.js';
  import { MousePointerClick } from '@lucide/svelte';

  // Reference the imports so bundlers keep (and type-check) the Pixi entries.
  const pixiStack = [Application, BloomFilter, ShockwaveFilter, RGBSplitFilter] as const;

  let clicks = $state(0);
</script>

<main class="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-950 text-zinc-100">
  <p class="text-sm tracking-widest text-zinc-400 uppercase">VectorKill stack shell</p>
  <h1 class="text-3xl font-bold">Toolchain wired — no game yet</h1>
  <p class="text-zinc-400">
    Pixi entries linked: {pixiStack.length} · Svelte runes test below
  </p>
  <button
    type="button"
    class="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-zinc-950 transition hover:bg-emerald-400"
    onclick={() => clicks++}
  >
    <MousePointerClick size={18} />
    Clicked {clicks} {clicks === 1 ? 'time' : 'times'}
  </button>
</main>

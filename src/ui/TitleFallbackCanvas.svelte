<script lang="ts">
  import { onMount } from 'svelte';
  import { mountTitleFallback } from '../render/TitleFallbackRenderer';

  let canvasEl: HTMLCanvasElement | undefined = $state();

  onMount(() => {
    const canvas = canvasEl;
    if (!canvas) return;
    const renderer = mountTitleFallback(canvas);
    return () => renderer?.destroy();
  });
</script>

<canvas bind:this={canvasEl} class="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true"></canvas>

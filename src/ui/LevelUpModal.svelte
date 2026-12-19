<script lang="ts">
  import { Crown, Sparkles, SlidersHorizontal } from '@lucide/svelte';
  import { hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);
  let inputReady = $state(false);

  $effect(() => {
    // Re-arm the 250ms visual click guard whenever choices open
    const _len = hud.pendingChoices.length;
    inputReady = false;
    const t = setTimeout(() => {
      inputReady = true;
    }, 250);
    return () => clearTimeout(t);
  });
</script>

<div class="pointer-events-auto absolute inset-0 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-sm">
  <div class="w-full max-w-4xl">
    <!-- Header -->
    <div class="mb-6 text-center">
      {#if hud.isMutationChest}
        <div class="inline-flex items-center gap-2 rounded-full border border-amber-400/45 bg-amber-500/15 px-3.5 py-1 text-xs font-black tracking-[0.22em] text-amber-300 uppercase">
          <Crown size={14} />
          Elite Mutation Chest
        </div>
        <h2 class="mt-2.5 text-3xl font-black tracking-tight text-white sm:text-4xl">
          Mutate Kinetic Slash
        </h2>
      {:else}
        <div class="inline-flex items-center gap-2 rounded-full border border-sky-400/45 bg-sky-500/15 px-3.5 py-1 text-xs font-black tracking-[0.22em] text-sky-300 uppercase">
          <Sparkles size={14} />
          Level {hud.level} Reached
        </div>
        <h2 class="mt-2.5 text-3xl font-black tracking-tight text-white sm:text-4xl">
          Choose an Upgrade
        </h2>
      {/if}
      <p class="mt-1 text-xs font-medium text-zinc-400">
        Click a card or press <kbd class="rounded bg-white/10 px-1.5 py-0.5 text-zinc-200">1</kbd>
        <kbd class="rounded bg-white/10 px-1.5 py-0.5 text-zinc-200">2</kbd>
        <kbd class="rounded bg-white/10 px-1.5 py-0.5 text-zinc-200">3</kbd>
      </p>
    </div>

    <!-- 3 Cards Grid -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
      {#each hud.pendingChoices as choice, idx (choice.id)}
        <button
          type="button"
          disabled={!inputReady}
          class="group relative flex cursor-pointer flex-col justify-between rounded-2xl border bg-zinc-900/92 p-5 text-left shadow-xl transition duration-150 hover:-translate-y-1 hover:bg-zinc-800/95 disabled:cursor-wait disabled:opacity-80"
          style:border-color={`${choice.accentColor}66`}
          onclick={() => hudStore.pickUpgrade(choice.id)}
        >
          <div>
            <div class="flex items-center justify-between">
              <span
                class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-widest uppercase"
                style:background-color={`${choice.accentColor}22`}
                style:color={choice.accentColor}
              >
                {#if choice.isMutation}
                  <Sparkles size={11} />
                  Mutation
                {:else}
                  <SlidersHorizontal size={11} />
                  Stat Tuner
                {/if}
              </span>
              <span class="rounded-md bg-white/10 px-2 py-0.5 text-xs font-black text-zinc-200 tabular-nums">
                {idx + 1}
              </span>
            </div>

            <h3 class="mt-4 text-xl font-black tracking-tight text-white transition group-hover:text-sky-200">
              {choice.name}
            </h3>

            <p class="mt-2 text-sm leading-relaxed text-zinc-300">
              {choice.description}
            </p>
          </div>

          <div class="mt-6 flex items-center justify-between border-t border-white/10 pt-3">
            <div class="flex flex-wrap gap-1.5">
              {#each choice.tags as tag}
                <span class="rounded bg-white/6 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  {tag}
                </span>
              {/each}
            </div>
            <span class="text-xs font-bold text-zinc-400 tabular-nums">
              {choice.stacks === 0 ? 'NEW' : `${choice.stacks}/${choice.maxStacks} → ${choice.stacks + 1}`}
            </span>
          </div>
        </button>
      {/each}
    </div>
  </div>
</div>

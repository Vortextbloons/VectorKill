<script lang="ts">
  import { Check, Lock, Sparkles, User, X } from '@lucide/svelte';
  import { hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);
</script>

<div class="pointer-events-auto vk-scrim vk-fade-in absolute inset-0 flex items-center justify-center p-5 backdrop-blur-md">
  <div class="vk-modal-in w-full max-w-5xl border border-white/12 bg-[#0a0d14]/96 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.85)] sm:p-8">
    <!-- Header -->
    <div class="mb-7 flex items-end justify-between border-b border-white/12 pb-5">
      <div class="flex items-stretch gap-4">
        <div class="w-1.5" style:background-color={hud.passiveAccentHex}></div>
        <div>
          <div class="text-[11px] font-bold tracking-[0.28em] text-zinc-400 uppercase">
            {hud.characterName} · Skill Tree
          </div>
          <h2 class="mt-1 text-3xl font-black tracking-tight text-white uppercase sm:text-4xl">
            {hud.skillTreeName}
          </h2>
        </div>
      </div>

      <div class="flex items-center gap-2.5">
        <button
          type="button"
          onclick={() => hudStore.toggleCharacterSheet()}
          class="vk-chamfer-sm flex cursor-pointer items-center gap-1.5 border border-white/14 bg-black/40 px-3.5 py-2 text-[11px] font-black tracking-[0.18em] text-zinc-300 uppercase transition hover:border-white/35 hover:text-white"
        >
          <User size={13} />
          <span>Sheet</span>
          <span class="border border-white/20 bg-black/40 px-1 font-mono text-[9px] text-zinc-300">C</span>
        </button>

        <div class="vk-chamfer-sm flex items-center gap-2 border border-amber-400/45 bg-amber-950/50 px-4 py-2">
          <Sparkles size={15} class="text-amber-300" />
          <span class="font-mono text-lg font-black text-amber-200 tabular-nums">{hud.skillPoints}</span>
          <span class="text-[10px] font-bold tracking-[0.2em] text-amber-300/90 uppercase">
            {hud.skillPoints === 1 ? 'Point' : 'Points'}
          </span>
        </div>

        <button
          type="button"
          class="vk-chamfer-sm flex h-10 w-10 cursor-pointer items-center justify-center border border-white/15 bg-white/5 text-zinc-300 transition hover:border-white/40 hover:text-white"
          onclick={() => hudStore.toggleSkillTree()}
          aria-label="Close skill tree"
        >
          <X size={18} />
        </button>
      </div>
    </div>

    <!-- 3 Character Branches x 3 Tiers -->
    <div class="grid grid-cols-1 gap-5 md:grid-cols-3">
      {#each hud.skillBranches as branch (branch.id)}
        <div class="vk-chamfer-sm border border-white/10 bg-[#0d111a] p-4">
          <div class="mb-4 flex items-center justify-between border-b border-white/10 pb-2.5">
            <span class="text-[11px] font-black tracking-[0.22em] uppercase" style:color={branch.accentHex}>
              {branch.name}
            </span>
          </div>

          <div class="flex flex-col">
            {#each branch.nodes as node, idx (node.id)}
              {#if idx > 0}
                <div class="mx-auto h-5 w-[2px]" style:background-color={node.unlocked || node.canUnlock ? branch.accentHex : 'rgba(255,255,255,0.12)'}></div>
              {/if}

              <button
                type="button"
                disabled={!node.canUnlock}
                onclick={() => hudStore.unlockSkill(node.id)}
                class="vk-chamfer-sm group relative flex flex-col gap-1.5 border p-3.5 text-left transition duration-150 {node.unlocked
                  ? 'border-white/35 bg-white/8'
                  : node.canUnlock
                    ? 'cursor-pointer border-amber-300/60 bg-amber-500/8 hover:-translate-y-0.5 hover:border-amber-200 hover:bg-amber-500/14'
                    : 'cursor-not-allowed border-white/8 bg-black/35 opacity-60'}"
                style:border-left-width="3px"
                style:border-left-color={node.unlocked ? branch.accentHex : node.canUnlock ? '#fbbf24' : 'rgba(255,255,255,0.15)'}
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    {#if node.isKeystone}
                      <span
                        class="inline-block h-2.5 w-2.5 rotate-45"
                        style:background-color={node.unlocked ? branch.accentHex : '#fbbf24'}
                      ></span>
                    {/if}
                    <span class="text-sm font-black tracking-tight text-white">
                      {node.name}
                    </span>
                  </div>

                  {#if node.unlocked}
                    <Check size={15} style="color: {branch.accentHex}" />
                  {:else if node.canUnlock}
                    <span class="font-mono text-[10px] font-black tracking-wider text-amber-300 uppercase">Unlock</span>
                  {:else}
                    <Lock size={13} class="text-zinc-500" />
                  {/if}
                </div>

                <p class="text-xs leading-relaxed text-zinc-300">
                  {node.description}
                </p>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>

    <div class="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-[10px] font-semibold tracking-[0.22em] text-zinc-400 uppercase">
      <span>Earn 1 Skill Point every 2 levels &amp; every Elite kill</span>
      <span class="flex items-center gap-2">
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">T</span>
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">ESC</span>
        Resume
      </span>
    </div>
  </div>
</div>

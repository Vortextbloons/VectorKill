<script lang="ts">
  import { Shield, Sparkles, Swords, User, X, Zap } from '@lucide/svelte';
  import { RARITY_COLORS } from '../data/items';
  import { guaranteedCritTier } from '../data/weaponStats';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import CharacterPortrait from './CharacterPortrait.svelte';
  import SkillTreeGraph from './SkillTreeGraph.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';
  import { getPassiveHudSpec, getPassiveStateLabel, getPassiveValueLabel } from '../data/passiveHud';

  const hud = $derived(hudStore.state);
  const passiveSpec = $derived(getPassiveHudSpec(hud.passiveId));
  const passiveStateLabel = $derived(
    getPassiveStateLabel(
      passiveSpec,
      hud.passiveOverdrive,
      hud.passiveOverdriveSeconds,
      hud.momentum,
      hud.passiveTrend,
    ),
  );
  const passiveValueLabel = $derived(
    getPassiveValueLabel(hud.passiveOverdrive, hud.passiveOverdriveSeconds, hud.momentum),
  );
  let filter = $state<'all' | 'items' | 'mutations' | 'skills'>('all');

  const rarityRank: Record<string, number> = { legendary: 0, rare: 1, common: 2 };
  const sortedItems = $derived(
    [...hud.activeItems].sort(
      (a, b) => (rarityRank[a.rarity ?? 'common'] ?? 9) - (rarityRank[b.rarity ?? 'common'] ?? 9),
    ),
  );
  const unlockedSkills = $derived(
    hud.skillBranches.flatMap((b) =>
      b.nodes.filter((n) => n.unlocked).map((n) => ({ ...n, branchName: b.name })),
    ),
  );
  const hpPct = $derived(Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)));
  const momPct = $derived(Math.round(hud.momentum * 100));
  const critGuaranteedTier = $derived(guaranteedCritTier(hud.stats.critChance));
  const critRemainderPct = $derived(Math.round((hud.stats.critChance - critGuaranteedTier) * 100));
  const critTierTwoMult = $derived((1 + 2 * (hud.stats.critMultiplier - 1)).toFixed(2));
</script>

<div class="pointer-events-auto vk-scrim vk-fade-in vk-gutter absolute inset-0 flex items-center justify-center backdrop-blur-md">
  <div class="vk-modal-in flex max-h-[94dvh] w-full max-w-[1440px] flex-col overflow-hidden border border-white/14 bg-[#0a0d14]/96 shadow-[0_24px_80px_rgba(0,0,0,0.88)]">
    <!-- Top Header & Sheet / Skill Tree Switcher -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 px-4 py-3 sm:gap-4 sm:px-6 sm:py-4">
      <div class="flex items-center gap-3 sm:gap-4">
        <div
          class="vk-chamfer-sm flex h-11 w-11 items-center justify-center border bg-black/50 sm:h-14 sm:w-14"
          style:border-color={`${hud.passiveAccentHex}66`}
        >
          <CharacterPortrait characterId={hud.characterId} size={48} class="h-full w-full" loadout={hud.loadout} />
        </div>
        <div>
          <div class="flex items-center gap-2 font-mono text-[10px] font-bold tracking-[0.26em] text-zinc-400 uppercase">
            <span>Level {hud.level}</span>
            <span class="text-zinc-600">·</span>
            <span style:color={hud.passiveAccentHex}>{hud.weaponName}</span>
            <span class="text-zinc-600">·</span>
            <span>{formatRunTime(hud.elapsedSeconds)}</span>
          </div>
          <h2 class="text-2xl font-black tracking-tight text-white uppercase sm:text-3xl">
            {hud.characterName}
          </h2>
        </div>
      </div>

      <div class="flex items-center gap-2.5">
        <button
          type="button"
          class="vk-chamfer-sm flex min-h-11 cursor-pointer items-center gap-1.5 border border-white/35 bg-white/10 px-3.5 py-2 text-[11px] font-black tracking-[0.18em] text-white uppercase"
        >
          <User size={13} />
          <span>Sheet</span>
          <span class="vk-no-touch border border-white/20 bg-black/40 px-1 font-mono text-[9px] text-zinc-300">C</span>
        </button>

        <button
          type="button"
          onclick={() => hudStore.toggleSkillTree()}
          class="vk-chamfer-sm flex min-h-11 cursor-pointer items-center gap-1.5 border px-3.5 py-2 text-[11px] font-black tracking-[0.18em] uppercase transition {hud.skillPoints > 0
            ? 'border-amber-300/75 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
            : 'border-white/14 bg-black/40 text-zinc-300 hover:border-white/35 hover:text-white'}"
        >
          <Sparkles size={13} />
          <span>Skill tree {hud.skillPoints > 0 ? `(${hud.skillPoints})` : ''}</span>
          <span class="vk-no-touch border border-white/20 bg-black/40 px-1 font-mono text-[9px] text-zinc-300">T</span>
        </button>

        <button
          type="button"
          onclick={() => hudStore.toggleCharacterSheet()}
          class="vk-chamfer-sm flex h-11 w-11 cursor-pointer items-center justify-center border border-white/15 bg-white/5 text-zinc-300 transition hover:border-white/40 hover:text-white"
          aria-label="Close character screen"
        >
          <X size={17} />
        </button>
      </div>
    </div>

    <!-- Body Grid: Left Live Stats Column | Right Equipped Loadout -->
    <div class="vk-scroll grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[360px_1fr] lg:overflow-hidden">
      <!-- Left: Computed Stats & Abilities -->
      <div class="space-y-5 border-b border-white/10 bg-[#0d111a]/75 p-4 sm:p-5 lg:overflow-y-auto lg:border-r lg:border-b-0">
        <!-- Vitals & Passive -->
        <div class="space-y-2.5">
          <div>
            <div class="flex justify-between text-[10px] font-bold tracking-[0.2em] uppercase">
              <span class="text-zinc-400">Health</span>
              <span class="font-mono text-white tabular-nums">{hud.hp} / {hud.maxHp}</span>
            </div>
            <div class="mt-1 h-2 overflow-hidden bg-zinc-900">
              <div class="h-full bg-emerald-400" style:width={`${hpPct}%`}></div>
            </div>
          </div>

          {#if hud.shieldMax > 0}
            <div>
              <div class="flex justify-between text-[10px] font-bold tracking-[0.2em] text-teal-200 uppercase">
                <span>{hud.characterId === 'raigo' ? 'Blast Shield' : 'Ward'}</span>
                <span class="font-mono tabular-nums">{Math.ceil(hud.shieldHp)} / {hud.shieldMax}</span>
              </div>
              <div class="mt-1 h-1.5 overflow-hidden bg-teal-950">
                <div class="h-full bg-teal-300" style:width={100 * hud.shieldHp / hud.shieldMax + '%'}></div>
              </div>
            </div>
          {/if}

          <div>
            <div class="flex justify-between gap-2 text-[10px] font-bold tracking-[0.2em] uppercase">
              <span class="min-w-0 truncate" style:color={hud.passiveAccentHex}>
                {hud.passiveOverdrive ? hud.passiveActiveTitle : hud.passiveName}
                <span class="text-zinc-400"> · {passiveStateLabel}</span>
              </span>
              <span class="shrink-0 font-mono text-zinc-200 tabular-nums">{passiveValueLabel}</span>
            </div>
            <div class="mt-1 h-1.5 overflow-hidden bg-zinc-900">
              <div
                class="h-full transition-[width] duration-150"
                style:width={`${momPct}%`}
                style:background-color={hud.passiveAccentHex}
                style:box-shadow={hud.passiveOverdrive ? `0 0 8px ${hud.passiveAccentHex}` : undefined}
              ></div>
            </div>
            <p class="mt-1.5 text-[10px] leading-snug text-zinc-400">{passiveSpec.tip}</p>
            {#if hud.buffs.length > 0}
              <div class="mt-2 flex flex-wrap gap-1">
                {#each hud.buffs as buff (buff.id)}
                  <span
                    class="border bg-black/30 px-1.5 py-0.5 font-mono text-[9px] font-bold tabular-nums"
                    style:border-color={`${buff.accentHex}66`}
                    style:color={buff.accentHex}
                  >
                    {buff.name}{buff.secondsLeft !== null ? ` ${buff.secondsLeft.toFixed(1)}s` : ' · Ready'}
                  </span>
                {/each}
              </div>
            {/if}
          </div>
        </div>

        <!-- Offense Stats -->
        <div class="border-t border-white/10 pt-4">
          <div class="mb-2.5 flex items-center gap-2 text-[10px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
            <Swords size={12} class="text-red-400" />
            <span>Offense</span>
          </div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-[11px] tabular-nums sm:gap-x-4">
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Damage</span>
              <span class="font-bold text-white">{hud.stats.damage}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Damage per second</span>
              <span class="font-bold text-amber-300">{hud.stats.dpsEstimate}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Attacks per second</span>
              <span class="font-bold text-white">{hud.stats.attackRate.toFixed(2)}/s</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Critical-hit chance</span>
              <span class="font-bold text-sky-300">{Math.round(hud.stats.critChance * 100)}%</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Critical-hit damage</span>
              <span class="font-bold text-white">{hud.stats.critMultiplier.toFixed(2)}×</span>
            </div>
            {#if hud.stats.critChance >= 1}
              <div class="col-span-2 border-b border-white/6 pb-1 text-[10px] leading-snug text-zinc-500">
                <span class="font-bold text-amber-300">Tier {critGuaranteedTier} critical hits guaranteed</span>
                {#if critRemainderPct > 0}
                  · {critRemainderPct}% chance at Tier {critGuaranteedTier + 1}
                {/if}
                . Each higher tier hits harder and has no cap. Tier 2 deals {critTierTwoMult}× damage at your critical-hit damage.
              </div>
            {/if}
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Attacks at once</span>
              <span class="font-bold text-white">{hud.stats.projectileCount}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Enemies pierced</span>
              <span class="font-bold text-white">{hud.stats.pierce}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Attack size</span>
              <span class="font-bold text-white">{Math.round(hud.stats.area * 100)}%</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">How far attacks reach</span>
              <span class="font-bold text-white">{hud.stats.range < 350 ? 'Short' : hud.stats.range < 550 ? 'Medium' : 'Long'}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">How fast attacks fly</span>
              <span class="font-bold text-white">{hud.stats.projectileSpeed < 700 ? 'Slow' : hud.stats.projectileSpeed < 950 ? 'Medium' : 'Fast'}</span>
            </div>
          </div>
        </div>

        <!-- Defense & Utility -->
        <div class="border-t border-white/10 pt-4">
          <div class="mb-2.5 flex items-center gap-2 text-[10px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
            <Shield size={12} class="text-sky-400" />
            <span>Defense and utility</span>
          </div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-[11px] tabular-nums sm:gap-x-4">
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Damage reduction</span>
              <span class="font-bold text-emerald-300">{Math.round(hud.stats.damageReduction * 100)}%</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Displacement resist</span>
              <span class="font-bold text-emerald-300">{Math.round(hud.stats.displacementResist * 100)}%</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Move speed</span>
              <span class="font-bold text-white">{hud.stats.moveSpeed}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Experience gem pull</span>
              <span class="font-bold text-white">{hud.stats.magnetRadius < 180 ? 'Small' : hud.stats.magnetRadius < 320 ? 'Medium' : 'Large'}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Ability recharge time</span>
              <span class="font-bold text-white">{Math.round(hud.stats.abilityCooldownMult * 100)}%</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Pushback</span>
              <span class="font-bold text-white">{hud.stats.knockbackXY}</span>
            </div>
            <div class="flex justify-between border-b border-white/6 pb-1">
              <span class="min-w-0 truncate text-zinc-500">Launch height</span>
              <span class="font-bold text-white">{hud.stats.knockbackZ}</span>
            </div>
          </div>

          {#if hud.stats.hasPhoenix}
            <div class="mt-2.5 flex items-center justify-between border border-amber-400/35 bg-amber-950/35 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase">
              <span class="text-amber-300">Phoenix Ember</span>
              <span class="font-mono text-amber-200 tabular-nums">
                {hud.stats.phoenixCooldown > 0 ? `${Math.ceil(hud.stats.phoenixCooldown)} kills until it comes back` : 'Ready'}
              </span>
            </div>
          {/if}
        </div>

        <!-- Active Abilities -->
        <div class="border-t border-white/10 pt-4">
          <div class="mb-2.5 flex items-center gap-2 text-[10px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
            <Zap size={12} class="text-amber-300" />
            <span>Abilities</span>
          </div>
          <div class="space-y-2">
            {#each hud.abilities as ab (ab.id)}
              <div
                class="border border-white/10 bg-black/40 p-2.5"
                style:border-left-width="3px"
                style:border-left-color={ab.accentHex}
              >
                <div class="flex items-center justify-between text-[11px]">
                  <span class="font-black text-white uppercase">{ab.name}</span>
                  <span class="font-mono text-[10px] text-zinc-300 tabular-nums">
                    {ab.keyLabel} · {ab.cooldownMax.toFixed(1)}s · {ab.charges}/{ab.maxCharges}
                  </span>
                </div>
                <p class="mt-1 text-[11px] leading-snug text-zinc-400">{ab.description}</p>
              </div>
            {/each}
          </div>
        </div>

        <!-- Run Stats -->
        <div class="grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center font-mono tabular-nums">
          <div class="bg-black/35 py-2">
            <div class="text-[9px] font-bold text-zinc-500 uppercase">Kills</div>
            <div class="text-base font-black text-white">{hud.kills}</div>
          </div>
          <div class="bg-black/35 py-2">
            <div class="text-[9px] font-bold text-zinc-500 uppercase">Elites</div>
            <div class="text-base font-black text-amber-300">{hud.eliteKills}</div>
          </div>
          <div class="bg-black/35 py-2">
            <div class="text-[9px] font-bold text-zinc-500 uppercase">Damage</div>
            <div class="text-base font-black text-sky-300">{hud.damageDealt.toLocaleString()}</div>
          </div>
        </div>
      </div>

      <!-- Right: Filterable Equipped Items / Mutations / Skills -->
      <div class="flex min-h-0 flex-col p-4 sm:p-5 lg:overflow-hidden">
        <div class="sticky top-0 z-10 -mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0a0d14]/97 px-4 pt-1 pb-3 backdrop-blur-md sm:-mx-5 sm:px-5 lg:static lg:mx-0 lg:mb-4 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none">
          <div class="vk-scroll -mx-1 flex max-w-full items-center gap-1.5 overflow-x-auto px-1 pb-0.5">
            {#each [
              { id: 'all', label: 'All' },
              { id: 'items', label: `Items (${hud.activeItems.length})` },
              { id: 'mutations', label: `Mutations (${hud.activeMutations.length})` },
              { id: 'skills', label: `Skills (${unlockedSkills.length})` },
            ] as tab (tab.id)}
              <button
                type="button"
                onclick={() => (filter = tab.id as typeof filter)}
                class="vk-chamfer-sm vk-tap shrink-0 cursor-pointer border px-3 py-1.5 text-[10px] font-black tracking-[0.18em] whitespace-nowrap uppercase transition {filter === tab.id
                  ? 'border-white/35 bg-white/12 text-white'
                  : 'border-white/10 bg-black/30 text-zinc-400 hover:border-white/25 hover:text-zinc-200'}"
              >
                {tab.label}
              </button>
            {/each}
          </div>

          <span class="font-mono text-[10px] text-amber-300 tabular-nums">
            Next Chest: {hud.kills}/{hud.nextChestKills} KO
          </span>
        </div>

        <div class="space-y-6 lg:flex-1 lg:overflow-y-auto lg:pr-1">
          <!-- Resonance combos: visible in-world rings + sheet explanation -->
          {#if hud.activeSynergies.length > 0 && (filter === 'all' || filter === 'mutations')}
            <section>
              <div class="mb-2.5 text-[10px] font-bold tracking-[0.24em] text-fuchsia-300 uppercase">
                Resonances ({hud.activeSynergies.length})
              </div>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {#each hud.activeSynergies as syn (syn.id)}
                  <div
                    class="vk-chamfer-sm border p-3"
                    style:border-color={`${syn.accentA}55`}
                    style:background={`linear-gradient(135deg, ${syn.accentA}16, #10141f 55%, ${syn.accentB}16)`}
                  >
                    <div class="flex items-center gap-2">
                      <span class="inline-block h-2.5 w-2.5 rotate-45" style:background={syn.accentA}></span>
                      <span class="text-xs font-black text-white">{syn.name}</span>
                      <span class="ml-auto inline-block h-2.5 w-2.5 rotate-45" style:background={syn.accentB}></span>
                    </div>
                    <p class="mt-1 text-[11px] leading-snug text-zinc-300">{syn.description}</p>
                  </div>
                {/each}
              </div>
            </section>
          {/if}

          <!-- Mutations Section -->
          {#if filter === 'all' || filter === 'mutations'}
            <section>
              <div class="mb-2.5 text-[10px] font-bold tracking-[0.24em] text-red-400 uppercase">
                Weapon mutations ({hud.activeMutations.length})
              </div>
              {#if hud.activeMutations.length === 0}
                <div class="border border-dashed border-white/12 bg-black/25 px-4 py-4 text-xs text-zinc-400">
                  No mutations yet. Level up to transform <strong class="text-zinc-200">{hud.weaponName}</strong>.
                </div>
              {:else}
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  {#each hud.activeMutations as m (m.id)}
                    <div
                      class="vk-chamfer-sm flex items-start gap-3 border border-white/10 bg-[#10141f]/90 p-3"
                      style:border-left-width="3px"
                      style:border-left-color={m.accentColor}
                    >
                      <div
                        class="flex h-11 w-11 shrink-0 items-center justify-center border bg-black/50"
                        style:border-color={`${m.accentColor}60`}
                      >
                        <UpgradeIcon id={m.id} size={26} color={m.accentColor} />
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-2">
                          <span class="truncate text-xs font-black text-white">{m.name}</span>
                          <span class="font-mono text-[10px] font-bold tabular-nums" style:color={m.accentColor}>
                            {m.infinite ? `Rank ${m.stacks} ∞` : `Rank ${m.stacks}/${m.maxStacks}`}
                          </span>
                        </div>
                        <p class="mt-1 text-xs leading-snug text-zinc-300">{m.description}</p>
                      </div>
                    </div>
                  {/each}
                </div>
              {/if}
            </section>
          {/if}

          <!-- Items Section -->
          {#if filter === 'all' || filter === 'items'}
            <section>
              <div class="mb-2.5 text-[10px] font-bold tracking-[0.24em] text-amber-300 uppercase">
                Collected items ({hud.activeItems.length})
              </div>
              {#if sortedItems.length === 0}
                <div class="border border-dashed border-white/12 bg-black/25 px-4 py-4 text-xs text-zinc-400">
                  No items equipped yet. Reach <strong class="text-amber-300">{hud.nextChestKills} KO</strong> or kill an Elite to spawn a world chest.
                </div>
              {:else}
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  {#each sortedItems as it (it.id)}
                    {@const rLabel = it.rarity ? RARITY_COLORS[it.rarity].label : 'Common'}
                    <div
                      class="vk-chamfer-sm flex items-start gap-3 border bg-[#10141f]/90 p-3"
                      style:border-color={`${it.accentColor}40`}
                      style:border-left-width="3px"
                      style:border-left-color={it.accentColor}
                    >
                      <div
                        class="flex h-11 w-11 shrink-0 items-center justify-center border bg-black/50"
                        style:border-color={`${it.accentColor}65`}
                      >
                        <UpgradeIcon id={it.id} size={26} color={it.accentColor} />
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-2">
                          <span class="truncate text-xs font-black text-white">{it.name}</span>
                          <span class="font-mono text-[10px] font-bold tabular-nums" style:color={it.accentColor}>
                            ×{it.stacks}
                          </span>
                        </div>
                        <div class="font-mono text-[9px] font-bold tracking-wider uppercase" style:color={it.accentColor}>
                          {rLabel}
                        </div>
                        <p class="mt-0.5 text-[11px] leading-snug text-zinc-300">{it.description}</p>
                        {#if it.synergyHint}
                          <p class="mt-1 text-[10px] italic text-zinc-400">{it.synergyHint}</p>
                        {/if}
                      </div>
                    </div>
                  {/each}
                </div>
              {/if}
            </section>
          {/if}

          <!-- Skills: dedicated filter shows the real graph; All keeps the unlocked summary list -->
          {#if filter === 'skills'}
            <section>
              <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span class="text-[10px] font-bold tracking-[0.24em] text-sky-300 uppercase">
                  {hud.skillTreeName} · {hud.skillBranches.length} branches
                </span>
                <span class="font-mono text-[9px] font-bold tracking-[0.18em] text-amber-300/90 uppercase">
                  {hud.skillPoints} skill points unspent. Click a lit node to invest.
                </span>
              </div>
              <div class="overflow-hidden border border-white/12 bg-[#06090f]">
                <SkillTreeGraph
                  branches={hud.skillBranches}
                  originX={hud.skillTreeOriginX}
                  originY={hud.skillTreeOriginY}
                  originName={hud.skillTreeOriginName}
                  accentHex={hud.passiveAccentHex}
                  skillPoints={hud.skillPoints}
                  interactive={true}
                  characterId={hud.characterId}
                />
              </div>
            </section>
          {:else}
          <!-- Unlocked Skills Section (summary list for the All view) -->
          {#if filter === 'all'}
            <section>
              <div class="mb-2.5 text-[10px] font-bold tracking-[0.24em] text-sky-300 uppercase">
                Unlocked skills ({unlockedSkills.length})
              </div>
              {#if unlockedSkills.length === 0}
                <div class="border border-dashed border-white/12 bg-black/25 px-4 py-4 text-xs text-zinc-400">
                  No skills unlocked yet. Open the skill tree when you have skill points. You gain 1 skill point every 2 levels; level-up points cap at two full branches.
                </div>
              {:else}
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {#each unlockedSkills as sk (sk.id)}
                    <div
                      class="vk-chamfer-sm border border-white/12 bg-[#10141f]/90 p-3"
                      style:border-left-width="3px"
                      style:border-left-color={sk.accentHex}
                    >
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-black text-white">{sk.name}</span>
                        <span class="font-mono text-[9px] font-bold uppercase" style:color={sk.accentHex}>
                          {sk.maxRank > 1 ? `Rank ${sk.rank}/${sk.maxRank}` : sk.isKeystone ? 'Keystone' : sk.branchName}
                        </span>
                      </div>
                      <p class="mt-1 text-xs leading-snug text-zinc-300">{sk.currentEffect || sk.description}</p>
                    </div>
                  {/each}
                </div>
              {/if}
            </section>
          {/if}
          {/if}
        </div>
      </div>
    </div>

    <!-- Footer -->
    <div class="flex items-center justify-between border-t border-white/10 px-4 py-2.5 text-[10px] font-semibold tracking-[0.2em] text-zinc-400 uppercase [padding-bottom:max(0.625rem,env(safe-area-inset-bottom))] sm:px-6">
      <span>Paused while you view this sheet</span>
      <span class="flex items-center gap-2">
        <span class="vk-no-touch border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">C</span>
        <span class="vk-no-touch border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">ESC</span>
        <span class="vk-touch-only">Tap X to resume</span>
        <span class="vk-no-touch">Resume</span>
      </span>
    </div>
  </div>
</div>

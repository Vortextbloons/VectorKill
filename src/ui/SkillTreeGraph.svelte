<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { Check, Lock, Sparkles, Zap } from '@lucide/svelte';
  import { TIER_BRANCH_INVESTMENT_REQUIREMENTS } from '../data/skillTrees';
  import type { HudSkillBranch, HudSkillNode } from '../data/types';
  import { hudStore } from '../state/hudStore.svelte';
  import {
    loadLastSkillBranch,
    loadLastSkillNode,
    rememberLastSkillBranch,
    rememberLastSkillNode,
  } from '../state/skillTreeMemory';
  import SkillNodeIcon from './SkillNodeIcon.svelte';

  interface Props {
    branches: HudSkillBranch[];
    originX: number;
    originY: number;
    originName: string;
    accentHex: string;
    skillPoints?: number;
    /** True in a live run (clicking a lit node invests); false for character-select previews. */
    interactive?: boolean;
    /** Stacked, shrunk layout for narrow panels (character select dossier). */
    compact?: boolean;
    /** Persists the last viewed branch tab + selected node per character across reopen. */
    characterId?: string;
  }

  let {
    branches,
    originX,
    originY,
    originName,
    accentHex,
    skillPoints = 0,
    interactive = true,
    compact = false,
    characterId,
  }: Props = $props();

  const allNodes = $derived(branches.flatMap((b) => b.nodes));
  const nodeById = $derived(new Map(allNodes.map((n) => [n.id, n])));

  const initialCharacterId = untrack(() => characterId);
  let selectedId = $state<string | null>(
    initialCharacterId ? loadLastSkillNode(initialCharacterId) : null,
  );
  // Narrow-screen list mode branch tab; persisted per character so reopening keeps the last tree.
  let listBranchId = $state<string | null>(
    initialCharacterId ? loadLastSkillBranch(initialCharacterId) : null,
  );

  let loadedCharacterId = initialCharacterId;
  $effect(() => {
    if (characterId === loadedCharacterId) return;
    loadedCharacterId = characterId;
    listBranchId = characterId ? loadLastSkillBranch(characterId) : null;
    selectedId = characterId ? loadLastSkillNode(characterId) : null;
  });

  const activeNode = $derived.by<HudSkillNode | null>(() => {
    if (selectedId) {
      const found = nodeById.get(selectedId);
      if (found) return found;
    }
    return allNodes.find((n) => n.canUnlock) ?? allNodes[0] ?? null;
  });

  const activeBranch = $derived(
    activeNode ? branches.find((b) => b.id === activeNode.branchId) ?? null : null,
  );

  // Tier-descent gate state for the inspected node (mirrors canUnlockSkillNode).
  const activeTierRequirement = $derived(
    activeNode ? TIER_BRANCH_INVESTMENT_REQUIREMENTS[activeNode.tier] : 0,
  );
  const activeBranchInvested = $derived(activeBranch?.investedPoints ?? 0);
  const activeInvestmentMet = $derived(activeBranchInvested >= activeTierRequirement);
  const activePrereqMet = $derived.by(() => {
    if (!activeNode || activeNode.prereqIds.length === 0) return true;
    const flags = activeNode.prereqIds.map((pid) => nodeById.get(pid)?.unlocked ?? false);
    return activeNode.prereqMode === 'all' ? flags.every(Boolean) : flags.some(Boolean);
  });
  const activeLockedLabel = $derived.by(() => {
    if (skillPoints <= 0) return 'No skill points';
    if (!activePrereqMet) return 'Unlock a prerequisite first';
    if (!activeInvestmentMet) {
      return `Invest ${activeTierRequirement - activeBranchInvested} more in ${activeBranch?.name ?? 'this branch'}`;
    }
    return 'Unlock a prerequisite first';
  });

  interface EdgeLine {
    key: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    state: 'locked' | 'available' | 'active' | 'maxed';
    isBridge: boolean;
  }

  const edges = $derived.by<EdgeLine[]>(() => {
    const out: EdgeLine[] = [];
    for (const n of allNodes) {
      if (n.prereqIds.length === 0) {
        out.push({
          key: `origin-${n.id}`,
          x1: originX,
          y1: originY,
          x2: n.x,
          y2: n.y,
          color: n.accentHex,
          state: n.maxed ? 'maxed' : n.unlocked ? 'active' : n.canUnlock ? 'available' : 'locked',
          isBridge: false,
        });
      } else {
        for (const pid of n.prereqIds) {
          const parent = nodeById.get(pid);
          if (!parent) continue;
          const isBridge = n.branchId === 'synergy';
          const state =
            parent.unlocked && n.maxed
              ? 'maxed'
              : parent.unlocked && n.unlocked
                ? 'active'
                : parent.unlocked && n.canUnlock
                  ? 'available'
                  : 'locked';
          out.push({
            key: `${pid}-${n.id}`,
            x1: parent.x,
            y1: parent.y,
            x2: n.x,
            y2: n.y,
            color: state === 'available' ? '#fbbf24' : isBridge ? n.accentHex : parent.accentHex,
            state,
            isBridge,
          });
        }
      }
    }
    return out;
  });

  function curvePath(x1: number, y1: number, x2: number, y2: number): string {
    const midY = (y1 + y2) * 0.5;
    return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
  }

  let investedId = $state('');

  function handleNodeClick(node: HudSkillNode): void {
    selectedId = node.id;
    if (characterId) {
      rememberLastSkillBranch(characterId, node.branchId);
      rememberLastSkillNode(characterId, node.id);
    }
    if (interactive && node.canUnlock) {
      investedId = node.id;
      hudStore.unlockSkill(node.id);
    }
  }

  // Node boxes scale with the graph canvas width (cqw), clamped to the design sizes.
  // Floors stay thumb-sized: the canvas pans sideways on narrow screens instead of shrinking nodes.
  function nodeSizeCss(shape: HudSkillNode['shape']): string {
    if (shape === 'keystone') return 'clamp(48px, 6.6cqw, 58px)';
    if (shape === 'major') return 'clamp(46px, 5.7cqw, 52px)';
    return 'clamp(44px, 5cqw, 46px)';
  }

  let graphScrollEl: HTMLDivElement | undefined = $state();
  onMount(() => {
    // Open panned to the origin core (graph center) when the canvas overflows on small screens.
    if (graphScrollEl && graphScrollEl.scrollWidth > graphScrollEl.clientWidth) {
      graphScrollEl.scrollLeft = (graphScrollEl.scrollWidth - graphScrollEl.clientWidth) / 2;
    }
  });

  function shapeLabel(node: HudSkillNode): string {
    if (node.isKeystone) return 'Keystone · Tier IV';
    if (node.tier === 2) return 'Mastery · Tier III';
    if (node.tier === 1) return 'Style · Tier II';
    return 'Core · Tier I';
  }

  /** Preview root nodes glow like available nodes so the paths read at a glance. */
  const isLit = (node: HudSkillNode): boolean =>
    node.canUnlock || (!interactive && node.prereqIds.length === 0);

  // ---- Narrow-screen list mode (branch tabs + vertical path, no sideways pan) ----
  const listBranch = $derived(
    branches.find((b) => b.id === listBranchId) ??
      branches.find((b) => b.nodes.some((n) => n.canUnlock)) ??
      branches[0] ??
      null,
  );
  const sortedBranchNodes = $derived(
    listBranch ? [...listBranch.nodes].sort((a, b) => a.tier - b.tier || a.y - b.y || a.x - b.x) : [],
  );
  // Default-expanded row: first investable node in the branch, else its root.
  const mobileExpandedId = $derived(
    selectedId ?? listBranch?.nodes.find((n) => n.canUnlock)?.id ?? sortedBranchNodes[0]?.id ?? null,
  );

  function tierLabel(node: HudSkillNode): string {
    if (node.isKeystone) return 'Keystone';
    return `Tier ${['I', 'II', 'III', 'IV'][node.tier]}`;
  }

  /** Short plain-language reason a node cannot be invested right now. */
  function lockReason(node: HudSkillNode): string {
    if (node.prereqIds.length > 0) {
      const unmet = node.prereqIds.filter((pid) => !nodeById.get(pid)?.unlocked);
      const lockedByPrereq = node.prereqMode === 'all' ? unmet.length > 0 : unmet.length === node.prereqIds.length;
      if (lockedByPrereq) {
        return `Needs ${unmet.map((pid) => nodeById.get(pid)?.name ?? 'prerequisite').join(node.prereqMode === 'all' ? ' + ' : ' or ')}`;
      }
    }
    const branch = branches.find((b) => b.id === node.branchId);
    const requirement = TIER_BRANCH_INVESTMENT_REQUIREMENTS[node.tier];
    if (branch && branch.investedPoints < requirement) {
      return `Invest ${requirement - branch.investedPoints} more in ${branch.name}`;
    }
    if (interactive && skillPoints <= 0) return 'No skill points. Earn more by leveling up.';
    return 'Locked';
  }
</script>

<div class="@container vk-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
  <!-- Narrow screens: branch-tabbed vertical path list (nodes stay thumb-sized, no sideways pan) -->
  <div class="@min-[720px]:hidden">
    <div class="vk-scroll flex gap-1.5 overflow-x-auto px-3 pt-3 pb-2" role="tablist" aria-label="Skill branches">
      {#each branches as branch (branch.id)}
        {@const isActiveBranch = listBranch?.id === branch.id}
        <button
          type="button"
          role="tab"
          aria-selected={isActiveBranch}
          onclick={() => {
            listBranchId = branch.id;
            if (characterId) rememberLastSkillBranch(characterId, branch.id);
            const firstOpen = branch.nodes.find((n) => n.canUnlock) ?? branch.nodes[0];
            if (firstOpen) {
              selectedId = firstOpen.id;
              if (characterId) rememberLastSkillNode(characterId, firstOpen.id);
            }
          }}
          class="vk-chamfer-sm vk-tap flex shrink-0 cursor-pointer flex-col items-start justify-center border px-3 py-1.5 text-left transition {isActiveBranch
            ? 'bg-white/10'
            : 'border-white/10 bg-black/30 hover:border-white/25'}"
          style:border-color={isActiveBranch ? branch.accentHex : undefined}
        >
          <span class="font-mono text-[8px] font-black tracking-[0.2em] uppercase" style:color={branch.accentHex}>
            {branch.slotLabel}
          </span>
          <span class="text-[11px] leading-tight font-black tracking-wide whitespace-nowrap text-white uppercase">
            {branch.name}
            <span class="ml-1 font-mono text-[10px] font-bold text-zinc-400 tabular-nums">{branch.investedPoints}/{branch.maxPoints}</span>
          </span>
        </button>
      {/each}
    </div>

    {#if listBranch}
      <div class="relative px-3 pb-4">
        <div class="pointer-events-none absolute top-3 bottom-6 left-9 w-px bg-white/10" aria-hidden="true"></div>
        {#each sortedBranchNodes as node (node.id)}
          {@const expanded = mobileExpandedId === node.id}
          {@const lit = isLit(node)}
          <div class="relative mb-2">
            <button
              type="button"
              onclick={() => {
                selectedId = node.id;
                if (characterId) {
                  rememberLastSkillBranch(characterId, node.branchId);
                  rememberLastSkillNode(characterId, node.id);
                }
              }}
              aria-expanded={expanded}
              aria-label="{node.name}, {tierLabel(node)}, rank {node.rank} of {node.maxRank}"
              class="vk-tap flex w-full cursor-pointer items-center gap-3 border p-2.5 text-left transition {expanded ? 'bg-[#121826]' : 'bg-[#0d1017]/92'}"
              style:border-color={node.canUnlock ? '#fbbf24' : expanded ? `${node.accentHex}88` : node.unlocked ? `${node.accentHex}44` : 'rgba(255,255,255,0.1)'}
            >
              <span
                class="relative flex h-12 w-12 shrink-0 items-center justify-center border-2 {node.isKeystone ? 'rotate-45' : node.shape === 'major' ? 'vk-chamfer-sm' : 'rounded-full'}"
                style:border-color={node.unlocked || lit ? node.accentHex : 'rgba(148,163,184,0.4)'}
                style:background={node.unlocked ? `radial-gradient(circle, ${node.accentHex}40 0%, #0d1422 85%)` : '#0a0e17'}
              >
                <span class="flex items-center justify-center {node.isKeystone ? '-rotate-45' : ''} {lit || node.unlocked ? '' : 'opacity-40 saturate-0'}">
                  <SkillNodeIcon id={node.id} size={30} color={node.accentHex} />
                </span>
                {#if node.maxed}
                  <span class="absolute -top-1.5 -right-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-black/60 {node.isKeystone ? '-rotate-45' : ''}" style:background-color={node.accentHex}>
                    <Check size={10} strokeWidth={3.5} class="text-[#0a0e17]" />
                  </span>
                {:else if !lit && !node.unlocked}
                  <span class="absolute -top-1.5 -right-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-zinc-500/70 bg-[#111827] {node.isKeystone ? '-rotate-45' : ''}">
                    <Lock size={9} class="text-zinc-300" />
                  </span>
                {/if}
              </span>

              <span class="min-w-0 flex-1">
                <span class="block truncate text-[13px] leading-tight font-black {node.unlocked || lit ? 'text-white' : 'text-zinc-400'}">
                  {node.name}
                </span>
                <span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span class="text-[9px] font-bold tracking-[0.16em] uppercase" style:color={node.accentHex}>{tierLabel(node)}</span>
                  {#if node.maxRank > 1}
                    <span class="flex items-center gap-0.5" aria-hidden="true">
                      {#each Array(node.maxRank) as _, pipIdx (pipIdx)}
                        <span class="h-1.5 w-2.5 border border-black/40" style:background-color={pipIdx < node.rank ? node.accentHex : 'rgba(255,255,255,0.16)'}></span>
                      {/each}
                    </span>
                    <span class="font-mono text-[10px] font-bold text-zinc-400 tabular-nums">R{node.rank}/{node.maxRank}</span>
                  {/if}
                </span>
              </span>

              {#if node.canUnlock}
                <span class="vk-pop flex shrink-0 items-center gap-1 border border-amber-300 bg-amber-400 px-2 py-1 font-mono text-[10px] font-black text-black tabular-nums">
                  <Sparkles size={11} />
                  1 point
                </span>
              {:else if node.maxed}
                <span class="shrink-0 text-[9px] font-black tracking-[0.18em] uppercase" style:color={node.accentHex}>Maxed</span>
              {:else if node.unlocked}
                <span class="shrink-0 text-[9px] font-black tracking-[0.18em] text-zinc-400 uppercase">Owned</span>
              {:else}
                <span class="shrink-0 text-zinc-500"><Lock size={13} /></span>
              {/if}
            </button>

            {#if expanded}
              <div class="space-y-2.5 border border-t-0 border-white/10 bg-[#0a0e17]/97 px-3 py-3">
                <p class="text-xs leading-relaxed text-zinc-300">{node.description}</p>
                {#if node.currentEffect}
                  <div class="border-l-2 bg-white/5 px-2.5 py-2" style:border-left-color={node.accentHex}>
                    <div class="text-[8px] font-bold tracking-[0.2em] text-zinc-400 uppercase">Current bonus</div>
                    <div class="mt-0.5 font-mono text-xs font-bold" style:color={node.accentHex}>{node.currentEffect}</div>
                  </div>
                {/if}
                {#if node.nextEffect}
                  <div class="border-l-2 border-amber-400/60 bg-amber-500/8 px-2.5 py-2">
                    <div class="text-[8px] font-bold tracking-[0.2em] text-amber-300/90 uppercase">
                      {node.rank === 0 ? 'Unlock bonus' : `Next rank (${node.rank + 1}/${node.maxRank})`}
                    </div>
                    <div class="mt-0.5 font-mono text-xs font-bold text-amber-200">{node.nextEffect}</div>
                  </div>
                {/if}
                {#if node.prereqIds.length > 0}
                  <div class="space-y-1">
                    {#each node.prereqIds as pid (pid)}
                      {@const req = nodeById.get(pid)}
                      {#if req}
                        <div class="flex items-center gap-2 text-[11px]">
                          <span class={req.unlocked ? '' : 'opacity-40 saturate-0'}><SkillNodeIcon id={req.id} size={18} color={req.accentHex} /></span>
                          <span class="flex-1 {req.unlocked ? 'font-semibold text-zinc-200' : 'text-zinc-400'}">{req.name}</span>
                          {#if req.unlocked}<Check size={12} style="color: {req.accentHex}" />{:else}<Lock size={11} class="text-zinc-500" />{/if}
                        </div>
                      {/if}
                    {/each}
                  </div>
                {/if}
                {#if node.tier > 0}
                  {@const reqPoints = TIER_BRANCH_INVESTMENT_REQUIREMENTS[node.tier]}
                  {@const invested = listBranch.investedPoints}
                  <div>
                    <div class="h-1.5 w-full bg-black/50">
                      <div class="h-full transition-all duration-300" style:width={`${Math.min(100, (invested / Math.max(1, reqPoints)) * 100)}%`} style:background-color={invested >= reqPoints ? node.accentHex : '#f59e0b'}></div>
                    </div>
                    <div class="mt-1 font-mono text-[10px] font-bold tabular-nums" style:color={invested >= reqPoints ? node.accentHex : '#fbbf24'}>
                      {Math.min(invested, reqPoints)}/{reqPoints} invested in {listBranch.name} to reach this tier
                    </div>
                  </div>
                {/if}

                {#if !interactive}
                  <div class="flex min-h-11 items-center justify-center gap-2 border border-white/12 bg-black/40 px-3 py-2 text-center text-[11px] font-bold tracking-[0.14em] text-zinc-300 uppercase">
                    <Sparkles size={13} /> Earn a skill point in a run (+1 every 2 levels) to unlock
                  </div>
                {:else if node.canUnlock}
                  <button
                    type="button"
                    onclick={() => handleNodeClick(node)}
                    class="vk-chamfer-sm flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 border border-amber-300 bg-amber-400/20 px-3 text-xs font-black tracking-[0.18em] text-amber-100 uppercase shadow-[0_0_20px_rgba(251,191,36,0.28)] transition active:scale-[0.99] hover:bg-amber-400/30"
                  >
                    <Sparkles size={15} />
                    {node.rank === 0 ? 'Unlock node (1 skill point)' : `Invest rank ${node.rank + 1} (1 skill point)`}
                  </button>
                {:else if node.maxed}
                  <div class="flex min-h-11 items-center justify-center gap-2 border border-white/15 bg-white/5 py-2 text-xs font-black tracking-[0.18em] uppercase" style:color={node.accentHex}>
                    <Check size={14} /> Maxed out
                  </div>
                {:else}
                  <div class="flex min-h-11 items-center justify-center gap-2 border border-white/12 bg-black/40 px-3 py-2 text-center text-[11px] font-bold tracking-[0.14em] text-zinc-400 uppercase">
                    <Lock size={13} class="shrink-0 text-amber-300/80" />
                    {lockReason(node)}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>

<div class="hidden min-h-0 flex-1 grid-cols-1 @min-[720px]:grid {compact ? '' : '@min-[720px]:grid-cols-[1fr_300px]'}">
  <!-- Interactive Skill Graph Canvas (sideways pan on narrow screens keeps nodes tappable) -->
  <div
    bind:this={graphScrollEl}
    class="vk-scroll relative flex [touch-action:pan-x_pan-y] items-start justify-start overflow-x-auto overflow-y-hidden @min-[720px]:items-center @min-[720px]:justify-center {compact
      ? 'border-b border-white/10'
      : 'min-h-[240px] border-b border-white/10 @min-[720px]:min-h-[460px] @min-[720px]:border-r @min-[720px]:border-b-0'}"
    style:background="radial-gradient(ellipse at 50% 10%, {accentHex}18 0%, transparent 45%), radial-gradient(ellipse at 18% 65%, rgba(56,189,248,0.08) 0%, transparent 45%), radial-gradient(ellipse at 82% 65%, rgba(244,63,94,0.08) 0%, transparent 45%), #06090f"
  >
    <!-- Subtle graph grid -->
    <div
      class="pointer-events-none absolute inset-0 opacity-20"
      style:background-image="linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)"
      style:background-size="40px 40px"
    ></div>

    <!-- 4 Kit Path Column Headers -->
    <div class="pointer-events-none absolute top-2.5 right-0 left-0 grid grid-cols-4 px-4 text-center">
      {#each branches as branch (branch.id)}
        <div class="flex flex-col items-center gap-0.5">
          <span class="font-mono text-[8.5px] font-black tracking-[0.26em] text-zinc-400 uppercase">{branch.slotLabel}</span>
          <span class="text-[10px] font-black tracking-[0.18em] uppercase opacity-90" style:color={branch.accentHex}>
            {branch.name}
          </span>
        </div>
      {/each}
    </div>

    <!-- Responsive SVG Wire Layer + HTML Interactive Nodes (exact 1000/595 box keeps nodes on the wires) -->
    <div
      class="relative mx-auto aspect-[1000/595] w-full min-w-[600px] shrink-0 select-none @min-[720px]:max-h-full @min-[720px]:min-w-0"
      style="container-type: inline-size"
    >
      <svg
        viewBox="0 0 1000 595"
        class="pointer-events-none absolute inset-0 h-full w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <filter id="vk-node-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <!-- Subtle tier rings centered on origin -->
        <ellipse cx={originX} cy={originY} rx="310" ry="120" fill="none" stroke="rgba(255,255,255,0.04)" stroke-width="1" stroke-dasharray="6 8" />
        <ellipse cx={originX} cy={originY} rx="420" ry="260" fill="none" stroke="rgba(255,255,255,0.035)" stroke-width="1" stroke-dasharray="6 10" />

        <!-- Horizontal Tier Guide Lines + Labels -->
        {#each [
          { y: 175, label: 'TIER I · CORE', opacity: 0.28 },
          { y: 300, label: 'TIER II · STYLE', opacity: 0.36 },
          { y: 422, label: 'TIER III · MASTERY', opacity: 0.45 },
          { y: 530, label: 'KEYSTONE', opacity: 0.6 },
        ] as row (row.y)}
          <line
            x1="18"
            y1={row.y}
            x2="982"
            y2={row.y}
            stroke={row.label === 'KEYSTONE' ? 'rgba(251,191,36,0.16)' : 'rgba(255,255,255,0.05)'}
            stroke-width="1"
            stroke-dasharray="4 10"
          />
          <text
            x="14"
            y={row.y - 8}
            fill={row.label === 'KEYSTONE' ? '#fbbf24' : '#94a3b8'}
            fill-opacity={row.opacity}
            font-size="9"
            font-weight="900"
            letter-spacing="2"
          >
            {row.label}
          </text>
        {/each}

        <!-- Connection Edges -->
        {#each edges as edge (edge.key)}
          {#if edge.state === 'maxed'}
            <path
              d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              fill="none"
              stroke={edge.color}
              stroke-width="6"
              stroke-opacity="0.28"
              filter="url(#vk-node-glow)"
            />
            <path
              d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              fill="none"
              stroke={edge.color}
              stroke-width="3"
              stroke-opacity="0.98"
            />
          {:else if edge.state === 'active'}
            <path
              d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              fill="none"
              stroke={edge.color}
              stroke-width="2.6"
              stroke-opacity="0.88"
              filter="url(#vk-node-glow)"
            />
          {:else if edge.state === 'available'}
            <path
              d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              fill="none"
              stroke="#fbbf24"
              stroke-width="2.2"
              stroke-dasharray="7 5"
              stroke-opacity="0.82"
            />
          {:else}
            <path
              d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              fill="none"
              stroke={interactive ? 'rgba(148,163,184,0.22)' : edge.color}
              stroke-opacity={interactive ? 1 : 0.45}
              stroke-width={edge.isBridge ? '1.5' : '2'}
              stroke-dasharray={edge.isBridge ? '4 6' : 'none'}
            />
          {/if}
        {/each}
      </svg>

      <!-- Root Origin Core Emblem -->
      <div
        class="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        style:left="{(originX / 1000) * 100}%"
        style:top="{(originY / 595) * 100}%"
      >
        <div
          class="flex rotate-45 items-center justify-center border-2 bg-[#0b1220] shadow-[0_0_24px_rgba(56,189,248,0.35)] {compact
            ? 'h-8 w-8'
            : 'h-12 w-12'}"
          style:border-color={accentHex}
        >
          <Zap size={compact ? 13 : 18} class="-rotate-45 text-white" style="color: {accentHex}" />
        </div>
        <span class="mt-2 bg-[#06090f]/85 px-1.5 text-[9px] font-black tracking-[0.2em] text-zinc-300 uppercase">
          {originName}
        </span>
      </div>

      <!-- Skill Graph Nodes -->
      {#each allNodes as node (node.id)}
        {@const size = nodeSizeCss(node.shape)}
        {@const isSelected = activeNode?.id === node.id}
        {@const lit = isLit(node)}
        {@const borderCol = node.maxed
          ? node.accentHex
          : node.unlocked
            ? node.accentHex
            : lit
              ? node.accentHex
              : 'rgba(148,163,184,0.35)'}
        <button
          type="button"
          onclick={() => handleNodeClick(node)}
          onmouseenter={() => (selectedId = node.id)}
          onfocus={() => (selectedId = node.id)}
          class="group absolute flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center focus:outline-none"
          style:left="{(node.x / 1000) * 100}%"
          style:top="{(node.y / 595) * 100}%"
          aria-label="{node.name} ({node.rank}/{node.maxRank})"
        >
          {#if investedId === node.id && node.rank > 0}
            {#key node.rank}
              <span class="rank-wave pointer-events-none absolute rounded-full border-2"
                class:mastered={node.maxed}
                style:width={size} style:height={size} style:color={node.accentHex}></span>
            {/key}
          {/if}
          <!-- Outer halo ring when selected or unlockable -->
          <div
            class="relative flex items-center justify-center transition duration-150 group-hover:scale-110 {node.isKeystone
              ? 'rotate-45'
              : node.shape === 'major'
                ? 'vk-chamfer-sm'
                : 'rounded-full'}"
            style:width={size}
            style:height={size}
            style:border="2.5px solid {borderCol}"
            style:background={node.unlocked
              ? `radial-gradient(circle, ${node.accentHex}44 0%, #0d1422 85%)`
              : lit
                ? `radial-gradient(circle, ${node.accentHex}33 0%, #0e131e 85%)`
                : '#0a0e17'}
            style:box-shadow={isSelected
              ? `0 0 0 3px ${borderCol}55, 0 0 22px ${borderCol}66`
              : node.unlocked
                ? `0 0 14px ${node.accentHex}55`
                : node.canUnlock
                  ? '0 0 16px rgba(251,191,36,0.38)'
                  : lit
                    ? `0 0 14px ${node.accentHex}55`
                    : 'none'}
          >
            {#if node.canUnlock}
              <span
                class="vk-skill-pulse pointer-events-none absolute inset-0 border-2 border-amber-300 {node.isKeystone
                  ? 'rotate-45'
                  : node.shape === 'major'
                    ? 'vk-chamfer-sm'
                    : 'rounded-full'}"
              ></span>
            {/if}
            <div
              class="flex items-center justify-center {node.isKeystone ? '-rotate-45' : ''}"
              style:width={size}
              style:height={size}
            >
              <span
                class="flex items-center justify-center transition {lit || node.unlocked
                  ? ''
                  : 'opacity-40 saturate-0'}"
                style:width="84%"
                style:height="84%"
              >
                <SkillNodeIcon id={node.id} size="100%" color={node.accentHex} />
              </span>
            </div>
            {#if node.maxed}
              <span
                class="absolute -top-1.5 -right-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-black/60 shadow {node.isKeystone
                  ? '-rotate-45'
                  : ''}"
                style:background-color={node.accentHex}
                title="Maxed out"
              >
                <Check size={10} strokeWidth={3.5} class="text-[#0a0e17]" />
              </span>
            {:else if !lit && !node.unlocked}
              <span
                class="absolute -top-1.5 -right-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-zinc-500/70 bg-[#111827] shadow {node.isKeystone
                  ? '-rotate-45'
                  : ''}"
                title="Locked"
              >
                <Lock size={9} class="text-zinc-300" />
              </span>
            {/if}
          </div>

          <!-- Compact Rank Pips & Node Name -->
          {#if node.maxRank > 1}
            <div class="mt-1 flex items-center gap-0.5">
              {#each Array(node.maxRank) as _, pipIdx (pipIdx)}
                <span
                  class="border border-black/40 {compact ? 'h-1 w-2' : 'h-1.5 w-3'}"
                  style:background-color={pipIdx < node.rank ? node.accentHex : 'rgba(255,255,255,0.16)'}
                ></span>
              {/each}
            </div>
          {/if}

          <span
            class="mt-1 whitespace-nowrap rounded-sm bg-[#05080f]/88 px-1.5 py-0.5 font-black tracking-wide uppercase transition {node.unlocked
              ? 'text-white'
              : lit
                ? 'text-amber-200'
                : 'text-zinc-400 group-hover:text-zinc-200'}"
            style="font-size: clamp(9px, 1.4cqw, 11px)"
          >
            {node.name}
          </span>
        </button>
      {/each}
    </div>
  </div>

  <!-- Right Node Inspector Panel -->
  <aside class="flex flex-col justify-between bg-[#0a0f18]/95 {compact ? 'p-4' : 'p-5'}">
    {#if activeNode}
      <div class="flex flex-col gap-4">
        <div class="border-b border-white/10 pb-3.5">
          <div class="flex items-start gap-3">
            <div
              class="vk-chamfer-sm flex h-14 w-14 shrink-0 items-center justify-center border-2"
              style:border-color={activeNode.accentHex}
              style:background="radial-gradient(circle, {activeNode.accentHex}38 0%, #0d1422 85%)"
              style:box-shadow="0 0 18px {activeNode.accentHex}55"
            >
              <SkillNodeIcon id={activeNode.id} size={40} color={activeNode.accentHex} />
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span
                  class="text-[10px] font-black tracking-[0.22em] uppercase"
                  style:color={activeNode.accentHex}
                >
                  {shapeLabel(activeNode)}
                </span>
                <span class="font-mono text-xs font-black whitespace-nowrap text-zinc-200">
                  RANK {activeNode.rank} / {activeNode.maxRank}
                </span>
              </div>
              <h3 class="mt-1 text-xl leading-tight font-black tracking-tight text-white">
                {activeNode.name}
              </h3>
              {#if activeBranch}
                <div class="mt-0.5 text-[11px] font-semibold text-zinc-400">
                  {activeBranch.name}
                </div>
              {/if}
            </div>
          </div>
        </div>

        <p class="text-xs leading-relaxed text-zinc-300">
          {activeNode.description}
        </p>

        {#if activeNode.currentEffect}
          <div class="vk-chamfer-sm border border-white/12 bg-white/5 p-3">
            <div class="text-[9px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
              Current bonus
            </div>
            <div class="mt-1 font-mono text-xs font-bold" style:color={activeNode.accentHex}>
              {activeNode.currentEffect}
            </div>
          </div>
        {/if}

        {#if activeNode.nextEffect}
          <div class="vk-chamfer-sm border border-amber-400/30 bg-amber-500/8 p-3">
            <div class="text-[9px] font-bold tracking-[0.22em] text-amber-300/90 uppercase">
              {activeNode.rank === 0 ? 'Unlock bonus' : `Next rank (${activeNode.rank + 1}/${activeNode.maxRank})`}
            </div>
            <div class="mt-1 font-mono text-xs font-bold text-amber-200">
              {activeNode.nextEffect}
            </div>
          </div>
        {/if}

        {#if activeNode.prereqIds.length > 0}
          <div>
            <div class="mb-1.5 text-[9px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
              Requires ({activeNode.prereqMode === 'all' ? 'all' : 'any'})
            </div>
            <div class="flex flex-col gap-1">
              {#each activeNode.prereqIds as pid (pid)}
                {@const req = nodeById.get(pid)}
                {#if req}
                  <div class="flex items-center gap-2 text-[11px]">
                    <span class={req.unlocked ? '' : 'opacity-40 saturate-0'}>
                      <SkillNodeIcon id={req.id} size={19} color={req.accentHex} />
                    </span>
                    <span class="flex-1 {req.unlocked ? 'font-semibold text-zinc-200' : 'text-zinc-400'}">
                      {req.name}
                    </span>
                    {#if req.unlocked}
                      <Check size={12} style="color: {req.accentHex}" />
                    {:else}
                      <Lock size={11} class="text-zinc-500" />
                    {/if}
                  </div>
                {/if}
              {/each}
            </div>
          </div>
        {/if}

        {#if activeNode.tier > 0 && activeBranch}
          <div>
            <div class="mb-1.5 text-[9px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
              {activeBranch.name} investment · tier {activeNode.tier} gate
            </div>
            <div class="h-2 w-full overflow-hidden border border-white/12 bg-black/40">
              <div
                class="h-full transition-all duration-300"
                style:width={`${Math.min(100, (activeBranchInvested / Math.max(1, activeTierRequirement)) * 100)}%`}
                style:background-color={activeInvestmentMet ? activeNode.accentHex : '#f59e0b'}
              ></div>
            </div>
            <div class="mt-1.5 font-mono text-[11px] font-bold tabular-nums" style:color={activeInvestmentMet ? activeNode.accentHex : '#fbbf24'}>
              {Math.min(activeBranchInvested, activeTierRequirement)}/{activeTierRequirement} invested
              {#if !activeInvestmentMet}
                . {activeTierRequirement - activeBranchInvested} more needed
              {/if}
            </div>
          </div>
        {/if}
      </div>

      <div class="mt-6 flex flex-col gap-2.5 border-t border-white/10 pt-4">
        {#if !interactive}
          <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/12 bg-black/40 py-2.5 text-xs font-bold tracking-[0.18em] text-zinc-300 uppercase">
            <Sparkles size={13} />
            Preview. Earn skill points in a run to unlock nodes.
          </div>
          <div class="text-center text-[10px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
            Hover or tap a node to see its bonuses and requirements
          </div>
        {:else if activeNode.maxed}
          <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/20 bg-white/8 py-2.5 text-xs font-black tracking-[0.2em] uppercase" style:color={activeNode.accentHex}>
            <Check size={14} />
            Maxed out
          </div>
        {:else if activeNode.canUnlock}
          <button
            type="button"
            onclick={() => handleNodeClick(activeNode)}
            class="vk-chamfer-sm flex min-h-[48px] cursor-pointer items-center justify-center gap-2 border border-amber-300 bg-amber-400/20 py-2.5 text-xs font-black tracking-[0.2em] text-amber-100 uppercase shadow-[0_0_20px_rgba(251,191,36,0.28)] transition hover:bg-amber-400/30"
          >
            <Sparkles size={14} />
            {activeNode.rank === 0 ? 'Unlock node (1 skill point)' : `Invest rank ${activeNode.rank + 1} (1 skill point)`}
          </button>
        {:else}
          <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/12 bg-black/40 py-2.5 text-xs font-bold tracking-[0.18em] text-zinc-500 uppercase">
            <Lock size={13} />
            {activeLockedLabel}
          </div>
        {/if}

        {#if interactive}
          <div class="text-center text-[10px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
            <span class="vk-no-touch">Click any lit node to invest directly</span>
            <span class="vk-touch-only">Tap any lit node to invest</span>
          </div>
        {/if}
      </div>
    {/if}
  </aside>
</div>
</div>

<style>
  .rank-wave {
    opacity: 0;
    box-shadow: 0 0 12px currentColor, inset 0 0 12px currentColor;
  }
  .vk-skill-pulse {
    opacity: 0;
    box-shadow: 0 0 14px rgba(251, 191, 36, 0.45);
  }
  @media (prefers-reduced-motion: no-preference) {
    .vk-skill-pulse { animation: vk-skill-pulse 1.5s ease-out infinite; }
    @keyframes vk-skill-pulse {
      0% { opacity: 0.9; transform: scale(1); }
      70% { opacity: 0; transform: scale(1.35); }
      100% { opacity: 0; transform: scale(1.35); }
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .rank-wave { animation: invest 480ms ease-out; }
    .mastered { animation-iteration-count: 2; }
    @keyframes invest {
      from { opacity: 1; transform: scale(0.75); }
      to { opacity: 0; transform: scale(1.95); }
    }
  }
</style>

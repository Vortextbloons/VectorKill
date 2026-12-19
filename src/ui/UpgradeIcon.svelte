<script module lang="ts">
  import { ITEM_ICONS } from './itemIcons';
  import { MUTATION_ICONS } from './mutationIcons';

  // One icon convention for every upgrade (items + mutations): dark stroked
  // silhouette, accent-coloured face, cream engraved detail, 48x48 viewBox.
  // The accent colour is supplied per upgrade by the caller (rarity colour
  // for items, thematic accent for mutations), so colour variety comes from
  // the data while the rendering stays identical.
  const filledIcons: Record<string, readonly [string, string, string]> = { ...ITEM_ICONS, ...MUTATION_ICONS };
</script>

<script lang="ts">
  interface Props {
    id: string;
    size?: number;
    color?: string;
    class?: string;
  }

  let { id, size = 36, color = 'currentColor', class: className = '' }: Props = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 48 48"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  class={className}
  aria-hidden="true"
>
  {#if filledIcons[id]}
    {@const [outline, face, detail] = filledIcons[id]}
    <g stroke-linejoin="round" stroke-linecap="round">
      <path d={outline} fill="#14121a" fill-rule="evenodd" stroke={color} stroke-width="2.6" />
      <path d={outline} fill={color} fill-rule="evenodd" opacity=".32" />
      <path d={face} fill={color} />
      <path d={detail} stroke="#fff1d0" stroke-width="2.2" />
    </g>
  {:else}
    <rect x="14" y="14" width="20" height="20" transform="rotate(45 24 24)" stroke={color} stroke-width="2.6" />
  {/if}
</svg>

<script module lang="ts">
  import { getSkillNodeIcon } from './skillNodeIcons';

  export { getSkillNodeIcon };
</script>

<script lang="ts">
  interface Props {
    /** Skill node id (e.g. `k_wpn_1`); unknown ids render a plain diamond. */
    id: string;
    size?: number | string;
    color?: string;
    class?: string;
  }

  let { id, size = 36, color = 'currentColor', class: className = '' }: Props = $props();

  const icon = $derived(getSkillNodeIcon(id));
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
  {#if icon}
    {@const [silhouette, face, detail] = icon}
    <g stroke-linejoin="round" stroke-linecap="round">
      <path d={silhouette} fill="#14121a" fill-rule="evenodd" stroke={color} stroke-width="2.6" />
      <path d={silhouette} fill={color} fill-rule="evenodd" opacity=".32" />
      <path d={face} fill={color} />
      <path d={detail} stroke="#fff1d0" stroke-width="2.2" />
    </g>
  {:else}
    <rect
      x="14"
      y="14"
      width="20"
      height="20"
      transform="rotate(45 24 24)"
      stroke={color}
      stroke-width="2.6"
    />
  {/if}
</svg>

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
  {#if id === 'echo_form'}
    <!-- Twin delayed crescent slashes -->
    <path
      d="M11 35C14 23 22 14 33 10"
      stroke={color}
      stroke-width="2.4"
      stroke-linecap="square"
      opacity="0.38"
      stroke-dasharray="3 3"
    />
    <path
      d="M18 39C21 26 29 17 40 13"
      stroke={color}
      stroke-width="3.6"
      stroke-linecap="square"
    />
    <path
      d="M8 29C10 21 15 14 23 10"
      stroke={color}
      stroke-width="2"
      stroke-linecap="square"
      opacity="0.6"
    />
    <rect x="36" y="10" width="4" height="4" transform="rotate(45 36 10)" fill={color} />
  {:else if id === 'vacuum_cut'}
    <!-- Inward vortex pull chevrons around central slit -->
    <circle cx="24" cy="24" r="4" fill={color} />
    <path d="M24 6V16M24 16L19 11M24 16L29 11" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <path d="M24 42V32M24 32L19 37M24 32L29 37" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <path d="M6 24H16M16 24L11 19M16 24L11 29" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <path d="M42 24H32M32 24L37 19M32 24L37 29" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <circle cx="24" cy="24" r="14" stroke={color} stroke-width="1.4" stroke-dasharray="4 4" opacity="0.55" />
  {:else if id === 'orbiting_edge'}
    <!-- Spiral orbital ring with dual blade tips -->
    <circle cx="24" cy="24" r="4" stroke={color} stroke-width="2.2" />
    <path
      d="M24 9C32.5 9 39 15.5 39 24C39 32.5 32.5 39 24 39C18 39 12.8 35.6 10.4 30.5"
      stroke={color}
      stroke-width="2.8"
      stroke-linecap="square"
    />
    <path
      d="M24 15C19 15 15 19 15 24C15 26.8 16.3 29.3 18.3 31"
      stroke={color}
      stroke-width="2.2"
      stroke-linecap="square"
      opacity="0.6"
    />
    <path d="M20 9L27 6L25 12" fill={color} />
    <path d="M9 33L9 26L14 30" fill={color} />
  {:else if id === 'splitting_wave'}
    <!-- Single incoming slash cleaving into two angled crescents -->
    <path d="M7 24H19" stroke={color} stroke-width="3.2" stroke-linecap="square" />
    <path d="M19 24L31 12" stroke={color} stroke-width="3" stroke-linecap="square" />
    <path d="M19 24L31 36" stroke={color} stroke-width="3" stroke-linecap="square" />
    <path d="M31 7C36 10 39 15 40 20" stroke={color} stroke-width="2.4" stroke-linecap="square" opacity="0.85" />
    <path d="M31 41C36 38 39 33 40 28" stroke={color} stroke-width="2.4" stroke-linecap="square" opacity="0.85" />
    <rect x="17.5" y="21" width="6" height="6" transform="rotate(45 20.5 24)" fill={color} />
  {:else if id === 'impact_pop'}
    <!-- Heavy vertical launch arrow with ground shockwave rings -->
    <path d="M24 31V9" stroke={color} stroke-width="3.4" stroke-linecap="square" />
    <path d="M15 18L24 8L33 18" stroke={color} stroke-width="3.4" stroke-linecap="square" stroke-linejoin="miter" />
    <ellipse cx="24" cy="36" rx="15" ry="4.5" stroke={color} stroke-width="2.4" />
    <ellipse cx="24" cy="36" rx="8" ry="2.2" fill={color} opacity="0.55" />
    <path d="M11 29L7 25M37 29L41 25" stroke={color} stroke-width="2" stroke-linecap="square" opacity="0.7" />
  {:else if id === 'execution_surge'}
    <!-- Crisp diagonal kill stroke + starburst glint -->
    <path d="M9 39L39 9" stroke={color} stroke-width="3.6" stroke-linecap="square" />
    <path d="M24 11V19M24 29V37M11 24H19M29 24H37" stroke={color} stroke-width="2.4" stroke-linecap="square" opacity="0.8" />
    <path d="M24 15L26.5 21.5L33 24L26.5 26.5L24 33L21.5 26.5L15 24L21.5 21.5L24 15Z" fill={color} />
  {:else if id === 'edge_weight'}
    <!-- Heavy beveled katana blade / damage cross-section -->
    <path d="M11 37L31 11L37 11L37 17L17 37H11Z" stroke={color} stroke-width="2.8" stroke-linejoin="miter" />
    <path d="M17 31L33 15" stroke={color} stroke-width="2" opacity="0.7" />
    <path d="M8 31L17 40" stroke={color} stroke-width="3" stroke-linecap="square" />
    <path d="M28 28L38 38M38 38H31M38 38V31" stroke={color} stroke-width="2.2" stroke-linecap="square" opacity="0.7" />
  {:else if id === 'tempo'}
    <!-- Ascending speed / cadence chevron bars -->
    <path d="M8 34H15V22H8V34Z" fill={color} opacity="0.38" />
    <path d="M19 34H26V15H19V34Z" fill={color} opacity="0.68" />
    <path d="M30 34H37V8H30V34Z" fill={color} />
    <path d="M8 39H40" stroke={color} stroke-width="2.2" stroke-linecap="square" opacity="0.75" />
    <path d="M7 16L22 8" stroke={color} stroke-width="2" stroke-linecap="square" opacity="0.65" />
  {:else if id === 'wide_arc'}
    <!-- Expanding double crescent sweep caliper -->
    <path d="M8 34C10 19 22 10 38 11" stroke={color} stroke-width="3.6" stroke-linecap="square" />
    <path d="M16 37C18 27 26 20 38 20" stroke={color} stroke-width="2.2" stroke-linecap="square" opacity="0.55" />
    <path d="M10 13L18 21M10 13H17M10 13V20" stroke={color} stroke-width="2.2" stroke-linecap="square" />
    <path d="M37 33L29 25M37 33H30M37 33V26" stroke={color} stroke-width="2.2" stroke-linecap="square" opacity="0.8" />
  {:else if id === 'stride'}
    <!-- Triple forward kinetic dash chevrons -->
    <path d="M9 12L21 24L9 36" stroke={color} stroke-width="2.6" stroke-linecap="square" opacity="0.35" />
    <path d="M19 12L31 24L19 36" stroke={color} stroke-width="3" stroke-linecap="square" opacity="0.68" />
    <path d="M29 12L41 24L29 36" stroke={color} stroke-width="3.6" stroke-linecap="square" />
  {:else}
    <rect x="14" y="14" width="20" height="20" transform="rotate(45 24 24)" stroke={color} stroke-width="2.6" />
  {/if}
</svg>

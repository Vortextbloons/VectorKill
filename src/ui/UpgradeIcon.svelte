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
    <path d="M11 35C14 23 22 14 33 10" stroke={color} stroke-width="2.4" stroke-linecap="square" opacity="0.38" stroke-dasharray="3 3" />
    <path d="M18 39C21 26 29 17 40 13" stroke={color} stroke-width="3.6" stroke-linecap="square" />
    <path d="M8 29C10 21 15 14 23 10" stroke={color} stroke-width="2" stroke-linecap="square" opacity="0.6" />
    <rect x="36" y="10" width="4" height="4" transform="rotate(45 36 10)" fill={color} />
  {:else if id === 'vacuum_cut'}
    <circle cx="24" cy="24" r="4" fill={color} />
    <path d="M24 6V16M24 16L19 11M24 16L29 11" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <path d="M24 42V32M24 32L19 37M24 32L29 37" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <path d="M6 24H16M16 24L11 19M16 24L11 29" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <path d="M42 24H32M32 24L37 19M32 24L37 29" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <circle cx="24" cy="24" r="14" stroke={color} stroke-width="1.4" stroke-dasharray="4 4" opacity="0.55" />
  {:else if id === 'orbiting_edge'}
    <circle cx="24" cy="24" r="4" stroke={color} stroke-width="2.2" />
    <path d="M24 9C32.5 9 39 15.5 39 24C39 32.5 32.5 39 24 39C18 39 12.8 35.6 10.4 30.5" stroke={color} stroke-width="2.8" stroke-linecap="square" />
    <path d="M24 15C19 15 15 19 15 24C15 26.8 16.3 29.3 18.3 31" stroke={color} stroke-width="2.2" stroke-linecap="square" opacity="0.6" />
    <path d="M20 9L27 6L25 12" fill={color} />
    <path d="M9 33L9 26L14 30" fill={color} />
  {:else if id === 'splitting_wave'}
    <path d="M7 24H19" stroke={color} stroke-width="3.2" stroke-linecap="square" />
    <path d="M19 24L31 12" stroke={color} stroke-width="3" stroke-linecap="square" />
    <path d="M19 24L31 36" stroke={color} stroke-width="3" stroke-linecap="square" />
    <path d="M31 7C36 10 39 15 40 20" stroke={color} stroke-width="2.4" stroke-linecap="square" opacity="0.85" />
    <path d="M31 41C36 38 39 33 40 28" stroke={color} stroke-width="2.4" stroke-linecap="square" opacity="0.85" />
    <rect x="17.5" y="21" width="6" height="6" transform="rotate(45 20.5 24)" fill={color} />
  {:else if id === 'ricochet_fletching'}
    <path d="M7 35L21 13L32 29L41 11" stroke={color} stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M35 12L41 11L42 17" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <circle cx="21" cy="13" r="3" fill={color} />
    <circle cx="32" cy="29" r="3" fill={color} />
  {:else if id === 'piercing_gale'}
    <path d="M5 24H41" stroke={color} stroke-width="3.6" stroke-linecap="square" />
    <path d="M33 15L42 24L33 33" stroke={color} stroke-width="3.2" stroke-linecap="square" />
    <path d="M10 16H24M14 32H28" stroke={color} stroke-width="2" stroke-linecap="square" opacity="0.65" />
  {:else if id === 'volley_fan'}
    <path d="M12 24L37 11M12 24H39M12 24L37 37" stroke={color} stroke-width="2.8" stroke-linecap="square" />
    <circle cx="11" cy="24" r="3.5" fill={color} />
  {:else if id === 'ember_tips'}
    <path d="M9 39L32 16" stroke={color} stroke-width="3" stroke-linecap="square" />
    <path d="M34 8L37 15L44 17L37 20L35 27L31 20L24 18L31 15L34 8Z" fill={color} />
  {:else if id === 'twin_cadence'}
    <path d="M10 18H36M28 11L36 18L28 25" stroke={color} stroke-width="2.8" stroke-linecap="square" />
    <path d="M38 30H12M20 23L12 30L20 37" stroke={color} stroke-width="2.8" stroke-linecap="square" opacity="0.7" />
  {:else if id === 'mark_of_ruin'}
    <path d="M24 7L39 24L24 41L9 24L24 7Z" stroke={color} stroke-width="2.8" />
    <circle cx="24" cy="24" r="5" fill={color} />
    <path d="M24 12V17M24 31V36" stroke={color} stroke-width="2" />
  {:else if id === 'seismic_anvil'}
    <path d="M24 31V9" stroke={color} stroke-width="3.4" stroke-linecap="square" />
    <path d="M15 18L24 8L33 18" stroke={color} stroke-width="3.4" stroke-linecap="square" stroke-linejoin="miter" />
    <ellipse cx="24" cy="36" rx="15" ry="4.5" stroke={color} stroke-width="2.4" />
    <ellipse cx="24" cy="36" rx="8" ry="2.2" fill={color} opacity="0.55" />
  {:else if id === 'reapers_bell'}
    <path d="M9 39L39 9" stroke={color} stroke-width="3.6" stroke-linecap="square" />
    <path d="M24 15L26.5 21.5L33 24L26.5 26.5L24 33L21.5 26.5L15 24L21.5 21.5L24 15Z" fill={color} />
  {:else if id === 'chain_spark' || id === 'static_anklet'}
    <path d="M28 6L12 26H24L20 42L36 22H24L28 6Z" fill={color} opacity="0.92" />
  {:else if id === 'crimson_needle'}
    <path d="M10 38L36 12" stroke={color} stroke-width="3.2" stroke-linecap="square" />
    <path d="M31 12L38 10L36 17" fill={color} />
    <circle cx="15" cy="18" r="3.5" fill={color} opacity="0.7" />
    <circle cx="29" cy="35" r="4" fill={color} opacity="0.85" />
  {:else if id === 'shatter_gauntlet'}
    <path d="M24 24L10 10M24 24L38 12M24 24L40 34M24 24L10 38M24 24V7" stroke={color} stroke-width="2.6" stroke-linecap="square" />
    <rect x="19" y="19" width="10" height="10" transform="rotate(45 24 24)" fill={color} />
  {:else if id === 'vampiric_knot'}
    <path d="M24 39C24 39 10 30 10 19C10 13 15 9 20 11C22 12 24 14 24 14C24 14 26 12 28 11C33 9 38 13 38 19C38 30 24 39 24 39Z" stroke={color} stroke-width="2.8" fill={color} fill-opacity="0.2" />
  {:else if id === 'chrono_hourglass'}
    <path d="M13 8H35M13 40H35M15 8L24 24L15 40M33 8L24 24L33 40" stroke={color} stroke-width="2.8" stroke-linecap="square" />
    <path d="M19 36L24 29L29 36H19Z" fill={color} />
  {:else if id === 'twin_mirror'}
    <rect x="9" y="11" width="13" height="26" stroke={color} stroke-width="2.5" />
    <rect x="26" y="11" width="13" height="26" stroke={color} stroke-width="2.5" fill={color} fill-opacity="0.2" />
    <path d="M24 6V42" stroke={color} stroke-width="1.6" stroke-dasharray="3 3" opacity="0.6" />
  {:else if id === 'phoenix_ember'}
    <path d="M24 40C16 34 11 26 11 18C16 20 20 22 24 10C28 22 32 20 37 18C37 26 32 34 24 40Z" stroke={color} stroke-width="2.8" fill={color} fill-opacity="0.22" />
  {:else if id === 'weighted_whetstone'}
    <path d="M11 37L31 11L37 11L37 17L17 37H11Z" stroke={color} stroke-width="2.8" stroke-linejoin="miter" />
    <path d="M17 31L33 15" stroke={color} stroke-width="2" opacity="0.7" />
  {:else if id === 'quicksilver_charm'}
    <path d="M8 34H15V22H8V34Z" fill={color} opacity="0.38" />
    <path d="M19 34H26V15H19V34Z" fill={color} opacity="0.68" />
    <path d="M30 34H37V8H30V34Z" fill={color} />
  {:else if id === 'broadened_seal'}
    <path d="M8 34C10 19 22 10 38 11" stroke={color} stroke-width="3.6" stroke-linecap="square" />
    <path d="M16 37C18 27 26 20 38 20" stroke={color} stroke-width="2.2" stroke-linecap="square" opacity="0.55" />
  {:else if id === 'wind_sandals'}
    <path d="M9 12L21 24L9 36" stroke={color} stroke-width="2.6" stroke-linecap="square" opacity="0.35" />
    <path d="M19 12L31 24L19 36" stroke={color} stroke-width="3" stroke-linecap="square" opacity="0.68" />
    <path d="M29 12L41 24L29 36" stroke={color} stroke-width="3.6" stroke-linecap="square" />
  {:else if id === 'iron_bracer'}
    <path d="M24 7L39 14V25C39 33 32 39 24 42C16 39 9 33 9 25V14L24 7Z" stroke={color} stroke-width="2.8" fill={color} fill-opacity="0.16" />
  {:else if id === 'cracked_lens'}
    <circle cx="24" cy="24" r="14" stroke={color} stroke-width="2.6" />
    <path d="M24 7V15M24 33V41M7 24H15M33 24H41" stroke={color} stroke-width="2.4" />
    <circle cx="24" cy="24" r="4" fill={color} />
  {:else}
    <rect x="14" y="14" width="20" height="20" transform="rotate(45 24 24)" stroke={color} stroke-width="2.6" />
  {/if}
</svg>

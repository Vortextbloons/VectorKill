<script module lang="ts">
  import { MUTATION_ICONS } from './mutationIcons';

  // Silhouette, lit face, and engraved details in the shared 48-unit viewBox.
  const gear: Record<string, [string, string, string]> = {
    weighted_whetstone: ['M4 26 30 7 44 15V24L18 43 4 35Z', 'M4 26 30 7 44 15 18 34Z', 'M4 26 18 34 44 15M18 34V43M15 24 29 14'],
    quicksilver_charm: ['M18 5H30V13Q47 33 32 40Q24 45 16 40Q1 33 18 13Z', 'M24 15Q7 34 22 38L28 32 21 31 29 22Z', 'M16 12H32M21 6H27'],
    broadened_seal: ['M7 16 12 6H36L41 16 36 35 24 43 12 35Z', 'M7 16 12 6H36L41 16 24 25Z', 'M12 17 24 10 36 17 24 24ZM13 26 24 33 35 26'],
    wind_sandals: ['M7 11 21 8 25 24 40 29 43 37 8 40 5 33Z', 'M6 13 21 10 22 17 8 22ZM8 34 42 31 43 37 8 40Z', 'M10 20 25 27M10 30 22 19M29 26 26 32'],
    iron_bracer: ['M5 12 35 5 42 35 17 43Z', 'M5 12 16 9 26 40 17 43ZM28 7 35 5 42 35 35 37Z', 'M8 19 36 12M15 36 40 29M21 24 25 19 30 23 26 28Z'],
    cracked_lens: ['M37 30 45 39 39 45 30 36A17 17 0 1 1 37 30Z', 'M9 22A13 13 0 0 1 29 11L12 28Z', 'M25 6 20 18 27 22 17 36M20 18 10 17M31 35 36 30'],
    reapers_bell: ['M19 11V5H29V11Q38 14 38 27L44 35H4L10 27Q10 14 19 11ZM19 38H29Q24 48 19 38Z', 'M10 27Q11 12 24 12L19 27Z', 'M9 29H39M19 11H29'],
    chain_spark: ['M14 5H34V12H38V36H34V43H14V36H10V12H14Z', 'M10 12H38V17H10ZM10 31H38V36H10Z', 'M20 6V11M28 6V11M27 15 19 25H28L21 34'],
    crimson_needle: ['M4 44 31 8Q44 -2 43 12L39 17Z', 'M4 44 31 8 34 14Z', 'M34 14 39 9M36 11C12 0 3 15 14 21'],
    static_anklet: ['M4 17C4 1 44 1 44 17V25C44 41 4 41 4 25ZM10 16C10 9 38 9 38 16S10 23 10 16Z', 'M6 21 18 26V33L6 27ZM42 21 30 26V33L42 27Z', 'M25 23 18 34H27L22 43 34 30H25Z'],
    shatter_gauntlet: ['M9 42 11 31 4 21 9 16 15 22 12 9 18 7 21 16 20 5 27 4 29 15 30 7 36 8 36 17 40 12 44 16 36 32 37 42Z', 'M9 42 11 32H36L37 42ZM14 20 35 17 31 24 18 26Z', 'M12 32H36M25 19 22 24 27 25 23 31'],
    vampiric_knot: ['M24 5C18 14 11 20 11 28A13 13 0 0 0 37 28C37 20 30 14 24 5Z', 'M14 27A10 10 0 0 0 24 38V14Q16 20 14 27Z', 'M6 16Q15 24 24 19Q33 24 42 16M18 29A6 6 0 0 1 24 23M24 39V45'],
    seismic_anvil: ['M3 10H44V21H35Q25 32 39 35V41H12V35Q24 32 16 23Q6 21 3 10Z', 'M3 10H44V16H6ZM12 35H39V41H12Z', 'M16 22H34M8 31 4 38M40 31 44 38M24 3 20 8M24 3 28 8'],
    chrono_hourglass: ['M10 5H38V12H34Q34 20 28 24Q34 28 34 36H38V43H10V36H14Q14 28 20 24Q14 20 14 12H10Z', 'M10 5H38V11H10ZM10 37H38V43H10ZM15 36 24 28 33 36Z', 'M15 12H33M4 24A20 20 0 0 1 10 10M44 24A20 20 0 0 1 38 38'],
    twin_mirror: ['M6 7 24 12 42 7V37L24 43 6 37Z', 'M10 12 21 15V37L10 34ZM28 15 38 12V22L28 32Z', 'M24 12V43M12 25 18 19M31 33 37 27M4 22 1 25M44 22 47 25'],
    phoenix_ember: ['M4 20Q12 10 21 16L24 4 27 16Q36 10 44 20Q36 24 32 30L37 40 24 35 11 40 16 30Q12 24 4 20Z', 'M24 9 20 26 24 34 28 26Z', 'M12 20 18 22M36 20 30 22M24 38V44'],
    jade_ward: ['M24 4 41 12V28L24 44 7 28V12ZM24 15 16 20V26L24 33 32 26V20Z', 'M7 12 24 4 41 12 32 20 24 15 16 20Z', 'M24 4V15M7 28 16 26M32 26 41 28M24 33V44'],
    hunters_compass: ['M20 9V4H28V9A18 18 0 1 1 20 9Z', 'M12 38 20 22 36 14 28 30Z', 'M20 22 28 30M11 26H14M34 26H37M24 13V16M24 36V39'],
    ashen_talisman: ['M14 8H34L38 15 32 42H16L10 15Z', 'M14 8H34L38 15 10 15ZM18 34Q12 25 24 16Q36 25 30 34Z', 'M6 19Q3 28 10 35M42 19Q45 28 38 35M24 20 20 29H28L24 38'],
    storm_coil: ['M21 4H27L29 14H35V19H29L30 26H36V31H30L39 43H32L24 33 16 43H9L18 31H12V26H18L19 19H13V14H19Z', 'M19 14H29V19H19ZM18 26H30V31H18Z', 'M9 9 15 13 11 18M39 9 33 13 37 18M24 4A4 4 0 1 1 24 4.1'],
    catalyst_core: ['M24 3 41 18 35 41H13L7 18Z', 'M24 3 34 20 24 41 14 20Z', 'M7 18H41M13 41 24 20 35 41M14 9 19 13M34 9 29 13'],
    rift_pendulum: ['M21 4H27V21L39 30 24 45 9 30 21 21Z', 'M9 30 24 20V45Z', 'M9 30H39M24 20V43M6 11Q3 21 6 25M42 11Q45 21 42 25'],
  };

  // Item gear plus the filled-silhouette mutation icons from mutationIcons.ts.
  const filledIcons: Record<string, readonly [string, string, string]> = { ...gear, ...MUTATION_ICONS };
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
  {:else if filledIcons[id]}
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

<script lang="ts">
  import type { CharacterLoadoutSelection } from '../data/types';

  interface Props {
    characterId: string;
    size?: number;
    class?: string;
    loadout?: Partial<CharacterLoadoutSelection>;
  }

  let { characterId, size = 120, class: className = '', loadout }: Props = $props();

  const isShuriken = $derived(characterId === 'kensei' && loadout?.weapon === 'gale_shuriken');
  const isShadowEcho = $derived(characterId === 'kensei' && loadout?.passive === 'shadow_echo');
  const isRepeater = $derived(characterId === 'yumi' && loadout?.weapon === 'spirit_repeater');
  const isBackstep = $derived(characterId === 'yumi' && loadout?.ability1 === 'backstep_fan');
  const isPilebunker = $derived(characterId === 'raigo' && loadout?.weapon === 'furnace_pilebunker');
  const isVault = $derived(characterId === 'raigo' && loadout?.ability1 === 'afterburner_vault');
  const isThermal = $derived(characterId === 'kyoka' && loadout?.passive === 'refractive_overheat');
  const isConduit = $derived(characterId === 'kyoka' && loadout?.ability2 === 'prism_conduit');

  const kAccent = $derived(isShuriken ? '#06b6d4' : isShadowEcho ? '#818cf8' : '#38bdf8');
  const kBand = $derived(isShadowEcho ? '#6366f1' : isShuriken ? '#06b6d4' : '#ef4444');
  const kTip = $derived(isShadowEcho ? '#c7d2fe' : isShuriken ? '#a5f3fc' : '#fca5a5');
  const kyBand = $derived(isThermal ? '#d946ef' : '#22d3ee');
  const kyAura = $derived(isThermal ? '#d946ef' : '#22d3ee');
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 120 120"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  class={className}
  aria-hidden="true"
>
  {#if characterId === 'kyoka'}
    <!-- Ambient iridescent prism aura (shifts magenta under Refractive Overheat) -->
    <circle cx="60" cy="60" r="47" fill={kyAura} fill-opacity={isThermal ? 0.14 : 0.1} />
    <ellipse cx="58" cy="58" rx="44" ry="22" transform="rotate(-16 58 58)" stroke={isThermal ? '#f472b6' : '#a855f7'} stroke-opacity="0.42" stroke-dasharray="10 4 2 4" stroke-width="1.6" />
    <ellipse cx="58" cy="58" rx="38" ry="18" transform="rotate(14 58 58)" stroke={kyAura} stroke-opacity="0.38" stroke-width="1.3" />

    <!-- Refractive Overheat: Dorsal twin thermal cooling radiator fins (Cyan -> Indigo -> Magenta) -->
    {#if isThermal}
      <g>
        <path d="M40 50L19 26L25 22L45 46Z" fill="#1e1b4b" stroke="#22d3ee" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M38 56L14 40L19 35L42 52Z" fill="#1e1b4b" stroke="#818cf8" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M41 62L18 54L21 49L44 58Z" fill="#1e1b4b" stroke="#d946ef" stroke-width="1.6" stroke-linejoin="round" />
        <line x1="21" y1="25" x2="41" y2="47" stroke="#67e8f9" stroke-width="2" stroke-linecap="round" class="ignition" />
        <line x1="17" y1="38" x2="39" y2="54" stroke="#a5b4fc" stroke-width="2" stroke-linecap="round" class="ignition" />
        <line x1="20" y1="52" x2="41" y2="59" stroke="#f0abfc" stroke-width="2.2" stroke-linecap="round" class="ignition" />
      </g>
    {/if}

    <!-- Orbiting tri-crystal halo shards OR Prism Conduit floating tuning-fork spire -->
    {#if isConduit}
      <g transform="translate(22 30)">
        <line x1="0" y1="28" x2="0" y2="12" stroke="#1e1b4b" stroke-width="5" stroke-linecap="round" />
        <path d="M-7 -6V8C-7 13 7 13 7 8V-6" stroke="#1e1b4b" stroke-width="5" stroke-linecap="round" fill="none" />
        <path d="M-7 -6V8C-7 13 7 13 7 8V-6" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round" fill="none" />
        <line x1="0" y1="28" x2="0" y2="12" stroke="#67e8f9" stroke-width="2.2" stroke-linecap="round" />
        <circle cx="0" cy="1" r="4" fill="#d946ef" class="ignition" />
        <circle cx="0" cy="1" r="1.8" fill="#ffffff" />
      </g>
      <path d="M29 31L46 39L38 46L58 50" stroke="#67e8f9" stroke-width="1.6" stroke-dasharray="3 2" opacity="0.85" class="ignition" />
      <polygon points="94,25 99,33 94,41 89,33" fill="#d946ef" stroke="#ffffff" stroke-width="1.3" />
    {:else}
      <polygon points="24,42 30,52 24,62 18,52" fill="#22d3ee" stroke="#ffffff" stroke-width="1.4" />
      <polygon points="94,25 99,33 94,41 89,33" fill="#d946ef" stroke="#ffffff" stroke-width="1.3" />
      <polygon points="36,18 40,25 36,32 32,25" fill="#818cf8" stroke="#ffffff" stroke-width="1.2" />
    {/if}

    <!-- Flowing scarf ribbons -->
    <path d="M48 36C34 32 23 36 13 30" stroke={kyBand} stroke-width="5.2" stroke-linecap="round" />
    <path d="M48 39C35 45 25 49 16 56" stroke={isThermal ? '#f0abfc' : '#c084fc'} stroke-width="3.4" stroke-linecap="round" opacity="0.9" />

    <!-- Stickman body -->
    <path d="M50 72L36 99M50 72L68 99M50 72L51 48" stroke="#1e1b4b" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M50 72L36 99M50 72L68 99M50 72L51 48" stroke="#f1f5ff" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M51 50L58 58" stroke="#1e1b4b" stroke-width="7.2" stroke-linecap="round" />
    <path d="M51 50L58 58" stroke="#f1f5ff" stroke-width="3.6" stroke-linecap="round" />

    <!-- Prism sash & head -->
    <path d="M44 72H56" stroke={isThermal ? '#d946ef' : '#a855f7'} stroke-width="4" stroke-linecap="round" />
    <circle cx="52" cy="36" r="10.2" fill="#f1f5ff" stroke="#1e1b4b" stroke-width="2.5" />
    <path d="M42 34H62" stroke={kyBand} stroke-width="3.8" stroke-linecap="round" />
    <circle cx="56.5" cy="37" r="2.1" fill={isThermal ? '#f43f5e' : '#d946ef'} />

    <!-- Prism-Lock Rifle -->
    <g transform="translate(56 54) rotate(-14)">
      <path d="M-20 -3L-5 -3L-3 4L-18 8L-22 6Z" fill="#1e1b4b" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round" />
      <path d="M-21 -3L-19 7" stroke={kyBand} stroke-width="2.2" stroke-linecap="round" />
      <path d="M1 4L-3 14L2 14L6 4Z" fill="#1e1b4b" stroke="#0f172a" stroke-width="1.4" stroke-linejoin="round" />
      <path d="M6 5L11 5L11 9L6 9" fill="none" stroke="#94a3b8" stroke-width="1.2" stroke-linejoin="round" />
      {#if !isThermal}
        <polygon points="14,4 20,4 17,15 11,14" fill="#22d3ee" stroke="#1e1b4b" stroke-width="1.4" stroke-linejoin="round" />
        <polygon points="15,6 18,6 16.2,12.5 13.4,12" fill="#e0f2fe" opacity="0.85" />
      {:else}
        <!-- Thermal core capacitor replaces magazine -->
        <rect x="11" y="4" width="11" height="7" rx="2" fill="#1e1b4b" stroke="#d946ef" stroke-width="1.3" />
        <line x1="13" y1="7.5" x2="20" y2="7.5" stroke="#fef08a" stroke-width="2.2" stroke-linecap="round" class="ignition" />
      {/if}
      <path d="M-5 -4H26L28 0L26 5H-5Z" fill="#2e2a66" stroke="#1e1b4b" stroke-width="1.7" stroke-linejoin="round" />
      <polygon points="12,-2 19,-2 21,1 19,3.5 12,3.5 10,1" fill="#0f172a" stroke={kyBand} stroke-width="1.1" />
      <polygon points="15.5,-1.6 18.8,1 15.5,3.2 12.2,1" fill={isThermal ? '#fef08a' : '#d946ef'} />
      <path d="M5 -4V-7M17 -4V-7" stroke="#1e1b4b" stroke-width="2" />
      <rect x="2" y="-11.5" width="19" height="5" rx="1.4" fill="#1e1b4b" stroke="#0f172a" stroke-width="1.3" />
      <line x1="21" y1="-10.5" x2="21" y2="-7.5" stroke={kyBand} stroke-width="2.2" stroke-linecap="round" />
      <line x1="26" y1="-2" x2="48" y2="-2" stroke="#1e1b4b" stroke-width="3.6" stroke-linecap="round" />
      <line x1="26" y1="2.2" x2="45" y2="2.2" stroke="#1e1b4b" stroke-width="2.6" stroke-linecap="round" />
      <line x1="26" y1="-2" x2="48" y2="-2" stroke={isThermal ? '#f5d0fe' : '#e0f2fe'} stroke-width="1.4" stroke-linecap="round" />
      <line x1="26" y1="2.2" x2="44" y2="2.2" stroke={kyBand} stroke-width="1.2" stroke-linecap="round" />
      <path d="M47 -3.8L54 -2.4L54 2.8L47 3.6Z" fill="#1e1b4b" stroke={kyBand} stroke-width="1.1" stroke-linejoin="round" />
      <circle cx="55.5" cy="0.2" r={isThermal ? 4.4 : 3.4} fill={isThermal ? '#f43f5e' : '#a855f7'} opacity="0.85" />
      <circle cx="55.5" cy="0.2" r="1.8" fill="#ffffff" />
    </g>

    <path d="M51 51L78 51" stroke="#1e1b4b" stroke-width="6.8" stroke-linecap="round" />
    <path d="M51 51L78 51" stroke="#f1f5ff" stroke-width="3.4" stroke-linecap="round" />

  {:else if characterId === 'raigo'}
    <circle cx="60" cy="60" r="47" fill={isPilebunker ? '#f97316' : '#ff7a18'} fill-opacity=".14" />
    <ellipse cx="52" cy="101" rx="40" ry="5" fill="#070a0e" fill-opacity=".65" />
    <path d="M11 71A49 49 0 0 1 84 17M105 47A49 49 0 0 1 90 97" stroke={isVault ? '#fb923c' : '#ff7a18'} stroke-width="3" stroke-dasharray="14 4 3 4" opacity=".56" />

    <!-- Afterburner Vault: Oversized twin downward jump-jet pods with roaring flames -->
    {#if isVault}
      <g>
        <rect x="13" y="42" width="14" height="28" rx="3" fill="#273342" stroke="#0a0f17" stroke-width="2.5" transform="rotate(-10 20 56)" />
        <rect x="26" y="48" width="12" height="24" rx="3" fill="#374559" stroke="#0a0f17" stroke-width="2.4" transform="rotate(-6 32 60)" />
        <path class="ignition" d="M11 69L19 98L27 69Z" fill="#ff7a18" />
        <path d="M15 69L19 88L23 69Z" fill="#fef08a" />
        <path class="ignition" d="M25 72L31 95L37 72Z" fill="#ff7a18" />
        <path d="M28 72L31 86L34 72Z" fill="#fef08a" />
        <!-- Upward leap vector ring -->
        <ellipse cx="52" cy="101" rx="30" ry="4" stroke="#ff7a18" stroke-width="1.6" stroke-dasharray="5 3" opacity="0.85" />
      </g>
    {:else}
      <!-- Triple exhaust stack -->
      <path d="M32 65L15 42L21 38L30 48L22 30L29 27L37 45L33 25L40 24L46 54Z" fill="#273342" stroke="#0a0f17" stroke-width="3" stroke-linejoin="round" />
      <path d="M15 42L21 38M22 30L29 27M33 25L40 24" stroke="#ff7a18" stroke-width="3" />
    {/if}

    <g stroke-linejoin="round">
      <path class="cinders" d="M15 36L12 32M23 24L21 17M32 19L31 15M93 86L97 80M101 88L102 86M20 80L16 76" stroke="#ffd166" stroke-width="2" />

      <path d="M48 72L32 84L24 99H35M49 72L69 82L74 98H85M48 72L47 50L66 60" stroke="#090f17" stroke-width="13" stroke-linecap="round" />
      <path d="M48 72L32 84L24 99H35M49 72L69 82L74 98H85M48 72L47 50L66 60" stroke="#758498" stroke-width="7" stroke-linecap="round" />
      <path d="M20 98L26 86L35 90L33 95L39 98V103H20ZM66 86L76 83L80 94L88 97V102H71Z" fill="#283140" stroke="#0a0f17" stroke-width="2.5" />
      <path d="M26 89L34 92M68 89L77 86M21 101H38M72 100H87" stroke={isVault ? '#fef08a' : '#ff7a18'} stroke-width="2" />
      <path d="M32 48L40 43H55L63 49L55 73H40Z" fill="#374559" stroke="#0a0f17" stroke-width="3" />
      <path d="M45 53L57 51L53 65H47Z" fill="#ff7a18" />
      <path d="M48 55L53 54L51 61Z" fill="#fff4c4" />
      <path d="M40 70H55" stroke="#f36d19" stroke-width="4" />

      <!-- Welding mask -->
      <circle cx="49" cy="34" r="12" fill="#455266" stroke="#090f17" stroke-width="3" />
      <path d="M39 30Q46 20 56 26" stroke="#b7c3ce" stroke-width="2" />
      <path d="M39 31L63 30L62 39L45 41Z" fill="#ff6500" stroke="#0a0f17" stroke-width="2" />
      <path class="ignition" d="M44 34L61 33L60 36L46 37Z" fill="#fff6b7" />

      {#if isPilebunker}
        <!-- Furnace Pilebunker: Heavy Hydraulic Piston Gauntlet + Concussive Blast Cone -->
        <g transform="translate(64 58) rotate(-14)">
          <path d="M42 -18L58 0L42 18Z" fill="#ff7a18" fill-opacity="0.28" class="ignition" />
          <path d="M-10 -11H24V11H-10Z" fill="#273342" stroke="#0a0f17" stroke-width="2.6" />
          <path d="M-6 -8H20V-3H-6Z" fill="#64748b" />
          <line x1="2" y1="-10" x2="2" y2="10" stroke="#ff7a18" stroke-width="3.2" />
          <line x1="12" y1="-10" x2="12" y2="10" stroke="#ff7a18" stroke-width="3.2" />
          <!-- Twin hydraulic piston cylinders -->
          <rect x="-14" y="-14" width="18" height="6" rx="1.5" fill="#475569" stroke="#0a0f17" stroke-width="1.8" />
          <rect x="-14" y="8" width="18" height="6" rx="1.5" fill="#475569" stroke="#0a0f17" stroke-width="1.8" />
          <!-- Telescoping glowing spike -->
          <polygon points="24,-4 52,0 24,4" fill="#ff7a18" stroke="#0a0f17" stroke-width="1.8" />
          <polygon points="24,-1.8 48,0 24,1.8" fill="#fef08a" />
          <circle cx="52" cy="0" r="3" fill="#ffffff" class="ignition" />
        </g>
      {:else}
        <!-- Twin-band rocket maul -->
        <g transform="translate(87 33) rotate(35)">
          <path d="M0 5V68" stroke="#0a0f17" stroke-width="8" stroke-linecap="round" />
          <path d="M0 5V68" stroke="#acbbc5" stroke-width="3" />
          <path d="M-4 65H4" stroke="#ff7a18" stroke-width="4" />
          <path class="ignition" d="M-18 -7L-35 -4L-30 -1L-43 2L-19 7Z" fill="#ff7015" />
          <path d="M-19 -4L-32 1L-18 4Z" fill="#fff4bb" />
          <path d="M-23 -8H-15L-10 -13H11L15 -17H23V17H15L11 13H-10L-15 8H-23Z" fill="#344050" stroke="#090f17" stroke-width="3" />
          <path d="M-10 -11H12V-7H-13ZM16 -15H21V13L16 8Z" fill="#aab7c8" />
          <path d="M-20 -8V8M11 -12V12" stroke="#ff7a18" stroke-width="4" />
          <path d="M-9 0L-5 -7H3L7 0L3 7H-5Z" fill="#101722" stroke="#ff7a18" stroke-width="2" />
          <circle cx="-1" r="3.5" fill="#ffd166" />
          <path d="M-21 -6V6M11 -9V9" stroke="#fff6b7" stroke-width="1.4" />
        </g>
      {/if}

      <path d="M36 54L31 69L54 79" stroke="#0a0f17" stroke-width="13" />
      <path d="M36 54L31 69L54 79" stroke="#8492a1" stroke-width="7" />
      <path d="M24 57L28 46L39 44L45 50L40 61H28ZM33 75L39 63L58 72L60 80L54 86ZM57 61L64 51L74 58L70 68L62 69Z" fill="#354255" stroke="#090f17" stroke-width="2.6" />
      <path d="M27 54L31 48L39 47M41 66L36 76M47 69L42 79M61 62L66 55" stroke="#ff7a18" stroke-width="3" />
    </g>

  {:else if characterId === 'yumi'}
    <circle cx="60" cy="60" r="46" fill={isBackstep ? '#2dd4bf' : '#10b981'} fill-opacity="0.11" />
    <circle cx="60" cy="60" r="38" stroke={isBackstep ? '#2dd4bf' : '#34d399'} stroke-opacity="0.3" stroke-dasharray="5 5" stroke-width="1.2" />

    <!-- Backstep Fan: Fanned teal spirit-feather shoulder wings -->
    {#if isBackstep}
      <g>
        <path d="M46 49Q30 34 15 30" stroke="#064e3b" stroke-width="6" stroke-linecap="round" />
        <path d="M46 49Q30 34 15 30" stroke="#2dd4bf" stroke-width="2.8" stroke-linecap="round" />
        <path d="M45 53Q26 44 12 46" stroke="#064e3b" stroke-width="5.2" stroke-linecap="round" />
        <path d="M45 53Q26 44 12 46" stroke="#6ee7b7" stroke-width="2.4" stroke-linecap="round" />
        <path d="M46 57Q29 55 18 62" stroke="#064e3b" stroke-width="4.5" stroke-linecap="round" />
        <path d="M46 57Q29 55 18 62" stroke="#2dd4bf" stroke-width="2" stroke-linecap="round" />
        <!-- 5-arrow fan burst arcs -->
        <path d="M84 36L108 26M88 44L112 39M90 54L114 54M88 63L112 69M84 71L108 81" stroke="#6ee7b7" stroke-width="1.6" stroke-linecap="round" opacity="0.65" />
      </g>
    {/if}

    <!-- Flowing headband ribbons -->
    <path d="M51 35C38 32 28 38 18 33" stroke={isBackstep ? '#2dd4bf' : '#10b981'} stroke-width="5.5" stroke-linecap="round" />
    <path d="M51 37C39 42 29 45 20 50" stroke="#6ee7b7" stroke-width="3.6" stroke-linecap="round" opacity="0.85" />

    <!-- Back quiver -->
    <path d="M48 49L39 74" stroke="#064e3b" stroke-width="6.5" stroke-linecap="round" />
    <path d="M49 46L46 40M52 48L50 41" stroke="#6ee7b7" stroke-width="2" stroke-linecap="round" />

    <!-- Archer stickman body -->
    <path d="M52 72L40 99M52 72L68 99M52 72L54 49M54 49L76 55M54 49L44 58" stroke="#064e3b" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M52 72L40 99M52 72L68 99M52 72L54 49M54 49L76 55M54 49L44 58" stroke="#fefce8" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" />

    <!-- Backstep wind anklets -->
    {#if isBackstep}
      <ellipse cx="40" cy="96" rx="7" ry="2.6" stroke="#2dd4bf" stroke-width="2" />
      <ellipse cx="68" cy="96" rx="7" ry="2.6" stroke="#2dd4bf" stroke-width="2" />
    {/if}

    <!-- Sash & head -->
    <path d="M46 72H59" stroke={isBackstep ? '#2dd4bf' : '#10b981'} stroke-width="4" stroke-linecap="round" />
    <circle cx="55" cy="36" r="10.5" fill="#fefce8" stroke="#064e3b" stroke-width="2.6" />
    <path d="M45 34H65" stroke={isBackstep ? '#2dd4bf' : '#10b981'} stroke-width="4" stroke-linecap="round" />
    <circle cx="59.5" cy="37" r="2" fill={isRepeater ? '#fef08a' : '#34d399'} />

    {#if isRepeater}
      <!-- Spirit Repeater: Sleek horizontal 3-bolt crossbow -->
      <g transform="translate(56 54) rotate(-8)">
        <line x1="-6" y1="0" x2="36" y2="0" stroke="#064e3b" stroke-width="7" stroke-linecap="round" />
        <line x1="-2" y1="0" x2="35" y2="0" stroke="#ecfdf5" stroke-width="2.6" stroke-linecap="round" />
        <!-- Twin crossbow limbs -->
        <path d="M22 -20Q36 0 22 20" stroke="#064e3b" stroke-width="6" fill="none" stroke-linecap="round" />
        <path d="M22 -20Q36 0 22 20" stroke="#10b981" stroke-width="2.8" fill="none" stroke-linecap="round" />
        <path d="M22 -20L6 0L22 20" stroke="#ecfdf5" stroke-width="1.3" fill="none" opacity="0.85" />
        <!-- 3-bolt magazine rail pips -->
        <circle cx="10" cy="-5" r="2.2" fill="#fef08a" />
        <circle cx="16" cy="-5" r="2.2" fill="#6ee7b7" />
        <circle cx="22" cy="-5" r="2.2" fill="#6ee7b7" />
        <!-- Loaded bolt tip -->
        <line x1="8" y1="0" x2="48" y2="0" stroke="#fef08a" stroke-width="2.4" stroke-linecap="round" />
        <polygon points="44,-4 52,0 44,4" fill="#34d399" />
      </g>
    {:else}
      <!-- Glowing Recurve Spirit Bow -->
      <path d="M68 25C86 38 92 55 88 73C84 82 74 88 66 90" stroke="#064e3b" stroke-width="6" stroke-linecap="round" />
      <path d="M68 25C86 38 92 55 88 73C84 82 74 88 66 90" stroke="#34d399" stroke-width="3" stroke-linecap="round" />
      <path d="M68 25L45 58L66 90" stroke="#ecfdf5" stroke-width="1.6" opacity="0.88" />
      <path d="M45 58L104 53" stroke="#ecfdf5" stroke-width="2.5" stroke-linecap="round" />
      <path d="M97 47L107 53L97 59" fill="#34d399" />
      <circle cx="104" cy="53" r="4" fill="#a7f3d0" opacity="0.7" />
    {/if}

  {:else}
    <!-- KENSEI -->
    <circle cx="60" cy="60" r="46" fill={kAccent} fill-opacity={isShadowEcho ? 0.14 : 0.1} />

    {#if isShuriken}
      <!-- Dual sweeping curving shuriken arc trails -->
      <path d="M18 82Q50 20 100 30" stroke="#06b6d4" stroke-opacity="0.34" stroke-width="7" stroke-linecap="round" />
      <path d="M22 76Q54 26 98 32" stroke="#67e8f9" stroke-opacity="0.85" stroke-width="2.4" stroke-linecap="round" />
      <path d="M24 94Q62 72 104 56" stroke="#22d3ee" stroke-opacity="0.45" stroke-width="4" stroke-linecap="round" />
    {:else}
      <!-- Kinetic slash crescent arc behind ronin -->
      <path d="M22 92C28 50 56 22 99 19" stroke={kAccent} stroke-opacity="0.32" stroke-width="12" stroke-linecap="round" />
      <path d="M26 88C34 52 59 26 98 22" stroke={kAccent} stroke-opacity="0.78" stroke-width="4.5" stroke-linecap="round" />
      <path d="M36 80C44 54 64 32 97 24" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round" />
    {/if}

    <!-- Shadow Echo: Spectral offset wind-ghost silhouette + orbiting diamond echo orbs -->
    {#if isShadowEcho}
      <g opacity="0.52">
        <path d="M36 74L22 99M36 74L54 99M36 74L40 52" stroke="#818cf8" stroke-width="6.5" stroke-linecap="round" />
        <circle cx="41" cy="39" r="9.5" fill="#818cf8" stroke="#c7d2fe" stroke-width="1.6" />
        <path d="M28 38C18 33 10 38 4 32" stroke="#a5b4fc" stroke-width="3.6" stroke-linecap="round" />
      </g>
      <polygon points="24,28 29,36 24,44 19,36" fill="#c084fc" stroke="#ffffff" stroke-width="1.2" class="ignition" />
      <polygon points="92,22 96,28 92,34 88,28" fill="#818cf8" stroke="#ffffff" stroke-width="1.1" class="ignition" />
    {/if}

    <!-- Twin flowing headband ribbons -->
    <path d="M51 35C36 28 24 36 14 29" stroke={kBand} stroke-width="5.8" stroke-linecap="round" />
    <path d="M50 38C36 44 26 49 17 56" stroke={kTip} stroke-width="3.6" stroke-linecap="round" opacity="0.9" />

    <!-- Back scabbard OR ninja kunai bandolier -->
    {#if isShuriken}
      <path d="M44 48L62 72" stroke="#0f172a" stroke-width="4.2" stroke-linecap="round" />
      <line x1="46" y1="53" x2="50" y2="62" stroke="#06b6d4" stroke-width="2.4" stroke-linecap="round" />
      <line x1="51" y1="59" x2="55" y2="68" stroke="#67e8f9" stroke-width="2.4" stroke-linecap="round" />
      <line x1="56" y1="65" x2="60" y2="74" stroke="#06b6d4" stroke-width="2.4" stroke-linecap="round" />
    {:else}
      <path d="M46 47L30 78" stroke="#0f172a" stroke-width="5" stroke-linecap="round" />
      <path d="M46 47L30 78" stroke={kBand} stroke-width="1.6" stroke-linecap="round" />
    {/if}

    <!-- Ronin stickman body -->
    <path d="M52 72L36 99M52 72L73 99M52 72L56 49M56 49L78 58M56 49L40 60" stroke="#0f172a" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M52 72L36 99M52 72L73 99M52 72L56 49M56 49L78 58M56 49L40 60" stroke="#f8fafc" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" />

    <!-- Sash & head -->
    <path d="M46 72H59" stroke={kBand} stroke-width="4.2" stroke-linecap="round" />
    <circle cx="57" cy="36" r="10.5" fill="#f8fafc" stroke="#0f172a" stroke-width="2.6" />
    <path d="M47 34H67" stroke={kBand} stroke-width="4.2" stroke-linecap="round" />
    <circle cx="62" cy="37" r="2" fill={kAccent} />

    {#if isShuriken}
      <!-- Spinning 4-blade Gale Shuriken held at throwing hand + trailing flying star -->
      <g transform="translate(88 50)">
        <g class="shuriken-spin">
          <path d="M0 -15L4 -4L15 0L4 4L0 15L-4 4L-15 0L-4 -4Z" fill="#06b6d4" stroke="#ecfeff" stroke-width="1.4" stroke-linejoin="round" />
          <circle cx="0" cy="0" r="3.4" fill="#0f172a" stroke="#ffffff" stroke-width="1.1" />
        </g>
      </g>
      <g transform="translate(103 31) scale(0.55)">
        <path d="M0 -14L4 -4L14 0L4 4L0 14L-4 4L-14 0L-4 -4Z" fill="#67e8f9" stroke="#ffffff" stroke-width="1.5" />
      </g>
    {:else}
      <!-- Katana blade -->
      <path d="M74 52L80 65" stroke="#fbbf24" stroke-width="3.2" stroke-linecap="round" />
      <path d="M78 58L108 32" stroke={kAccent} stroke-width="5" stroke-linecap="round" />
      <path d="M78 58L108 32" stroke="#ffffff" stroke-width="2" stroke-linecap="round" />
    {/if}
  {/if}
</svg>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .ignition { animation: burn 1.45s ease-in-out infinite alternate; }
    .cinders { animation: vent 2.3s ease-out infinite; }
    .shuriken-spin {
      transform-origin: 0px 0px;
      animation: spinStar 2.6s linear infinite;
    }
    @keyframes burn {
      from { opacity: .75; }
      to { filter: drop-shadow(0 0 3px #ff9722); }
    }
    @keyframes vent {
      0% { opacity: 0; }
      22% { opacity: 1; }
      100% { opacity: 0; transform: translate(-3px, -10px); }
    }
    @keyframes spinStar {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
  }
</style>

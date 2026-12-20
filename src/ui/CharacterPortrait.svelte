<script lang="ts">
  interface Props {
    characterId: string;
    size?: number;
    class?: string;
  }

  let { characterId, size = 120, class: className = '' }: Props = $props();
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
  {#if characterId === 'raigo'}
    <circle cx="60" cy="60" r="47" fill="#ff7a18" fill-opacity=".12" />
    <ellipse cx="52" cy="101" rx="40" ry="5" fill="#070a0e" fill-opacity=".65" />
    <path d="M11 71A49 49 0 0 1 84 17M105 47A49 49 0 0 1 90 97" stroke="#ff7a18" stroke-width="3" stroke-dasharray="14 4 3 4" opacity=".52" />

    <!-- Triple exhaust stack and cinders -->
    <g stroke-linejoin="round">
      <path d="M32 65L15 42L21 38L30 48L22 30L29 27L37 45L33 25L40 24L46 54Z" fill="#273342" stroke="#0a0f17" stroke-width="3" />
      <path d="M15 42L21 38M22 30L29 27M33 25L40 24" stroke="#ff7a18" stroke-width="3" />
      <path class="cinders" d="M15 36L12 32M23 24L21 17M32 19L31 15M93 86L97 80M101 88L102 86M20 80L16 76" stroke="#ffd166" stroke-width="2" />

      <!-- Braced legs, steel toe caps and furnace breastplate -->
      <path d="M48 72L32 84L24 99H35M49 72L69 82L74 98H85M48 72L47 50L66 60" stroke="#090f17" stroke-width="13" stroke-linecap="round" />
      <path d="M48 72L32 84L24 99H35M49 72L69 82L74 98H85M48 72L47 50L66 60" stroke="#758498" stroke-width="7" stroke-linecap="round" />
      <path d="M20 98L26 86L35 90L33 95L39 98V103H20ZM66 86L76 83L80 94L88 97V102H71Z" fill="#283140" stroke="#0a0f17" stroke-width="2.5" />
      <path d="M26 89L34 92M68 89L77 86M21 101H38M72 100H87" stroke="#ff7a18" stroke-width="2" />
      <path d="M32 48L40 43H55L63 49L55 73H40Z" fill="#374559" stroke="#0a0f17" stroke-width="3" />
      <path d="M45 53L57 51L53 65H47Z" fill="#ff7a18" />
      <path d="M48 55L53 54L51 61Z" fill="#fff4c4" />
      <path d="M40 70H55" stroke="#f36d19" stroke-width="4" />

      <!-- Welding mask -->
      <circle cx="49" cy="34" r="12" fill="#455266" stroke="#090f17" stroke-width="3" />
      <path d="M39 30Q46 20 56 26" stroke="#b7c3ce" stroke-width="2" />
      <path d="M39 31L63 30L62 39L45 41Z" fill="#ff6500" stroke="#0a0f17" stroke-width="2" />
      <path class="ignition" d="M44 34L61 33L60 36L46 37Z" fill="#fff6b7" />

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

      <!-- Shoulder guard and two-handed grip -->
      <path d="M36 54L31 69L54 79" stroke="#0a0f17" stroke-width="13" />
      <path d="M36 54L31 69L54 79" stroke="#8492a1" stroke-width="7" />
      <path d="M24 57L28 46L39 44L45 50L40 61H28ZM33 75L39 63L58 72L60 80L54 86ZM57 61L64 51L74 58L70 68L62 69Z" fill="#354255" stroke="#090f17" stroke-width="2.6" />
      <path d="M27 54L31 48L39 47M41 66L36 76M47 69L42 79M61 62L66 55" stroke="#ff7a18" stroke-width="3" />
      <path d="M50 73L56 76M67 59L71 61" stroke="#cbd5e1" stroke-width="2" />
    </g>
  {:else if characterId === 'yumi'}
    <!-- Ambient emerald focus aura -->
    <circle cx="60" cy="60" r="46" fill="#10b981" fill-opacity="0.1" />
    <circle cx="60" cy="60" r="38" stroke="#34d399" stroke-opacity="0.28" stroke-dasharray="5 5" stroke-width="1.2" />

    <!-- Flowing emerald headband / scarf ribbons -->
    <path d="M51 35C38 32 28 38 18 33" stroke="#10b981" stroke-width="5.5" stroke-linecap="round" />
    <path d="M51 37C39 42 29 45 20 50" stroke="#6ee7b7" stroke-width="3.6" stroke-linecap="round" opacity="0.85" />

    <!-- Back quiver -->
    <path d="M48 49L39 74" stroke="#064e3b" stroke-width="6.5" stroke-linecap="round" />
    <path d="M49 46L46 40M52 48L50 41" stroke="#6ee7b7" stroke-width="2" stroke-linecap="round" />

    <!-- Archer stickman body -->
    <path d="M52 72L40 99M52 72L68 99M52 72L54 49M54 49L76 55M54 49L44 58" stroke="#064e3b" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M52 72L40 99M52 72L68 99M52 72L54 49M54 49L76 55M54 49L44 58" stroke="#fefce8" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" />

    <!-- Sash & head -->
    <path d="M46 72H59" stroke="#10b981" stroke-width="4" stroke-linecap="round" />
    <circle cx="55" cy="36" r="10.5" fill="#fefce8" stroke="#064e3b" stroke-width="2.6" />
    <path d="M45 34H65" stroke="#10b981" stroke-width="4" stroke-linecap="round" />
    <circle cx="59.5" cy="37" r="2" fill="#34d399" />

    <!-- Glowing Recurve Spirit Bow -->
    <path d="M68 25C86 38 92 55 88 73C84 82 74 88 66 90" stroke="#064e3b" stroke-width="6" stroke-linecap="round" />
    <path d="M68 25C86 38 92 55 88 73C84 82 74 88 66 90" stroke="#34d399" stroke-width="3" stroke-linecap="round" />
    <!-- Drawn string -->
    <path d="M68 25L45 58L66 90" stroke="#ecfdf5" stroke-width="1.6" opacity="0.88" />
    <!-- Spirit arrow nocked -->
    <path d="M45 58L104 53" stroke="#ecfdf5" stroke-width="2.5" stroke-linecap="round" />
    <path d="M97 47L107 53L97 59" fill="#34d399" />
    <circle cx="104" cy="53" r="4" fill="#a7f3d0" opacity="0.7" />
  {:else}
    <!-- Ambient wind-blade aura -->
    <circle cx="60" cy="60" r="46" fill="#38bdf8" fill-opacity="0.1" />
    <!-- Kinetic slash crescent arc behind ronin -->
    <path d="M22 92C28 50 56 22 99 19" stroke="#38bdf8" stroke-opacity="0.32" stroke-width="12" stroke-linecap="round" />
    <path d="M26 88C34 52 59 26 98 22" stroke="#38bdf8" stroke-opacity="0.78" stroke-width="4.5" stroke-linecap="round" />
    <path d="M36 80C44 54 64 32 97 24" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round" />

    <!-- Twin flowing crimson headband ribbons -->
    <path d="M51 35C36 28 24 36 14 29" stroke="#ef4444" stroke-width="5.8" stroke-linecap="round" />
    <path d="M50 38C36 44 26 49 17 56" stroke="#fca5a5" stroke-width="3.6" stroke-linecap="round" opacity="0.88" />

    <!-- Back scabbard -->
    <path d="M46 47L30 78" stroke="#0f172a" stroke-width="5" stroke-linecap="round" />
    <path d="M46 47L30 78" stroke="#ef4444" stroke-width="1.6" stroke-linecap="round" />

    <!-- Ronin stickman body -->
    <path d="M52 72L36 99M52 72L73 99M52 72L56 49M56 49L78 58M56 49L40 60" stroke="#0f172a" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M52 72L36 99M52 72L73 99M52 72L56 49M56 49L78 58M56 49L40 60" stroke="#f8fafc" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" />

    <!-- Crimson sash & head -->
    <path d="M46 72H59" stroke="#ef4444" stroke-width="4.2" stroke-linecap="round" />
    <circle cx="57" cy="36" r="10.5" fill="#f8fafc" stroke="#0f172a" stroke-width="2.6" />
    <path d="M47 34H67" stroke="#ef4444" stroke-width="4.2" stroke-linecap="round" />
    <circle cx="62" cy="37" r="2" fill="#38bdf8" />

    <!-- Katana blade -->
    <path d="M74 52L80 65" stroke="#fbbf24" stroke-width="3.2" stroke-linecap="round" />
    <path d="M78 58L108 32" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" />
    <path d="M78 58L108 32" stroke="#ffffff" stroke-width="2" stroke-linecap="round" />
  {/if}
</svg>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .ignition { animation: burn 1.45s ease-in-out infinite alternate; }
    .cinders { animation: vent 2.3s ease-out infinite; }
    @keyframes burn {
      from { opacity: .75; }
      to { filter: drop-shadow(0 0 3px #ff9722); }
    }
    @keyframes vent {
      0% { opacity: 0; }
      22% { opacity: 1; }
      100% { opacity: 0; transform: translate(-3px, -10px); }
    }
  }
</style>

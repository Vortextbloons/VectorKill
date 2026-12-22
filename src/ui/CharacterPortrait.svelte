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
  {#if characterId === 'kyoka'}
    <!-- Ambient iridescent cyan-violet prism aura -->
    <circle cx="60" cy="60" r="47" fill="#22d3ee" fill-opacity="0.1" />
    <ellipse cx="58" cy="58" rx="44" ry="22" transform="rotate(-16 58 58)" stroke="#a855f7" stroke-opacity="0.38" stroke-dasharray="10 4 2 4" stroke-width="1.6" />
    <ellipse cx="58" cy="58" rx="38" ry="18" transform="rotate(14 58 58)" stroke="#22d3ee" stroke-opacity="0.35" stroke-width="1.3" />

    <!-- Orbiting tri-crystal halo shards -->
    <polygon points="24,42 30,52 24,62 18,52" fill="#22d3ee" stroke="#ffffff" stroke-width="1.4" />
    <polygon points="94,25 99,33 94,41 89,33" fill="#d946ef" stroke="#ffffff" stroke-width="1.3" />
    <polygon points="36,18 40,25 36,32 32,25" fill="#818cf8" stroke="#ffffff" stroke-width="1.2" />

    <!-- Flowing cyan-violet prism scarf ribbons -->
    <path d="M48 36C34 32 23 36 13 30" stroke="#22d3ee" stroke-width="5.2" stroke-linecap="round" />
    <path d="M48 39C35 45 25 49 16 56" stroke="#c084fc" stroke-width="3.4" stroke-linecap="round" opacity="0.9" />

    <!-- Stickman body (cool pearl white with deep indigo outline) -->
    <path d="M50 72L36 99M50 72L68 99M50 72L51 48" stroke="#1e1b4b" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M50 72L36 99M50 72L68 99M50 72L51 48" stroke="#f1f5ff" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
    <!-- Rear arm bracing grip -->
    <path d="M51 50L58 58" stroke="#1e1b4b" stroke-width="7.2" stroke-linecap="round" />
    <path d="M51 50L58 58" stroke="#f1f5ff" stroke-width="3.6" stroke-linecap="round" />

    <!-- Prism sash & head -->
    <path d="M44 72H56" stroke="#a855f7" stroke-width="4" stroke-linecap="round" />
    <circle cx="52" cy="36" r="10.2" fill="#f1f5ff" stroke="#1e1b4b" stroke-width="2.5" />
    <path d="M42 34H62" stroke="#22d3ee" stroke-width="3.8" stroke-linecap="round" />
    <circle cx="56.5" cy="37" r="2.1" fill="#d946ef" />

    <!-- Prism-Lock Rifle (stock, grip, receiver, holo scope, crystal mag, twin-rail barrel, muzzle brake) -->
    <g transform="translate(56 54) rotate(-14)">
      <!-- Buttstock & shoulder pad -->
      <path d="M-20 -3L-5 -3L-3 4L-18 8L-22 6Z" fill="#1e1b4b" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round" />
      <path d="M-21 -3L-19 7" stroke="#22d3ee" stroke-width="2.2" stroke-linecap="round" />
      <!-- Pistol grip & trigger guard -->
      <path d="M1 4L-3 14L2 14L6 4Z" fill="#1e1b4b" stroke="#0f172a" stroke-width="1.4" stroke-linejoin="round" />
      <path d="M6 5L11 5L11 9L6 9" fill="none" stroke="#94a3b8" stroke-width="1.2" stroke-linejoin="round" />
      <!-- Angled crystal magazine -->
      <polygon points="14,4 20,4 17,15 11,14" fill="#22d3ee" stroke="#1e1b4b" stroke-width="1.4" stroke-linejoin="round" />
      <polygon points="15,6 18,6 16.2,12.5 13.4,12" fill="#e0f2fe" opacity="0.85" />
      <!-- Main receiver body -->
      <path d="M-5 -4H26L28 0L26 5H-5Z" fill="#2e2a66" stroke="#1e1b4b" stroke-width="1.7" stroke-linejoin="round" />
      <path d="M-3 -2H23" stroke="#94a3b8" stroke-width="1" opacity="0.7" />
      <!-- Recessed glowing prism chamber window -->
      <polygon points="12,-2 19,-2 21,1 19,3.5 12,3.5 10,1" fill="#0f172a" stroke="#67e8f9" stroke-width="1.1" />
      <polygon points="15.5,-1.6 18.8,1 15.5,3.2 12.2,1" fill="#d946ef" />
      <!-- Raised holo-optic scope -->
      <path d="M5 -4V-7M17 -4V-7" stroke="#1e1b4b" stroke-width="2" />
      <rect x="2" y="-11.5" width="19" height="5" rx="1.4" fill="#1e1b4b" stroke="#0f172a" stroke-width="1.3" />
      <line x1="21" y1="-10.5" x2="21" y2="-7.5" stroke="#22d3ee" stroke-width="2.2" stroke-linecap="round" />
      <line x1="4" y1="-9.5" x2="18" y2="-9.5" stroke="#a855f7" stroke-width="1.1" opacity="0.8" />
      <!-- Slender twin-rail barrel shroud with cooling vents -->
      <line x1="26" y1="-2" x2="48" y2="-2" stroke="#1e1b4b" stroke-width="3.6" stroke-linecap="round" />
      <line x1="26" y1="2.2" x2="45" y2="2.2" stroke="#1e1b4b" stroke-width="2.6" stroke-linecap="round" />
      <line x1="26" y1="-2" x2="48" y2="-2" stroke="#e0f2fe" stroke-width="1.4" stroke-linecap="round" />
      <line x1="26" y1="2.2" x2="44" y2="2.2" stroke="#67e8f9" stroke-width="1.2" stroke-linecap="round" />
      <line x1="31" y1="-1" x2="31" y2="1.6" stroke="#a855f7" stroke-width="1.3" />
      <line x1="36" y1="-1" x2="36" y2="1.6" stroke="#a855f7" stroke-width="1.3" />
      <line x1="41" y1="-1" x2="41" y2="1.6" stroke="#a855f7" stroke-width="1.3" />
      <!-- Flared hard-light muzzle brake & tip glow -->
      <path d="M47 -3.8L54 -2.4L54 2.8L47 3.6Z" fill="#1e1b4b" stroke="#67e8f9" stroke-width="1.1" stroke-linejoin="round" />
      <circle cx="55.5" cy="0.2" r="3.4" fill="#a855f7" opacity="0.8" />
      <circle cx="55.5" cy="0.2" r="1.6" fill="#ffffff" />
    </g>

    <!-- Front support arm holding rifle handguard -->
    <path d="M51 51L78 51" stroke="#1e1b4b" stroke-width="6.8" stroke-linecap="round" />
    <path d="M51 51L78 51" stroke="#f1f5ff" stroke-width="3.4" stroke-linecap="round" />
  {:else if characterId === 'raigo'}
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

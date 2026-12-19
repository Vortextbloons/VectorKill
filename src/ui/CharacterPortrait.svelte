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
  {#if characterId === 'yumi'}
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

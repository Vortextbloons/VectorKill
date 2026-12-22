<script lang="ts">
  import UpgradeIcon from './UpgradeIcon.svelte';

  let { id, color, compact = false, hero = false }: { id: string; color: string; compact?: boolean; hero?: boolean } = $props();
</script>

<span class={["relic", { compact, hero }]} style:color aria-hidden="true">
  <span class="object">
    <UpgradeIcon {id} {color} size={hero ? 92 : compact ? 32 : 66} />
  </span>
</span>

<style>
  .relic {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: 100%;
    height: 106px;
    background: radial-gradient(ellipse closest-side, color-mix(in srgb, currentColor 24%, transparent), transparent 100%);
  }
  .relic::before, .relic::after {
    content: '';
    position: absolute;
    border: 1px solid;
    pointer-events: none;
  }
  .relic::before {
    width: 88px;
    height: 88px;
    border-radius: 50%;
    opacity: .38;
    box-shadow: 0 0 0 4px #090c1280, 0 0 0 5px currentColor;
  }
  .relic::after {
    width: 70px;
    height: 70px;
    transform: rotate(45deg);
    opacity: .55;
    background: #10111b;
  }
  .object {
    z-index: 1;
    filter: drop-shadow(0 4px 3px #000);
  }
  .compact { width: 48px; height: 48px; }
  .compact::before { width: 38px; height: 38px; }
  .compact::after { width: 32px; height: 32px; }
  /* Hero medallion for the single-item chest reveal: a larger relic on its seal rings. */
  .hero { width: 184px; height: 184px; }
  .hero::before { width: 132px; height: 132px; opacity: .5; box-shadow: 0 0 0 6px #090c1280, 0 0 0 7px currentColor; }
  .hero::after { width: 106px; height: 106px; }
  @media (prefers-reduced-motion: no-preference) {
    .object { animation: uncover .45s cubic-bezier(.2,.8,.3,1.4) both; }
    @keyframes uncover {
      from { transform: translateY(8px) scale(.55) rotate(-15deg); filter: brightness(3); }
    }
  }
</style>

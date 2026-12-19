import type { MapConfig, MapZoneConfig, PillarConfig } from './types';

function makePillar(
  id: number,
  x: number,
  y: number,
  radius: number,
  height: number,
  maxHp: number,
  sideAColor?: number,
  sideBColor?: number,
  topColor?: number,
  accentColor?: number,
): PillarConfig {
  return { id, x, y, radius, height, maxHp, sideAColor, sideBColor, topColor, accentColor };
}

const FORGE_STYLE = [0x3b2626, 0x261717, 0x573633, 0xf97316] as const;
const GARDEN_STYLE = [0x243b35, 0x172622, 0x365950, 0x10b981] as const;
const STORM_STYLE = [0x233046, 0x172030, 0x384e70, 0x38bdf8] as const;
const OSSUARY_STYLE = [0x3a3222, 0x262015, 0x574c34, 0xeab308] as const;
const SANCTUM_STYLE = [0x2f2642, 0x1e182b, 0x4b3d69, 0xc084fc] as const;

const PILLARS: PillarConfig[] = [
  // Sovereign Courtyard — 4 inner sparring ring lantern pillars
  makePillar(0, -520, -520, 48, 118, 95),
  makePillar(1, 520, -520, 48, 118, 95),
  makePillar(2, -520, 520, 48, 118, 95),
  makePillar(3, 520, 520, 48, 118, 95),

  // Crimson Forge (North, y < -1050) — 6 anvil buttresses
  makePillar(4, -440, -1420, 50, 128, 115, ...FORGE_STYLE),
  makePillar(5, 440, -1420, 50, 128, 115, ...FORGE_STYLE),
  makePillar(6, -620, -1900, 56, 144, 130, ...FORGE_STYLE),
  makePillar(7, 620, -1900, 56, 144, 130, ...FORGE_STYLE),
  makePillar(8, -380, -2460, 48, 120, 105, ...FORGE_STYLE),
  makePillar(9, 380, -2460, 48, 120, 105, ...FORGE_STYLE),

  // Jade Garden (South, y > 1050) — 6 carved garden lantern pillars
  makePillar(10, -440, 1420, 46, 108, 100, ...GARDEN_STYLE),
  makePillar(11, 440, 1420, 46, 108, 100, ...GARDEN_STYLE),
  makePillar(12, -640, 1920, 52, 124, 115, ...GARDEN_STYLE),
  makePillar(13, 640, 1920, 52, 124, 115, ...GARDEN_STYLE),
  makePillar(14, -380, 2460, 46, 112, 95, ...GARDEN_STYLE),
  makePillar(15, 380, 2460, 46, 112, 95, ...GARDEN_STYLE),

  // Storm Bastion (East, x > 1050) — 6 tall conductive obelisks
  makePillar(16, 1420, -440, 44, 152, 110, ...STORM_STYLE),
  makePillar(17, 1420, 440, 44, 152, 110, ...STORM_STYLE),
  makePillar(18, 1920, -620, 48, 168, 125, ...STORM_STYLE),
  makePillar(19, 1920, 620, 48, 168, 125, ...STORM_STYLE),
  makePillar(20, 2460, -380, 42, 142, 100, ...STORM_STYLE),
  makePillar(21, 2460, 380, 42, 142, 100, ...STORM_STYLE),

  // Gilded Ossuary (West, x < -1050) — 6 grand colonnade pillars
  makePillar(22, -1420, -440, 50, 134, 115, ...OSSUARY_STYLE),
  makePillar(23, -1420, 440, 50, 134, 115, ...OSSUARY_STYLE),
  makePillar(24, -1900, -620, 54, 146, 130, ...OSSUARY_STYLE),
  makePillar(25, -1900, 620, 54, 146, 130, ...OSSUARY_STYLE),
  makePillar(26, -2460, -380, 48, 126, 105, ...OSSUARY_STYLE),
  makePillar(27, -2460, 380, 48, 126, 105, ...OSSUARY_STYLE),

  // 4 Corner Sanctums — paired guardian monoliths
  makePillar(28, -1720, -2120, 50, 150, 120, ...SANCTUM_STYLE),
  makePillar(29, -2120, -1720, 50, 150, 120, ...SANCTUM_STYLE),
  makePillar(30, 1720, -2120, 50, 150, 120, ...SANCTUM_STYLE),
  makePillar(31, 2120, -1720, 50, 150, 120, ...SANCTUM_STYLE),
  makePillar(32, -1720, 2120, 50, 150, 120, ...SANCTUM_STYLE),
  makePillar(33, -2120, 1720, 50, 150, 120, ...SANCTUM_STYLE),
  makePillar(34, 1720, 2120, 50, 150, 120, ...SANCTUM_STYLE),
  makePillar(35, 2120, 1720, 50, 150, 120, ...SANCTUM_STYLE),
];

export const DOJO_MAP: MapConfig = {
  id: 'obsidian_dojo',
  name: 'Grand Obsidian Compound',
  width: 5600,
  height: 5600,
  halfWidth: 2800,
  halfHeight: 2800,
  tileSize: 140,
  palette: {
    voidBg: 0x07090e,
    floorBase: 0x151922,
    floorAlt: 0x1a1f2b,
    gridLine: 0x262d3d,
    gridAccent: 0x3b465e,
    borderGlow: 0xef4444,
    borderCore: 0xfca5a5,
    cornerLantern: 0xf59e0b,
    pillarSideA: 0x2b3242,
    pillarSideB: 0x1f2431,
    pillarTop: 0x434d63,
    pillarAccent: 0xef4444,
    pillarCrack: 0x0f1218,
    rubble: 0x3a4152,
  },
  // Specific outer zones listed before the courtyard fallback
  zones: [
    {
      id: 'crimson_forge',
      name: 'Crimson Forge',
      accentHex: '#f97316',
      accentColor: 0xf97316,
      minX: -1120,
      maxX: 1120,
      minY: -2800,
      maxY: -1050,
      floorBase: 0x1b1314,
      floorAlt: 0x231819,
      gridLine: 0x352222,
      gridAccent: 0x6b3224,
      ambientKind: 'ember',
    },
    {
      id: 'jade_garden',
      name: 'Jade Garden',
      accentHex: '#10b981',
      accentColor: 0x10b981,
      minX: -1120,
      maxX: 1120,
      minY: 1050,
      maxY: 2800,
      floorBase: 0x111c19,
      floorAlt: 0x162420,
      gridLine: 0x20352f,
      gridAccent: 0x2e5b4d,
      ambientKind: 'firefly',
    },
    {
      id: 'storm_bastion',
      name: 'Storm Bastion',
      accentHex: '#38bdf8',
      accentColor: 0x38bdf8,
      minX: 1050,
      maxX: 2800,
      minY: -1120,
      maxY: 1120,
      floorBase: 0x111724,
      floorAlt: 0x161f30,
      gridLine: 0x202e47,
      gridAccent: 0x2d4e78,
      ambientKind: 'spark',
    },
    {
      id: 'gilded_ossuary',
      name: 'Gilded Ossuary',
      accentHex: '#eab308',
      accentColor: 0xeab308,
      minX: -2800,
      maxX: -1050,
      minY: -1120,
      maxY: 1120,
      floorBase: 0x1c1812,
      floorAlt: 0x241f17,
      gridLine: 0x362f22,
      gridAccent: 0x63522b,
      ambientKind: 'gold',
    },
    {
      id: 'sanctum_nw',
      name: 'Ashwood Sanctum',
      accentHex: '#c084fc',
      accentColor: 0xc084fc,
      minX: -2800,
      maxX: -1120,
      minY: -2800,
      maxY: -1120,
      floorBase: 0x151320,
      floorAlt: 0x1c192a,
      gridLine: 0x2b2540,
      gridAccent: 0x524075,
      ambientKind: 'arcane',
    },
    {
      id: 'sanctum_ne',
      name: 'Tempest Sanctum',
      accentHex: '#c084fc',
      accentColor: 0xc084fc,
      minX: 1120,
      maxX: 2800,
      minY: -2800,
      maxY: -1120,
      floorBase: 0x151320,
      floorAlt: 0x1c192a,
      gridLine: 0x2b2540,
      gridAccent: 0x524075,
      ambientKind: 'arcane',
    },
    {
      id: 'sanctum_sw',
      name: 'Lotus Sanctum',
      accentHex: '#c084fc',
      accentColor: 0xc084fc,
      minX: -2800,
      maxX: -1120,
      minY: 1120,
      maxY: 2800,
      floorBase: 0x151320,
      floorAlt: 0x1c192a,
      gridLine: 0x2b2540,
      gridAccent: 0x524075,
      ambientKind: 'arcane',
    },
    {
      id: 'sanctum_se',
      name: 'Obsidian Sanctum',
      accentHex: '#c084fc',
      accentColor: 0xc084fc,
      minX: 1120,
      maxX: 2800,
      minY: 1120,
      maxY: 2800,
      floorBase: 0x151320,
      floorAlt: 0x1c192a,
      gridLine: 0x2b2540,
      gridAccent: 0x524075,
      ambientKind: 'arcane',
    },
    {
      id: 'courtyard',
      name: 'Sovereign Courtyard',
      accentHex: '#ef4444',
      accentColor: 0xef4444,
      minX: -2800,
      maxX: 2800,
      minY: -2800,
      maxY: 2800,
      floorBase: 0x151922,
      floorAlt: 0x1a1f2b,
      gridLine: 0x262d3d,
      gridAccent: 0x3b465e,
      ambientKind: 'ember',
    },
  ],
  pillars: PILLARS,
  // 4 sweeping cardinal Torii gates framing the causeways into each outer wing
  toriiGates: [
    { id: 0, x: 0, y: -1050, axis: 'x', span: 280, height: 158, color: 0x991b1b, accentColor: 0xf97316 },
    { id: 1, x: 0, y: 1050, axis: 'x', span: 280, height: 158, color: 0x0f5132, accentColor: 0x34d399 },
    { id: 2, x: 1050, y: 0, axis: 'y', span: 280, height: 158, color: 0x1e3a5f, accentColor: 0x38bdf8 },
    { id: 3, x: -1050, y: 0, axis: 'y', span: 280, height: 158, color: 0x6b4f15, accentColor: 0xfbbf24 },
  ],
  // 4 interactive district shrines (one anchoring each outer district)
  shrines: [
    {
      id: 'shrine_wrath',
      name: 'Forge Altar',
      kind: 'wrath',
      x: 0,
      y: -2060,
      radius: 108,
      chargeTime: 2.0,
      cooldown: 42,
      color: 0xf97316,
      accentHex: '#f97316',
    },
    {
      id: 'shrine_renewal',
      name: 'Jade Spring',
      kind: 'renewal',
      x: 0,
      y: 2060,
      radius: 108,
      chargeTime: 2.0,
      cooldown: 50,
      color: 0x10b981,
      accentHex: '#10b981',
    },
    {
      id: 'shrine_gale',
      name: 'Storm Conduit',
      kind: 'gale',
      x: 2060,
      y: 0,
      radius: 108,
      chargeTime: 2.0,
      cooldown: 40,
      color: 0x38bdf8,
      accentHex: '#38bdf8',
    },
    {
      id: 'shrine_bounty',
      name: 'Gilded Reliquary',
      kind: 'bounty',
      x: -2060,
      y: 0,
      radius: 108,
      chargeTime: 2.0,
      cooldown: 52,
      color: 0xfbbf24,
      accentHex: '#fbbf24',
    },
  ],
  // 8 Gale slipstream pads for exhilarating traversal across the grand compound
  windstreams: [
    { id: 0, x: 0, y: -1320, radius: 74, boostDuration: 2.5, cooldown: 5, color: 0xf97316 },
    { id: 1, x: 0, y: 1320, radius: 74, boostDuration: 2.5, cooldown: 5, color: 0x34d399 },
    { id: 2, x: 1320, y: 0, radius: 74, boostDuration: 2.5, cooldown: 5, color: 0x38bdf8 },
    { id: 3, x: -1320, y: 0, radius: 74, boostDuration: 2.5, cooldown: 5, color: 0xfbbf24 },
    { id: 4, x: -1620, y: -1620, radius: 72, boostDuration: 2.6, cooldown: 5, color: 0xc084fc },
    { id: 5, x: 1620, y: -1620, radius: 72, boostDuration: 2.6, cooldown: 5, color: 0xc084fc },
    { id: 6, x: -1620, y: 1620, radius: 72, boostDuration: 2.6, cooldown: 5, color: 0xc084fc },
    { id: 7, x: 1620, y: 1620, radius: 72, boostDuration: 2.6, cooldown: 5, color: 0xc084fc },
  ],
  // 12 respawning explosive powder braziers placed at flanks & corner sanctums
  braziers: [
    { id: 0, x: -300, y: -1660, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 1, x: 300, y: -1660, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 2, x: -300, y: 1660, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 3, x: 300, y: 1660, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 4, x: 1660, y: -300, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 5, x: 1660, y: 300, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 6, x: -1660, y: -300, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 7, x: -1660, y: 300, radius: 26, maxHp: 24, blastRadius: 235, blastDamage: 90, respawnTime: 35 },
    { id: 8, x: -2140, y: -2140, radius: 28, maxHp: 28, blastRadius: 260, blastDamage: 105, respawnTime: 35 },
    { id: 9, x: 2140, y: -2140, radius: 28, maxHp: 28, blastRadius: 260, blastDamage: 105, respawnTime: 35 },
    { id: 10, x: -2140, y: 2140, radius: 28, maxHp: 28, blastRadius: 260, blastDamage: 105, respawnTime: 35 },
    { id: 11, x: 2140, y: 2140, radius: 28, maxHp: 28, blastRadius: 260, blastDamage: 105, respawnTime: 35 },
  ],
  // Tranquil Jade Garden reflecting pools (purely visual ground depressions)
  waterPools: [
    { x: -640, y: 1580, halfW: 195, halfH: 130 },
    { x: 640, y: 1580, halfW: 195, halfH: 130 },
    { x: -640, y: 2360, halfW: 195, halfH: 120 },
    { x: 640, y: 2360, halfW: 195, halfH: 120 },
  ],
  // Recessed glowing magma conduits in Crimson Forge
  magmaChannels: [
    { x1: -240, y1: -1160, x2: -240, y2: -2680, width: 22 },
    { x1: 240, y1: -1160, x2: 240, y2: -2680, width: 22 },
    { x1: -980, y1: -1760, x2: -240, y2: -1760, width: 18 },
    { x1: 240, y1: -1760, x2: 980, y2: -1760, width: 18 },
    { x1: -920, y1: -2320, x2: -240, y2: -2320, width: 16 },
    { x1: 240, y1: -2320, x2: 920, y2: -2320, width: 16 },
  ],
};

export function getZoneAt(map: MapConfig, x: number, y: number): MapZoneConfig {
  const zones = map.zones;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i]!;
    if (x >= z.minX && x <= z.maxX && y >= z.minY && y <= z.maxY) {
      return z;
    }
  }
  return zones[zones.length - 1]!;
}

export const MAPS: Record<string, MapConfig> = {
  [DOJO_MAP.id]: DOJO_MAP,
};

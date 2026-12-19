import type { MapConfig } from './types';

export const DOJO_MAP: MapConfig = {
  id: 'obsidian_dojo',
  name: 'Obsidian Dojo',
  width: 2400,
  height: 2400,
  halfWidth: 1200,
  halfHeight: 1200,
  tileSize: 120,
  palette: {
    voidBg: 0x090b10,
    floorBase: 0x151922,
    floorAlt: 0x1a1f2b,
    gridLine: 0x262d3d,
    gridAccent: 0x353f55,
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
  // 8 symmetrical destructible dojo pillars (inner ring + outer corners)
  pillars: [
    { id: 0, x: -460, y: -460, radius: 46, height: 112, maxHp: 90 },
    { id: 1, x: 460, y: -460, radius: 46, height: 112, maxHp: 90 },
    { id: 2, x: -460, y: 460, radius: 46, height: 112, maxHp: 90 },
    { id: 3, x: 460, y: 460, radius: 46, height: 112, maxHp: 90 },
    { id: 4, x: 0, y: -760, radius: 52, height: 126, maxHp: 110 },
    { id: 5, x: 0, y: 760, radius: 52, height: 126, maxHp: 110 },
    { id: 6, x: -760, y: 0, radius: 52, height: 126, maxHp: 110 },
    { id: 7, x: 760, y: 0, radius: 52, height: 126, maxHp: 110 },
  ],
};

export const MAPS: Record<string, MapConfig> = {
  [DOJO_MAP.id]: DOJO_MAP,
};

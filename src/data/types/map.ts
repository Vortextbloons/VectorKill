export type ShrineKind = 'wrath' | 'renewal' | 'gale' | 'bounty';

export interface PillarConfig {
  id: number;
  x: number;
  y: number;
  radius: number;
  height: number;
  maxHp: number;
  sideAColor?: number;
  sideBColor?: number;
  topColor?: number;
  accentColor?: number;
}

export interface MapZoneConfig {
  id: string;
  name: string;
  accentHex: string;
  accentColor: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  floorBase: number;
  floorAlt: number;
  gridLine: number;
  gridAccent: number;
  ambientKind: 'ember' | 'firefly' | 'spark' | 'gold' | 'arcane';
}

export interface ToriiGateConfig {
  id: number;
  x: number;
  y: number;
  axis: 'x' | 'y';
  span: number;
  height: number;
  color: number;
  accentColor: number;
}

export interface ShrineConfig {
  id: string;
  name: string;
  kind: ShrineKind;
  x: number;
  y: number;
  radius: number;
  chargeTime: number;
  cooldown: number;
  color: number;
  accentHex: string;
}

export interface WindstreamConfig {
  id: number;
  x: number;
  y: number;
  radius: number;
  boostDuration: number;
  cooldown: number;
  color: number;
}

export interface BrazierConfig {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxHp: number;
  blastRadius: number;
  blastDamage: number;
  respawnTime: number;
}

export interface WaterPoolConfig {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

export interface MagmaChannelConfig {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

export interface MapConfig {
  id: string;
  name: string;
  width: number;
  height: number;
  halfWidth: number;
  halfHeight: number;
  tileSize: number;
  palette: {
    voidBg: number;
    floorBase: number;
    floorAlt: number;
    gridLine: number;
    gridAccent: number;
    borderGlow: number;
    borderCore: number;
    cornerLantern: number;
    pillarSideA: number;
    pillarSideB: number;
    pillarTop: number;
    pillarAccent: number;
    pillarCrack: number;
    rubble: number;
  };
  zones: MapZoneConfig[];
  pillars: PillarConfig[];
  toriiGates: ToriiGateConfig[];
  shrines: ShrineConfig[];
  windstreams: WindstreamConfig[];
  braziers: BrazierConfig[];
  waterPools: WaterPoolConfig[];
  magmaChannels: MagmaChannelConfig[];
}

export interface PillarState {
  id: number;
  x: number;
  y: number;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlashTimer: number;
  shakeTimer: number;
  sideAColor: number;
  sideBColor: number;
  topColor: number;
  accentColor: number;
}

export interface ShrineState {
  id: string;
  name: string;
  kind: ShrineKind;
  x: number;
  y: number;
  radius: number;
  chargeTime: number;
  chargeProgress: number;
  cooldown: number;
  cooldownLeft: number;
  color: number;
  accentHex: string;
  pulseTimer: number;
  tickSoundTimer: number;
}

export interface WindstreamState {
  id: number;
  x: number;
  y: number;
  radius: number;
  boostDuration: number;
  cooldown: number;
  cooldownLeft: number;
  color: number;
}

export interface BrazierState {
  id: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  blastRadius: number;
  blastDamage: number;
  respawnTime: number;
  respawnLeft: number;
  destroyed: boolean;
  hitFlashTimer: number;
  ignited: boolean;
  igniteTimer: number;
}

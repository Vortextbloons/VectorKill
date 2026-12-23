/**
 * Zero-allocation pool factories for alternate loadout world entities.
 * Kept separate from World so pool schemas and reset semantics stay discoverable.
 */

interface ShadowEchoSlot {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  timer: number;
  maxTimer: number;
  actionKind: 'weapon' | 'ability0' | 'ability1';
  powerMult: number;
  areaMult: number;
  absorbedShots: number;
  isRelayBonus: boolean;
}

/** Shared timed-zone slot shape (conduits, puddles, slag posts). */
interface TimedZoneSlot {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

interface PrismConduitSlot extends TimedZoneSlot {
  facet: 0 | 1 | 2;
  spin: number;
  flashTimer: number;
  relayFlashTimer: number;
  relayTargetIdx: number;
  procCount: number;
  procCooldown: number;
  plantedAt: number;
  storedCharges: number;
  leashTargetIdx: number;
}

interface AltWireSlot {
  active: boolean;
  kind: 'saw' | 'briar' | 'scorch' | 'snap';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  damage: number;
  color: number;
  tickTimer: number;
  tickInterval: number;
  width: number;
}

interface FrostPaneSlot {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  halfWidth: number;
  life: number;
  maxLife: number;
  shattered: boolean;
  damage: number;
  id: number;
}

interface AirburstBombSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vz: number;
  timer: number;
  maxTimer: number;
  bounced: boolean;
  radius: number;
  damage: number;
}

interface MoltenPuddleSlot extends TimedZoneSlot {
  tickTimer: number;
  damage: number;
}

interface SlagPostSlot extends TimedZoneSlot {
  hp: number;
}

export function createShadowEchoPool(): ShadowEchoSlot[] {
  return Array.from({ length: 12 }, () => ({
    active: false,
    x: 0,
    y: 0,
    angle: 0,
    timer: 0,
    maxTimer: 0.5,
    actionKind: 'weapon' as const,
    powerMult: 0.65,
    areaMult: 1,
    absorbedShots: 0,
    isRelayBonus: false,
  }));
}

function timedZoneSlot(radius: number, maxLife: number): TimedZoneSlot {
  return { active: false, x: 0, y: 0, radius, life: 0, maxLife };
}

export function createPrismConduitPool(): PrismConduitSlot[] {
  return Array.from({ length: 4 }, () => ({
    ...timedZoneSlot(250, 10),
    facet: 0 as 0 | 1 | 2,
    spin: 0,
    flashTimer: 0,
    relayFlashTimer: 0,
    relayTargetIdx: -1,
    procCount: 0,
    procCooldown: 0,
    plantedAt: 0,
    storedCharges: 0,
    leashTargetIdx: -1,
  }));
}

export function createAltWirePool(): AltWireSlot[] {
  return Array.from({ length: 24 }, () => ({
    active: false,
    kind: 'saw' as const,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    life: 0,
    maxLife: 0.65,
    damage: 10,
    color: 0x38bdf8,
    tickTimer: 0,
    tickInterval: 0.14,
    width: 18,
  }));
}

export function createFrostPanePool(): FrostPaneSlot[] {
  return Array.from({ length: 4 }, (_, i) => ({
    active: false,
    x: 0,
    y: 0,
    angle: 0,
    halfWidth: 72,
    life: 0,
    maxLife: 2.5,
    shattered: false,
    damage: 12,
    id: i,
  }));
}

export function createAirburstBombPool(): AirburstBombSlot[] {
  return Array.from({ length: 16 }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vz: 0,
    timer: 0,
    maxTimer: 0.9,
    bounced: false,
    radius: 86,
    damage: 18,
  }));
}

export function createMoltenPuddlePool(): MoltenPuddleSlot[] {
  return Array.from({ length: 16 }, () => ({ ...timedZoneSlot(62, 6), tickTimer: 0, damage: 10 }));
}

export function createSlagPostPool(): SlagPostSlot[] {
  return Array.from({ length: 16 }, () => ({ ...timedZoneSlot(22, 6), hp: 4 }));
}

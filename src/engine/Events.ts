export type SimEventType =
  | 'slash'
  | 'arrow'
  | 'hit'
  | 'crit'
  | 'death'
  | 'elite_death'
  | 'player_hurt'
  | 'item_taken'
  | 'mutation_taken'
  | 'shield_block'
  | 'shield_break'
  | 'shield_ready'
  | 'gem_pickup'
  | 'level_up'
  | 'pillar_hit'
  | 'pillar_break'
  | 'brute_slam'
  | 'elite_blast'
  | 'vacuum_pulse'
  | 'landing_aoe'
  | 'wall_slam'
  | 'shrine_charge'
  | 'shrine_activate'
  | 'windstream_boost'
  | 'brazier_explode'
  | 'zone_enter'
  | 'chest_spawn'
  | 'chest_open'
  | 'chest_rattle'
  | 'chest_charge'
  | 'chest_reveal'
  | 'chest_card'
  | 'dash'
  | 'gale_burst'
  | 'tempest'
  | 'charge_start'
  | 'charge_tick'
  | 'charged_shot'
  | 'starfall'
  | 'frost_shatter'
  | 'cross_cut'
  | 'ability_ready'
  | 'flow_state'
  | 'lightning'
  | 'phoenix'
  | 'skill_unlock'
  | 'skill_denied'
  | 'skill_point'
  | 'enemy_signal'
  | 'enemy_dash'
  | 'enemy_hazard'
  | 'enemy_shoot';

export interface SimEvent {
  type: SimEventType;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  magnitude: number;
  color: number;
  isEcho: boolean;
}

export const MAX_SIM_EVENTS = 256;

export class EventQueue {
  private readonly buffer: SimEvent[];
  private writeIndex = 0;
  private count = 0;

  constructor(capacity = MAX_SIM_EVENTS) {
    this.buffer = new Array<SimEvent>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.buffer[i] = {
        type: 'hit',
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 0,
        magnitude: 0,
        color: 0xffffff,
        isEcho: false,
      };
    }
  }

  push(
    type: SimEventType,
    x: number,
    y: number,
    z = 0,
    dirX = 0,
    dirY = 0,
    magnitude = 1,
    color = 0xffffff,
    isEcho = false,
  ): void {
    const slot = this.buffer[this.writeIndex]!;
    slot.type = type;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.dirX = dirX;
    slot.dirY = dirY;
    slot.magnitude = magnitude;
    slot.color = color;
    slot.isEcho = isEcho;

    this.writeIndex = (this.writeIndex + 1) % this.buffer.length;
    if (this.count < this.buffer.length) {
      this.count++;
    }
  }

  drain(handler: (ev: SimEvent) => void): void {
    if (this.count === 0) return;
    const len = this.buffer.length;
    const start = (this.writeIndex - this.count + len) % len;
    for (let i = 0; i < this.count; i++) {
      const idx = (start + i) % len;
      handler(this.buffer[idx]!);
    }
    this.count = 0;
  }

  clear(): void {
    this.writeIndex = 0;
    this.count = 0;
  }
}

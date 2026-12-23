export type SimEventType =
  | 'maul_ignite'
  | 'shuriken_throw'
  | 'shadow_echo_spawn'
  | 'shadow_echo_trigger'
  | 'repeater_bolt'
  | 'spirit_rupture'
  | 'backstep_fan'
  | 'pilebunker_fire'
  | 'afterburner_launch'
  | 'afterburner_slam'
  | 'thermal_band_shift'
  | 'thermal_vent'
  | 'thermal_overheat'
  | 'conduit_plant'
  | 'conduit_relay'
  | 'shuriken_whiplash'
  | 'slipknot_snap'
  | 'hurricane_burst'
  | 'ghost_relay'
  | 'sync_parry'
  | 'echo_tether_snap'
  | 'triangulate_snap'
  | 'auto_fuse_pop'
  | 'frost_pane_shatter'
  | 'wire_anchor_snap'
  | 'cradle_clack'
  | 'over_stroke_fire'
  | 'airburst_pop'
  | 'skip_stone_bounce'
  | 'doppler_shift'
  | 'cryo_snap_wave'
  | 'melting_detonate'
  | 'leash_collide'
  | 'shuriken_return'
  | 'shuriken_deflect'
  | 'shuriken_crosswind'
  | 'echo_absorb'
  | 'echo_cadence'
  | 'repeater_crank'
  | 'repeater_twin'
  | 'backstep_draft'
  | 'peel_slam'
  | 'pendulum_flip'
  | 'rail_bowling_clang'
  | 'bunker_breaker'
  | 'crater_aftershock'
  | 'redline_detonate'
  | 'implosion_vent'
  | 'thermal_supercharge'
  | 'conduit_fork'
  | 'conduit_harmonic'
  | 'cage_ricochet'
  | 'prism_primer'
  | 'prism_detonator'
  | 'prism_lance'
  | 'prism_shift'
  | 'prism_reload_start'
  | 'prism_reload_done'
  | 'mirror_lens_plant'
  | 'lens_refract'
  | 'lens_slipstream'
  | 'lens_invert'
  | 'prism_collapse'
  | 'prism_mine_boom'
  | 'prism_parry'
  | 'triad_lock'
  | 'prism_overheat'
  | 'prism_node_split'
  | 'prism_blank'
  | 'prism_gate_warp'
  | 'maul_hit'
  | 'maul_perfect'
  | 'maul_crash'
  | 'forge_start'
  | 'forge_vent'
  | 'jet_burn'
  | 'jet_pin'
  | 'jet_ram'
  | 'forge_bastion'
  | 'forge_blast'
  | 'maul_ricochet'
  | 'maul_throw'
  | 'maul_reel'
  | 'thermite_chain'
  | 'slag_geyser'
  | 'slag_monolith_break'
  | 'parry_furnace'
  | 'vent_jump'
  | 'overpressure_dump'
  | 'rocket_harpoon'
  | 'tether_whip'
  | 'conveyor_deploy'
  | 'smelting_pit_bounce'
  | 'relic_item'
  | 'travel_item'
  | 'slash'
  | 'arrow'
  | 'hit'
  | 'crit'
  | 'death'
  | 'elite_death'
  | 'player_hurt'
  | 'item_taken'
  | 'chain_arc'
  | 'kill_bell'
  | 'bleed_apply'
  | 'ignite'
  | 'shrapnel'
  | 'ember_burst'
  | 'bonus_hit'
  | 'heal'
  | 'static_ready'
  | 'static_release'
  | 'coil_plant'
  | 'coil_thunderclap'
  | 'blood_orb_drop'
  | 'blood_orb_heal'
  | 'blood_orb_overcharge'
  | 'blood_overcharge_release'
  | 'wildfire_spread'
  | 'wildfire_flare'
  | 'seismic_domino'
  | 'time_ghost_spawn'
  | 'time_ghost_replay'
  | 'mirror_unfold'
  | 'mirror_reflect'
  | 'phoenix_ready'
  | 'catalyst_fracture'
  | 'metronome_tick'
  | 'spiked_retaliate'
  | 'ricochet_shockwave'
  | 'bounty_mark'
  | 'bounty_claim'
  | 'rift_pull'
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
  | 'wire_whip'
  | 'edge_reflect'
  | 'spirit_string'
  | 'echo_forming'
  | 'sky_lift'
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
  | 'scope_lock'
  | 'rifle_fire'
  | 'war_beat'
  | 'gravity_cast'
  | 'orb_release'
  | 'enemy_signal'
  | 'enemy_dash'
  | 'enemy_hazard'
  | 'enemy_shoot'
  | 'summon_cast'
  | 'summon_spawn'
  | 'juggernaut_charge'
  | 'juggernaut_crash'
  | 'null_cast'
  | 'null_pulse'
  | 'null_collapse'
  | 'elite_frenzy'
  | 'elite_banner'
  | 'elite_chill'
  | 'elite_nova'
  | 'elite_split'
  | 'elite_greater_spawn'
  | 'velocity_edge'
  | 'storm_aegis_pulse'
  | 'aegis_overflow'
  | 'stored_kinetic'
  | 'skybreaker_slam'
  | 'crimson_price'
  | 'momentum_cashout'
  | 'tether_pin'
  | 'tether_detonate'
  | 'bastion_draw'
  | 'over_pierce'
  | 'ghost_anchor'
  | 'brittle_frost'
  | 'cinder_tick'
  | 'cinder_proc'
  | 'overkill_bolt'
  | 'weaken'
  | 'stagger'
  | 'verdant'
  | 'vitality'
  | 'bloom'
  | 'mark_bounce'
  | 'boomerang_snap'
  | 'hang_time_suspend'
  | 'hang_time_slam'
  | 'sky_vault_launch'
  | 'sky_vault_slam'
  | 'squall_cast'
  | 'shutter_freeze'
  | 'shutter_clear'
  | 'horizon_sweep'
  | 'dawn_lance_pull'
  | 'curtain_barrage'
  | 'orbital_halo'
  | 'phase_pulse'
  | 'titan_retaliate'
  | 'slipstream_boom'
  | 'blood_tempo_whip'
  | 'resonant_ping'
  | 'still_eye_shutter'
  | 'echo_rhythm_beat'
  | 'adrenaline_pulse'
  | 'judgment_cut'
  | 'riposte_deflect'
  | 'momentum_sheathe'
  | 'chain_draw_reset'
  | 'endless_flow_spin'
  | 'skirmisher_snap'
  | 'sky_arrow_call'
  | 'solar_nova'
  | 'volley_fan'
  | 'longshot_hit'
  | 'stillwater_freeze'
  | 'prism_shard'
  | 'cyclone_pull'
  | 'relentless_siphon'
  | 'meteor_spike_slam'
  | 'slag_detonate'
  | 'anvil_resonance'
  | 'redline_valve'
  | 'thunderdome_zap'
  | 'zero_g_drop'
  | 'hunters_compass'
  | 'jade_ward_shatter'
  | 'reed_split'
  | 'reed_echo'
  | 'chimera_bridge'
  | 'wax_bomb_stick'
  | 'wax_bomb_pop'
  | 'paper_dart_fire'
  | 'paper_dart_hit'
  | 'banner_plant'
  | 'sawblade_launch'
  | 'sawblade_grind'
  | 'sawblade_catch'
  | 'turret_drop'
  | 'turret_chime'
  | 'spring_snap'
  | 'mortar_whistle'
  | 'mortar_boom'
  | 'powder_splash'
  | 'powder_fuse_light'
  | 'powder_fuse_boom';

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

const MAX_SIM_EVENTS = 256;

export class EventQueue {
  private readonly buffer: SimEvent[];
  private writeIndex = 0;
  private count = 0;
  private batch = 1;
  private readonly lastBatch: Partial<Record<SimEventType, number>> = {};

  // A single piercing shot can apply the same effect to dozens of targets.
  pushOnce(type: SimEventType, x: number, y: number, z = 0): void {
    if (this.lastBatch[type] === this.batch) return;
    this.lastBatch[type] = this.batch;
    this.push(type, x, y, z);
  }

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
    this.clear();
  }

  clear(): void {
    this.batch++;
    this.writeIndex = 0;
    this.count = 0;
  }
}

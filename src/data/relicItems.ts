import type { World } from '../engine/world/World';
import type { DamageSystem } from '../engine/combat/DamageSystem';
import { applyBurnStack } from '../engine/combat/StatusEffectSystem';
import { ITEM_MAP } from './items';
import { childProcCoeff, isAirborne } from './procScaling';
import { getSkillTreeForCharacter } from './skillTrees';
import type { DamageSource, Enemy, ItemRarity, Projectile } from './types';

export const FLASK_RADIUS = 145;
const mint = 0x42f5bb;
const pink = 0xf9a8d4;
const gold = 0xfbbf24;

export class RelicItems {
  threads = 0;
  private silkTime = 0;
  private silkCue = 0;
  private ailments = 0;
  private kills = 0;
  flasks = 0;
  pools = Array.from({ length: 8 }, () => ({ x: 0, y: 0, life: 0 }));
  private gems = 0;
  private arcs = 0;
  private levels = 0;
  private xpBonus = 0;
  private opened = 0;
  private attacks = 0;
  roll = 0;
  private procs = 0;
  private readonly echoes = Array.from({ length: 128 }, () => ({ angle: 0, coefficient: 0 }));
  private nextEcho = 0;
  private deferredCopy = false;
  echoCount = 0;
  private rackDamage = 1;
  private poolTime = 0;

  private cue(w: World, color: number, pitch: number, radius = 56, x = w.player.x, y = w.player.y) {
    w.events.push('relic_item', x, y, 18, 0, 0, pitch, color);
    w.spawnRingParticle(x, y, 5, 6, radius, color, 0.32, true);
    w.spawnParticleBurst(x, y, 18, 9, color, 55, 180, 2, 4, 0.18, 0.42, 115, 'spark', true);
  }

  pickup(w: World, id: string) {
    const def = ITEM_MAP[id];
    if (!def) return;
    if (id === 'alchemists_crucible' || this.deferredCopy) this.copy(w);
    if (id === 'mercury_compass' || id === 'ironclad_abacus' || id === 'ailment_ledger' || id === 'collectors_rack') {
      this.cue(w, Number.parseInt(def.accentColor.slice(1), 16),
        id === 'ironclad_abacus' ? 165 : id === 'mercury_compass' ? 554 : id === 'ailment_ledger' ? 311 : 415);
    }
  }

  private copy(w: World) {
    // Weighted reservoir sampling avoids building a second inventory.
    let total = 0;
    let choice = '';
    for (const item of w.activeItems) {
      const def = ITEM_MAP[item.id];
      if (!def || item.id === 'alchemists_crucible' || (!def.infinite && item.stacks >= def.maxStacks)) continue;
      const weight = def.rarity === 'legendary' ? 4 : def.rarity === 'rare' ? 2 : 1;
      total += weight;
      if (Math.random() * total < weight) choice = item.id;
    }
    // A first-chest Crucible waits for an eligible item instead of copying itself.
    this.deferredCopy = !choice;
    if (!choice) return;
    w.addItem(choice);
    this.cue(w, gold, 1047, 115);
    w.addScreenFlash(gold, 0.16);
    w.spawnRingParticle(w.player.x, w.player.y, 26, 4, 75, Number.parseInt(ITEM_MAP[choice]!.accentColor.slice(1), 16), 0.55, true);
  }

  chestOpened(w: World) {
    const n = w.getItemStacks('alchemists_crucible');
    if (n && ++this.opened >= Math.max(1, 4 - n)) {
      this.opened = 0;
      this.copy(w);
    }
  }

  rarity(w: World, base: ItemRarity, x: number, y: number): ItemRarity {
    const n = w.getItemStacks('smugglers_coin');
    if (!n || base === 'legendary' || Math.random() >= Math.min(0.35, 0.05 * (n + 1))) return base;
    this.cue(w, gold, 1175, 105, x, y);
    return base === 'rare' ? 'legendary' : 'rare';
  }

  level(w: World) {
    if (!w.getItemStacks('scholars_inkpot') || ++this.levels < 3) return;
    this.levels = 0;
    const tree = getSkillTreeForCharacter(w.character.id);
    if (tree.branches.some(b => b.nodes.some(node => w.getSkillRank(node.id) < node.maxRank))) {
      w.player.skillPoints++;
      w.events.push('skill_point', w.player.x, w.player.y, 56, 0, 0, 1, gold);
    } else this.xpBonus += 0.1;
    this.cue(w, 0xa5b4fc, 831, 95);
  }

  collect(w: World, xp: number, merged: boolean, magnetized = true) {
    const n = w.getItemStacks('silk_bobbin');
    if (n) {
      this.silkTime = 2.5;
      const cap = 5 + 5 * n;
      if (this.threads < cap) {
        this.threads++;
        if (this.silkCue <= 0 || this.threads === cap) {
          this.cue(w, pink, 620 + Math.min(20, this.threads) * 24, 30 + this.threads);
          this.silkCue = 0.17;
        }
        w.recomputeStats();
      }
    }
    if (magnetized && w.getItemStacks('static_loom') && ++this.gems === 4) {
      this.gems = 0;
      this.arcs++;
    }
    const ink = merged ? w.getItemStacks('scholars_inkpot') : 0;
    if (ink) this.cue(w, 0xa5b4fc, 698);
    return xp * (1 + this.xpBonus + (ink ? (ink + 1) * 0.1 : 0));
  }

  discharge(w: World, damage: DamageSystem) {
    if (!this.arcs) return;
    const n = w.getItemStacks('static_loom');
    this.cue(w, 0x67e8f9, 247, 92);
    while (this.arcs > 0) {
      this.arcs--;
      damage.chainLightning(w, w.player.x, w.player.y, 25, -1, w.computedWeaponStats.damage * (0.6 + 0.2 * (n - 1)), 1 + n, 0.8, 0, true);
    }
  }

  brew(w: World, shrine = false) {
    if (!w.getItemStacks('alchemists_flask')) return;
    if (!shrine && ++this.kills < 40) return;
    if (!shrine) this.kills = 0;
    this.flasks++;
    this.cue(w, mint, 932);
  }

  cast(w: World, slot: number) {
    if (slot !== 1 || !this.flasks) return;
    this.flasks--;
    let pool = this.pools[0]!;
    for (const other of this.pools) if (other.life < pool.life) pool = other;
    pool.x = w.player.x;
    pool.y = w.player.y;
    this.poolTime = pool.life = 4;
    this.cue(w, mint, 349, FLASK_RADIUS);
    w.spawnParticleBurst(pool.x, pool.y, 16, 16, 0xcafff1, 80, 270, 2, 5, 0.2, 0.5, 300, 'shard', true);
    w.addShake(3, 0, 1);
  }

  incoming(w: World, e: Enemy, playerDamage: boolean) {
    let mult = playerDamage ? this.rackDamage : 1;
    if (!this.poolTime) return mult;
    for (let i = 0; i < this.pools.length; i++) {
      const pool = this.pools[i]!;
      if (pool.life && (pool.x - e.x) ** 2 + (pool.y - e.y) ** 2 <= FLASK_RADIUS ** 2) {
        mult *= 1 + 0.1 * (1 + w.getItemStacks('alchemists_flask'));
        break;
      }
    }
    return mult;
  }

  update(w: World, dt: number) {
    const p = w.player;
    this.silkCue -= dt;
    let dirty = false;
    if (this.threads && (this.silkTime -= dt) <= 0) {
      this.threads = 0;
      dirty = true;
    }
    if (this.poolTime) this.updatePools(w, dt);
    const ledger = w.getItemStacks('ailment_ledger');
    if (ledger) {
      let count = 0;
      const cap = 15 * (ledger + 1);
      for (let i = 0; i < w.activeEnemyCount && count < cap; i++) {
        const e = w.enemies[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0 || (e.x - p.x) ** 2 + (e.y - p.y) ** 2 > 450 ** 2) continue;
        count += (e.bleedTimer > 0 ? Math.max(1, e.bleedStacks) : 0) + (e.burnTimer > 0 ? Math.max(1, e.burnStacks) : 0)
          + Number(e.slowTimer > 0) + Number(isAirborne(e));
      }
      count = Math.min(cap, count);
      if (count !== this.ailments) {
        if (count === cap) this.cue(w, 0xd8b4fe, 311, 78);
        this.ailments = count;
        dirty = true;
      }
    }
    if (dirty) w.recomputeStats();
  }

  private updatePools(w: World, dt: number) {
    const p = w.player;
    this.poolTime = Math.max(0, this.poolTime - dt);
    let healing = 0;
    for (let i = 0; i < this.pools.length; i++) {
      const pool = this.pools[i]!;
      if (!pool.life) continue;
      if ((pool.x - p.x) ** 2 + (pool.y - p.y) ** 2 <= FLASK_RADIUS ** 2) healing = Math.max(healing, Math.min(dt, pool.life));
      pool.life = Math.max(0, pool.life - dt);
    }
    if (healing) w.healPlayer(4 * healing);
  }

  stats(w: World) {
    const p = w.player;
    const stats = w.computedWeaponStats;
    const silk = this.threads * (0.02 + w.getItemStacks('silk_bobbin') * 0.01);
    p.moveSpeed *= 1 + this.ailments * 0.02;
    const ledgerStacks = w.getItemStacks('ailment_ledger');
    const ledger = ledgerStacks ? this.ailments * (0.03 + Math.floor((ledgerStacks - 1) / 2) * 0.03) : 0;
    if (silk || ledger) stats.cooldown = Math.max(0.1, stats.cooldown / (1 + silk + ledger));
    const compass = w.getItemStacks('mercury_compass');
    const speed = compass ? Math.max(0, p.moveSpeed / w.character.moveSpeed - 1) * (1 + Math.floor((compass - 1) / 2)) * 0.5 : 0;
    const abacus = w.getItemStacks('ironclad_abacus');
    const mass = abacus ? Math.floor((p.maxHp + p.shieldMax) / 10) * 0.01 * (1 + Math.floor((abacus - 1) / 2)) : 0;
    stats.damage *= (1 + speed) * (1 + mass);
    stats.area *= 1 + speed;
    stats.knockbackXY *= 1 + silk + mass;
    stats.knockbackZ *= 1 + silk + mass;
    const rack = w.getItemStacks('collectors_rack');
    const types = rack ? w.activeItems.length : 0;
    this.rackDamage = 1 + types * 0.04 * (rack + 1);
    if (types) {
      const haste = 1 + 0.03 * types;
      stats.abilityCooldownMult /= haste;
      for (let i = 0; i < 2; i++) p.abilities[i]!.cooldownMax = Math.max(0.8, p.abilities[i]!.cooldownMax / haste);
    }
  }

  commit(w: World, damage: DamageSystem) {
    this.roll = 0;
    const n = w.getItemStacks('gamblers_dice');
    if (!n || ++this.attacks < 8) return;
    this.attacks = 0;
    const min = Math.min(6, n);
    const roll = this.roll = min + Math.floor(Math.random() * (7 - min));
    const color = roll < 3 ? 0x94a3b8 : roll < 5 ? gold : roll === 5 ? 0xc084fc : 0xfb7185;
    this.cue(w, color, 300 + roll * 50, 38 + roll * 10);
    const p = w.player;
    for (let i = 0; i < roll; i++) {
      const a = i * Math.PI * 2 / roll;
      w.spawnRingParticle(p.x + Math.cos(a) * 40, p.y + Math.sin(a) * 40, 40, 2, 7, color, 0.55, true);
    }
    if (roll !== 6) return;
    const e = w.arts.target(w, p.x, p.y, Math.max(450, w.computedWeaponStats.range));
    if (!e) return;
    const power = w.computedWeaponStats.damage;
    const proc = Math.floor(Math.random() * 3);
    if (proc === 0) {
      w.spawnLightningBolt(p.x, p.y, 25, e.x, e.y, e.z + 24, 0x67e8f9, 0.22);
      w.events.pushOnce('static_release', e.x, e.y);
      damage.dealRadialBurst(w, e.x, e.y, 115, power, 0x67e8f9, -1, 140, 100, false, 'chain_lightning');
    } else if (proc === 1) {
      applyBurnStack(e, power * 0.4, 4);
      this.cue(w, 0xf97316, 220, 52, e.x, e.y);
    } else {
      w.events.pushOnce('shrapnel', e.x, e.y);
      damage.dealRadialBurst(w, e.x, e.y, 145, power, 0xfb923c, -1, 175, 110, false, 'shatter');
    }
  }

  get attackSize() { return this.roll === 5 ? 2 : 1; }
  get attackPower() { return this.roll && this.roll <= 2 ? 0.5 : 1; }
  get attackPush() { return this.roll && this.roll <= 2 ? 3 : 1; }
  get guaranteedCrit() { return this.roll === 3 || this.roll === 4; }

  fire(q: Projectile) {
    if (!this.roll || q.isAbility || q.isEcho) return;
    if (this.roll <= 2) {
      q.damage *= this.attackPower;
      q.knockbackXY *= this.attackPush;
      q.knockbackZ *= this.attackPush;
      q.color = 0x94a3b8;
    } else if (this.roll <= 4) {
      q.critChance = Math.max(1, q.critChance);
      q.color = gold;
    } else if (this.roll === 5) {
      q.scale *= this.attackSize;
      q.radius *= this.attackSize;
      q.pierceLeft += 6;
      q.color = 0xc084fc;
    }
  }

  takeEcho() {
    const echo = this.echoes[this.nextEcho]!;
    this.nextEcho = (this.nextEcho + 1) % this.echoes.length;
    this.echoCount--;
    return echo;
  }

  proc(w: World, source: DamageSource, e: Enemy, coefficient: number) {
    if (source !== 'chain_lightning' && source !== 'dot' && source !== 'shatter') return;
    const n = w.getItemStacks('resonance_chime');
    if (!n || ++this.procs < Math.max(2, 6 - n)) return;
    this.procs = 0;
    // Queue attacks until the weapon pass so a nested hit cannot overwrite a live swing.
    if (this.echoCount >= this.echoes.length) return;
    const echo = this.echoes[(this.nextEcho + this.echoCount++) % this.echoes.length]!;
    echo.angle = Math.atan2(e.y - w.player.y, e.x - w.player.x);
    echo.coefficient = childProcCoeff(coefficient);
    this.cue(w, 0xc4b5fd, 1319, 44, e.x, e.y);
  }
}

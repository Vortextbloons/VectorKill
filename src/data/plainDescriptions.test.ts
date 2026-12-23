import { describe, expect, it } from 'vitest';
import { CHARACTERS } from './characters';
import { ITEMS } from './items';
import { MUTATIONS } from './mutations';
import { ALL_SKILL_NODES } from './skillTrees';
import { WEAPONS } from './weapons';

/**
 * Player-facing descriptions must stay understandable without game-specific
 * shorthand: no pixel distances, no abbreviations (HP/XP/CD/DPS/AoE/"crit"),
 * no "1.5s" durations, and no unexplained words like "projectile" or
 * "cooldown". Numbers that a player can judge (% damage, seconds, counts)
 * are fine and expected.
 *
 * Descriptions also stay free of common AI writing tells: no em or en
 * dashes, no curly quotes, no stock AI vocabulary ("delve", "pivotal",
 * "testament"), and no promotional adjectives ("huge", "crushing",
 * "blazing"). Say what happens, with a number when there is one.
 */
const BANNED: { pattern: RegExp; label: string }[] = [
  { pattern: /\bpx\b/i, label: 'pixel distance (px)' },
  { pattern: /\bAoE\b/, label: 'AoE' },
  { pattern: /\bDPS\b/, label: 'DPS' },
  { pattern: /\bCD\b/, label: 'CD' },
  { pattern: /\bHP\b/, label: 'HP' },
  { pattern: /\bXP\b/, label: 'XP' },
  { pattern: /\bcrits?\b/i, label: 'crit (write "critical hit")' },
  { pattern: /\bi-?frames?\b/i, label: 'i-frames' },
  { pattern: /360°/, label: '360° (write "all around you")' },
  { pattern: /\d+(?:\.\d+)?s\b/, label: 'shorthand duration like "1.5s" (write "seconds")' },
  { pattern: /\bprojectiles?\b/i, label: 'projectile' },
  { pattern: /\bcooldowns?\b/i, label: 'cooldown (write "ready again")' },
  { pattern: /<\d/, label: '"<35%" style threshold (write "below 35%")' },
  { pattern: /[—–]/, label: 'em or en dash (end the sentence or use a comma)' },
  { pattern: /[“”‘’]/, label: 'curly quote (write a straight quote)' },
  {
    pattern:
      /\b(additionally|crucial|delve|enduring|enhance|fostering|garner|interplay|intricate|pivotal|showcase|tapestry|testament|underscore|vibrant)\b/i,
    label: 'stock AI vocabulary (use a plain word)',
  },
  { pattern: /\b(unleash|unleashes|unleashed)\b/i, label: 'unleash (say what happens)' },
  {
    pattern: /\b(huge|massive|crushing|blazing|scorching|breathtaking|groundbreaking|giant)\b/i,
    label: 'promotional adjective (give the number or cut it)',
  },
  { pattern: /\bfoes?\b/i, label: 'foe (write "enemy")' },
  { pattern: /\bSP\b/, label: 'SP (write "skill point")' },
  { pattern: /\bLV\b/, label: 'LV (write "level")' },
];

function collectTexts(): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  for (const item of ITEMS) {
    out.push({ id: `item:${item.id}`, text: item.description });
    if (item.synergyHint) out.push({ id: `item:${item.id} synergyHint`, text: item.synergyHint });
  }
  for (const mutation of MUTATIONS) {
    out.push({ id: `mutation:${mutation.id}`, text: mutation.description });
  }
  for (const weapon of Object.values(WEAPONS)) {
    out.push({ id: `weapon:${weapon.id}`, text: weapon.description });
  }
  for (const character of CHARACTERS) {
    out.push({ id: `character:${character.id}`, text: character.description });
    out.push({ id: `passive:${character.passive.id}`, text: character.passive.description });
    for (const ability of character.abilities) {
      out.push({ id: `ability:${ability.id}`, text: ability.description });
    }
  }
  for (const node of ALL_SKILL_NODES) {
    out.push({ id: `skill:${node.id}`, text: node.description });
    if (node.formatRank) {
      for (let rank = 1; rank <= node.maxRank; rank++) {
        out.push({ id: `skill:${node.id} rank ${rank}`, text: node.formatRank(rank) });
      }
    }
  }
  return out;
}

describe('plain-language descriptions', () => {
  it('uses no pixel shorthand, abbreviations, or unexplained jargon anywhere player-facing', () => {
    const texts = collectTexts();
    expect(texts.length).toBeGreaterThan(100);
    for (const { id, text } of texts) {
      expect(text.trim().length, id).toBeGreaterThan(0);
      for (const { pattern, label } of BANNED) {
        expect(text, `${id} uses banned ${label}: "${text}"`).not.toMatch(pattern);
      }
    }
  });
});

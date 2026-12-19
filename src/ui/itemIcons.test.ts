import { describe, expect, it } from 'vitest';
import { ITEMS } from '../data/items';
import { ITEM_ICONS, getItemIcon } from './itemIcons';

describe('Item icons', () => {
  it('gives every item a filled-silhouette icon', () => {
    for (const def of ITEMS) {
      expect(getItemIcon(def.id), `missing icon for item ${def.id} (${def.name})`).toBeDefined();
    }
    expect(Object.keys(ITEM_ICONS).length).toBe(ITEMS.length);
  });

  it('keeps every silhouette, face, and detail distinct and complete', () => {
    const icons = Object.values(ITEM_ICONS);
    for (let part = 0; part < 3; part++) {
      const values = icons.map((icon) => icon[part]!);
      expect(new Set(values).size, `duplicate icon part ${part}`).toBe(values.length);
      for (const value of values) expect(value.length).toBeGreaterThan(0);
    }
  });
});

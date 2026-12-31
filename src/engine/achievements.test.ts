import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, achievementFor } from './achievements';
import { catalog } from './catalog';
import { scoreHundredths } from './engine';

describe('achievements', () => {
  it.each([
    [400, undefined],
    [446, undefined],
    [448, 'top50'],
    [458, 'top50'],
    [460, 'top10'],
    [468, 'top10'],
    [470, 'top5'],
    [478, 'top5'],
    [480, 'top1'],
    [488, 'top1'],
    [490, 'top01'],
    [498, 'top01'],
    [500, 'perfect'],
  ])('%i hundredths earns %s', (score, id) => {
    expect(achievementFor(score)?.id).toBe(id);
  });

  it('gives a perfect menu its own badge, and that menu fits the budget', () => {
    const menu = ['Mushroom Arancini', 'Tomato Shorba', 'Spinach Sesame Salad', 'Butter Chicken', 'Chocolate Mousse'].map(
      (name) => catalog.dishes.find((d) => d.name === name)!,
    );
    expect(menu.reduce((sum, d) => sum + d.costCents, 0)).toBe(5000);
    expect(achievementFor(scoreHundredths(menu.map((d) => d.id)))?.title).toBe('5-Star Chef');
  });

  it('never drops to a lower achievement as the score rises', () => {
    const rank = (s: number) => {
      const a = achievementFor(s);
      return a ? ACHIEVEMENTS.length - ACHIEVEMENTS.indexOf(a) : 0;
    };
    for (let s = 1; s <= 500; s++) expect(rank(s)).toBeGreaterThanOrEqual(rank(s - 1));
  });
});

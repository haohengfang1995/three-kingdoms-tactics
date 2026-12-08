import { describe, expect, it } from 'vitest';
import { CARDS } from '../cards';
import { DECK_SIZE } from '../engine';
import { randomDeck, SCORE_RULES, simulate, type ScoreRule } from '../sim';

describe('平衡模擬', () => {
  it('同一組設定與種子得到同樣結果，而且沒有對局出錯', () => {
    const a = simulate({ games: 40, level: 5, rule: 'hand', seed: 7 });
    const b = simulate({ games: 40, level: 5, rule: 'hand', seed: 7 });
    expect(a).toEqual(b);
    expect(a.errors).toEqual([]);
    expect(a.first.games).toBe(40);
  });

  it('每種計分規則都能跑完', () => {
    for (const rule of Object.keys(SCORE_RULES) as ScoreRule[]) expect(simulate({ games: 10, level: 1, rule, seed: 3 }).errors).toEqual([]);
  });

  it('隨機牌組不重複，每名武將被抽到的機會大致相同', () => {
    let t = 1;
    const random = () => ((t = (t * 16807) % 2147483647) / 2147483647);
    const count: Record<string, number> = {};
    for (let i = 0; i < 4000; i++) {
      const deck = randomDeck(random);
      expect(new Set(deck).size).toBe(DECK_SIZE);
      for (const id of deck) count[id] = (count[id] ?? 0) + 1;
    }
    const expected = (4000 * DECK_SIZE) / CARDS.length;
    // 有偏差的洗牌（sort(() => Math.random() - 0.5)）會差到將近兩倍
    for (const n of Object.values(count)) expect(Math.abs(n - expected) / expected).toBeLessThan(0.2);
  });
});

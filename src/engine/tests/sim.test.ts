import { describe, expect, it } from 'vitest';
import { CARDS } from '../cards';
import { DECK_SIZE } from '../engine';
import { orphans, pairKey, randomDeck, SCORE_RULES, simulate, synergies, type ScoreRule, type SimResult } from '../sim';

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

  it('每局每方記錄牌組中所有兩兩組合', () => {
    const r = simulate({ games: 20, level: 1, rule: 'hand', seed: 5 });
    const total = Object.values(r.pairs).reduce((a, t) => a + t.games, 0);
    expect(total).toBe(2 * ((DECK_SIZE * (DECK_SIZE - 1)) / 2) * r.first.games);
    expect(pairKey('b', 'a')).toBe(pairKey('a', 'b'));
  });

  it('搭配加成：同隊勝率比各自加總高的組合排在前面，偏弱又沒有好搭檔的武將被找出來', () => {
    const t = (rate: number, games: number) => ({ wins: (rate / 100) * games, games });
    const r: SimResult = {
      options: { games: 0, level: 5, rule: 'hand' },
      first: t(50, 1),
      // a、b 單獨都偏弱，但同隊勝率很高；c 偏弱，跟誰搭都普通；d 是一般武將
      generals: { a: t(45, 4000), b: t(45, 4000), c: t(44, 4000), d: t(50, 4000) },
      pairs: { [pairKey('a', 'b')]: t(60, 500), [pairKey('a', 'c')]: t(35, 500), [pairKey('c', 'd')]: t(44, 500), [pairKey('b', 'd')]: t(20, 50) },
      factions: {},
      bonuses: {},
      errors: [],
    };
    const list = synergies(r);
    expect(list.map((x) => `${x.a}${x.b}`)).toEqual(['ab', 'cd', 'ac']); // b+d 只有 50 局，略過
    expect(list[0].expected).toBeCloseTo(40);
    expect(list[0].bonus).toBeCloseTo(20);
    expect(list[0].z).toBeGreaterThan(3);
    expect(orphans(r).map((o) => o.id)).toEqual(['c']);
  });
});

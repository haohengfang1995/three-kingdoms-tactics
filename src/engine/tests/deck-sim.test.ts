import { describe, expect, it } from 'vitest';
import { CARD_MAP } from '../cards';
import { combinations, factionIds, pairSynergy, runDecks, runPool } from '../deck-sim';

describe('陣容模擬', () => {
  it('組合：C(n, k) 個、不重複、保持順序', () => {
    const all = combinations(['a', 'b', 'c', 'd', 'e'], 3);
    expect(all.length).toBe(10);
    expect(new Set(all.map((c) => c.join())).size).toBe(10);
    expect(all[0]).toEqual(['a', 'b', 'c']);
    expect(combinations([...Array(12).keys()], 8).length).toBe(495);
  });

  it('陣營初篩只用該陣營的武將，同樣種子結果相同，沒有對局出錯', () => {
    const pool = factionIds('wei');
    expect(pool.every((id) => CARD_MAP[id].faction === 'wei')).toBe(true);
    const a = runPool({ pool, games: 30, level: 5, ai: 'greedy', seed: 5 });
    expect(a).toEqual(runPool({ pool, games: 30, level: 5, ai: 'greedy', seed: 5 }));
    expect(a.errors).toEqual([]);
    expect(Object.keys(a.generals).every((id) => pool.includes(id))).toBe(true);
    // 每局 8 人
    expect(Object.values(a.generals).reduce((n, t) => n + t.games, 0)).toBe(30 * 8);
    expect(Array.isArray(pairSynergy(a, 1))).toBe(true);
  });

  it('指定陣容各打指定局數', () => {
    const deck = ['caocao', 'xunyu', 'caoren', 'xiahoudun', 'dianwei', 'xuchu', 'yujin', 'zhangliao'];
    const [r] = runDecks({ decks: [deck], games: 12, level: 5, ai: 'greedy', seed: 2 });
    expect(r.errors).toEqual([]);
    expect(r.tally.games).toBe(12);
    expect(r.tally.wins).toBeGreaterThanOrEqual(0);
    expect(r.tally.wins).toBeLessThanOrEqual(12);
  });
});

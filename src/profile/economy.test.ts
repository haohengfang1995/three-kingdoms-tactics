import { describe, expect, it } from 'vitest';
import { levelOf } from '../engine/levels';
import {
  applyBreakthrough, BREAKTHROUGH_COST, breakthroughProblem, buyBreakthrough, canClaimDaily, claimDaily,
  DAILY_GOLD, tuneInfo, UPGRADE_COST, upgradeCard, upgradeCost,
} from './economy';
import { newProfile } from './profile';

const rich = () => {
  const p = newProfile();
  p.gold = 100_000;
  return p;
};

describe('升級', () => {
  it('依等級收費，升到 Lv5 為止', () => {
    const p = rich();
    let spent = 0;
    for (let lv = 1; lv < 5; lv++) {
      expect(upgradeCost(p, 'zhaoyun')).toBe(UPGRADE_COST[lv]);
      const r = upgradeCard(p, 'zhaoyun');
      expect(r).toEqual({ cost: UPGRADE_COST[lv] });
      spent += UPGRADE_COST[lv];
      expect(p.collection.zhaoyun.level).toBe(lv + 1);
    }
    expect(p.gold).toBe(100_000 - spent);
    expect(upgradeCost(p, 'zhaoyun')).toBeNull();
    expect(upgradeCard(p, 'zhaoyun')).toHaveProperty('error');
  });

  it('金幣不足或沒有擁有時不能升級，也不扣錢', () => {
    const p = newProfile();
    p.gold = UPGRADE_COST[1] - 1;
    expect(upgradeCard(p, 'zhaoyun')).toHaveProperty('error');
    expect(upgradeCard(p, 'guanyu')).toHaveProperty('error');
    expect(p.gold).toBe(UPGRADE_COST[1] - 1);
    expect(p.collection.zhaoyun.level).toBe(1);
  });
});

describe('突破', () => {
  const lv5 = () => {
    const p = rich();
    p.collection.zhaoyun.level = 5;
    return p;
  };

  it('購買道具扣金幣', () => {
    const p = newProfile();
    p.gold = BREAKTHROUGH_COST * 2;
    expect(buyBreakthrough(p, 2)).toBe(true);
    expect(p.gold).toBe(0);
    expect(p.inventory.breakthrough).toBe(2);
    expect(buyBreakthrough(p)).toBe(false);
  });

  it('不是 Lv5 或沒有道具時不能用', () => {
    const p = rich();
    p.inventory.breakthrough = 1;
    expect(breakthroughProblem(p, 'zhaoyun', 0)).toBe('只能用在 Lv5 的武將');
    p.collection.zhaoyun.level = 5;
    p.inventory.breakthrough = 0;
    expect(breakthroughProblem(p, 'zhaoyun', 0)).toBe('沒有突破道具');
  });

  it('選的邊 +1、另一邊隨機 −1，總和不變，消耗一個道具', () => {
    const p = lv5();
    p.inventory.breakthrough = 1;
    const before = tuneInfo(p, 'zhaoyun')!.current;
    const r = applyBreakthrough(p, 'zhaoyun', 0, () => 0);
    expect(r).toHaveProperty('lowered');
    const after = tuneInfo(p, 'zhaoyun')!.current;
    expect(after[0]).toBe(before[0] + 1);
    const lowered = (r as { lowered: number }).lowered;
    expect(lowered).not.toBe(0);
    expect(after[lowered]).toBe(before[lowered] - 1);
    expect(after.reduce((a, b) => a + b)).toBe(before.reduce((a, b) => a + b));
    expect(p.inventory.breakthrough).toBe(0);
  });

  it('每一邊限制在基礎值 ±2 與 1～10 之間；到上限、其他三邊到下限時不能用也不消耗', () => {
    const p = lv5();
    p.inventory.breakthrough = 50;
    const { base, min, max } = tuneInfo(p, 'zhaoyun')!;
    expect(base).toEqual(levelOf('zhaoyun', 5)!.stats);
    // 一直加上方，直到不能再加
    let n = 0;
    while (!breakthroughProblem(p, 'zhaoyun', 0)) {
      applyBreakthrough(p, 'zhaoyun', 0);
      n++;
    }
    const cur = tuneInfo(p, 'zhaoyun')!.current;
    for (let i = 0; i < 4; i++) {
      expect(cur[i]).toBeGreaterThanOrEqual(min[i]);
      expect(cur[i]).toBeLessThanOrEqual(max[i]);
    }
    expect(cur[0] === max[0] || [1, 2, 3].every((i) => cur[i] === min[i])).toBe(true);
    const left = p.inventory.breakthrough;
    expect(applyBreakthrough(p, 'zhaoyun', 0)).toHaveProperty('error');
    expect(p.inventory.breakthrough).toBe(left);
    expect(left).toBe(50 - n);
  });

  it('其他三邊都到下限時不能用', () => {
    const p = lv5();
    p.inventory.breakthrough = 1;
    const { base, min } = tuneInfo(p, 'zhaoyun')!;
    p.collection.zhaoyun.tune = base.map((v, i) => (i === 0 ? 0 : min[i] - v)) as typeof base;
    expect(breakthroughProblem(p, 'zhaoyun', 0)).toBe('其他三邊都已到下限');
  });
});

describe('每日登入', () => {
  it('每天領一次', () => {
    const p = newProfile();
    const day1 = new Date(2026, 11, 8, 9);
    expect(canClaimDaily(p, day1)).toBe(true);
    expect(claimDaily(p, day1)).toBe(DAILY_GOLD);
    expect(claimDaily(p, new Date(2026, 11, 8, 23))).toBe(0);
    expect(p.gold).toBe(DAILY_GOLD);
    expect(claimDaily(p, new Date(2026, 11, 9, 0, 1))).toBe(DAILY_GOLD);
    expect(p.gold).toBe(DAILY_GOLD * 2);
  });
});

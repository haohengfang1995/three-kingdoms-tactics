import { describe, expect, it } from 'vitest';
import { boardStat, createGame, applyMove, skillIdsOf } from '../engine/engine';
import { levelOf } from '../engine/levels';
import { deckEntries, deckProblem, LocalProfileStore, migrate, newProfile, STARTER_CARDS } from './profile';

describe('個人檔案', () => {
  it('新玩家擁有四名起始武將（Lv1），預設牌組以士兵補滿 8 張', () => {
    const p = newProfile();
    expect(Object.keys(p.collection).sort()).toEqual([...STARTER_CARDS].sort());
    expect(Object.values(p.collection).every((c) => c.level === 1)).toBe(true);
    expect(p.decks[0].cards).toEqual([...STARTER_CARDS, 'soldier', 'soldier', 'soldier', 'soldier']);
    expect(deckProblem(p, p.decks[0].cards)).toBeNull();
  });

  it('牌組只能用擁有的武將，不可重複（士兵除外），必須 8 張', () => {
    const p = newProfile();
    expect(deckProblem(p, ['guanyu', ...Array(7).fill('soldier')])).toContain('尚未擁有');
    expect(deckProblem(p, ['zhaoyun', 'zhaoyun', ...Array(6).fill('soldier')])).toContain('重複');
    expect(deckProblem(p, Array(7).fill('soldier'))).toContain('8 張');
    expect(deckProblem(p, Array(8).fill('soldier'))).toBeNull();
  });

  it('對戰時套用武將的等級與突破調整', () => {
    const p = newProfile();
    p.collection.zhaoyun = { level: 5, tune: [2, -1, -1, 0], obtainedAt: '' };
    const s = createGame(deckEntries(p, ['zhaoyun', 'soldier', 'soldier', 'soldier', 'soldier']), ['soldier', 'soldier', 'soldier', 'soldier', 'soldier'], 0);
    const lv5 = levelOf('zhaoyun', 5)!.stats;
    const next = applyMove(s, { handIndex: 0, cell: 4 }).state;
    expect([0, 1, 2, 3].map((sd) => boardStat(next, 4, sd as 0))).toEqual(lv5.map((v, i) => Math.min(10, Math.max(1, v + [2, -1, -1, 0][i]))));
    expect(skillIdsOf(next.board[4]!)).toEqual(levelOf('zhaoyun', 5)!.skills.map((k) => k.id));
  });

  it('士兵是 2/2/2/2 的白板，不屬於任何陣營', () => {
    const s = applyMove(createGame(['soldier'], ['soldier'], 0), { handIndex: 0, cell: 0 }).state;
    expect([0, 1, 2, 3].map((sd) => boardStat(s, 0, sd as 0))).toEqual([2, 2, 2, 2]);
    expect(skillIdsOf(s.board[0]!)).toEqual([]);
  });

  it('不認得的存檔回傳 null；移除已不存在的武將', () => {
    expect(migrate(null)).toBeNull();
    expect(migrate({ version: 99 })).toBeNull();
    const p = newProfile();
    (p.collection as Record<string, unknown>).nobody = { level: 1, tune: [0, 0, 0, 0], obtainedAt: '' };
    expect(migrate(JSON.parse(JSON.stringify(p)))!.collection.nobody).toBeUndefined();
  });

  it('舊存檔的家奴（jianu）讀檔時轉成士兵', () => {
    const old = JSON.parse(JSON.stringify(newProfile()));
    old.decks[0].cards = ['zhaoyun', 'jianu', 'jianu', 'jianu', 'jianu', 'jianu', 'jianu', 'jianu'];
    expect(migrate(old)!.decks[0].cards).toEqual(['zhaoyun', ...Array(7).fill('soldier')]);
  });

  it('關卡 NPC（弓兵、投石車等）不能放進玩家牌組', () => {
    const p = newProfile();
    expect(deckProblem(p, ['catapult', ...Array(7).fill('soldier')])).toContain('只會出現在關卡');
  });

  it('沒有 localStorage 時仍可存取（只存在記憶體）', () => {
    const store = new LocalProfileStore('test');
    const p = store.load();
    p.gold = 50;
    store.save(p);
    expect(store.load().gold).toBe(50);
  });
});

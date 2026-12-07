import { describe, expect, it } from 'vitest';
import { CARDS, CARD_MAP } from '../engine/cards';
import { DECK_SIZE } from '../engine/engine';
import { levelOf } from '../engine/levels';
import { newProfile, STARTER_CARDS } from './profile';
import { clearStage, deckLabel, DUPLICATE_CARD_GOLD, entryOf, isUnlocked, nextStage, STAGES } from './stages';

describe('關卡資料', () => {
  it('共 6 章 54 關，每關 8 張有效的牌，等級有對應資料', () => {
    expect(STAGES).toHaveLength(54);
    expect(STAGES[0].id).toBe('1-1');
    expect(STAGES[53].id).toBe('6-9');
    for (const s of STAGES) {
      expect(s.deck, s.id).toHaveLength(DECK_SIZE);
      for (const e of s.deck) {
        const { id, level } = entryOf(e);
        expect(CARD_MAP[id], `${s.id} ${id}`).toBeTruthy();
        if (!CARD_MAP[id].npc) expect(levelOf(id, level), `${s.id} ${id} Lv${level}`).toBeTruthy();
      }
      // 對手牌組也遵守不重複規則（士兵除外）
      const named = s.deck.map((e) => entryOf(e).id).filter((id) => !CARD_MAP[id].npc);
      expect(new Set(named).size, s.id).toBe(named.length);
    }
  });

  it('各章 3、6、9 關送武將，共 18 名不重複，且不是起始武將', () => {
    const rewards = STAGES.filter((s) => s.card);
    expect(rewards.map((s) => s.no % 3)).toEqual(Array(18).fill(0));
    const ids = rewards.map((s) => s.card!);
    expect(new Set(ids).size).toBe(18);
    for (const id of ids) {
      expect(CARD_MAP[id]).toBeTruthy();
      expect(STARTER_CARDS).not.toContain(id);
    }
  });

  it('對手牌組的顯示文字合併士兵並標示等級', () => {
    expect(deckLabel(['madai', { id: 'guanyu', level: 2 }, 'soldier', 'soldier'])).toBe('馬岱、關羽 Lv2、士兵 ×2');
  });
});

describe('破關', () => {
  it('依序解鎖：一開始只能打 1-1', () => {
    const p = newProfile();
    expect(isUnlocked(p, '1-1')).toBe(true);
    expect(isUnlocked(p, '1-2')).toBe(false);
    expect(nextStage(p)?.id).toBe('1-1');
    clearStage(p, '1-1');
    expect(isUnlocked(p, '1-2')).toBe(true);
    expect(nextStage(p)?.id).toBe('1-2');
  });

  it('首次破關給金幣與武將，重打沒有獎勵', () => {
    const p = newProfile();
    for (const id of ['1-1', '1-2']) clearStage(p, id);
    const gold = p.gold;
    const r = clearStage(p, '1-3');
    expect(r).toMatchObject({ first: true, card: 'guanyu' });
    expect(p.collection.guanyu.level).toBe(1);
    expect(p.gold).toBe(gold + r.gold);
    const again = clearStage(p, '1-3');
    expect(again.first).toBe(false);
    expect(again.gold).toBe(0);
    expect(p.gold).toBe(gold + r.gold);
    expect(p.cleared.filter((id) => id === '1-3')).toHaveLength(1);
  });

  it('還沒解鎖的關卡不能破關', () => {
    const p = newProfile();
    expect(clearStage(p, '1-5').first).toBe(false);
    expect(p.cleared).toEqual([]);
  });

  it('送的武將已擁有時改送金幣，原有等級不變', () => {
    const p = newProfile();
    p.collection.guanyu = { level: 3, tune: [0, 0, 0, 0], obtainedAt: '' };
    clearStage(p, '1-1');
    clearStage(p, '1-2');
    const r = clearStage(p, '1-3');
    expect(r.duplicate).toBe('guanyu');
    expect(r.card).toBeUndefined();
    expect(r.gold).toBe(STAGES[2].gold + DUPLICATE_CARD_GOLD);
    expect(p.collection.guanyu.level).toBe(3);
  });

  it('54 關全破解鎖全部武將（Lv1）並開放玩家對戰', () => {
    const p = newProfile();
    let last;
    for (const s of STAGES) last = clearStage(p, s.id);
    expect(last!.allCleared).toBe(true);
    expect(p.unlocks).toEqual({ allCards: true, pvp: true });
    const all = CARDS.filter((c) => !c.npc && !c.structure);
    expect(Object.keys(p.collection).sort()).toEqual(all.map((c) => c.id).sort());
    expect(last!.unlockedCards.every((id) => p.collection[id].level === 1)).toBe(true);
    expect(nextStage(p)).toBeNull();
    expect(p.gold).toBe(STAGES.reduce((sum, s) => sum + s.gold, 0));
  });
});

import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, handStat, makeCard, openingBonusNotes } from './engine';
import { factionBonus } from './factions';
import type { GameState, Player } from './types';

const S = 'soldier';
const SHU5 = ['zhaoyun', 'guanyu', 'zhangfei', 'machao', 'huangzhong', S, S, S];
const SHU8 = ['zhaoyun', 'guanyu', 'zhangfei', 'machao', 'huangzhong', 'weiyan', 'madai', 'guanxing'];
const WEI5 = ['caocao', 'simayi', 'dianwei', 'xiahoudun', 'guojia', S, S, S];
const WEI8 = ['caocao', 'simayi', 'dianwei', 'xiahoudun', 'guojia', 'zhangliao', 'xuchu', 'xunyu'];
const WU5 = ['sunquan', 'zhouyu', 'lvmeng', 'ganning', 'luxun', S, S, S];
const WU8 = [...WU5.slice(0, 5), 'huanggai', 'taishici', 'lingtong'];
const QUN5 = ['lvbu', 'diaochan', 'huatuo', 'dongzhuo', 'gaoshun', S, S, S];
const QUN8 = [...QUN5.slice(0, 5), 'yuanshao', 'zhangjiao', 'huaxiong'];
const NONE = Array(8).fill(S);

/** 用指定牌組建立對局，再把手牌、牌庫換成指定的牌，方便控制情境 */
function setup(d0: string[], d1: string[], hand0: string[], hand1: string[], first: Player = 0): GameState {
  const s = createGame(d0, d1, first, 1);
  s.hands = [hand0.map((id) => makeCard(id, 0)), hand1.map((id) => makeCard(id, 1))];
  s.piles = [[], []];
  s.effects[0].bonusUsed = false;
  s.effects[1].bonusUsed = false;
  return s;
}
function step(s: GameState, h: number, c: number): [GameState, string[]] {
  const r = applyMove(s, { handIndex: h, cell: c });
  return [r.state, r.events.flatMap((e) => (e.type === 'skill' ? [e.text] : []))];
}
const sum = (s: GameState, cell: number) => [0, 1, 2, 3].reduce((a, sd) => a + boardStat(s, cell, sd as 0), 0);
/** 把棋盤 cells 放上 owner 的士兵（終盤測試用） */
function fill(s: GameState, cells: number[], owner: Player) {
  for (const c of cells) {
    const card = makeCard(S, owner);
    card.placedAt = 0;
    s.board[c] = card;
  }
}

describe('陣營加成：判定', () => {
  it('5～7 名同陣營武將是開局，8 名是終盤；士兵不算', () => {
    expect(factionBonus(SHU5)).toEqual({ faction: 'shu', tier: 'opening', count: 5 });
    expect(factionBonus(SHU8)).toEqual({ faction: 'shu', tier: 'full', count: 8 });
    expect(factionBonus(['zhaoyun', 'guanyu', 'zhangfei', 'machao', S, S, S, S])).toBeNull();
    expect(factionBonus(NONE)).toBeNull();
    expect(factionBonus(SHU5.slice(0, 5))).toBeNull(); // 不是 8 張牌組
  });
});

describe('陣營加成：開局', () => {
  it('魏：開局時隨機一張手牌四邊 +1', () => {
    const s = createGame(WEI5, NONE, 0, 7);
    const bumped = s.hands[0].filter((c) => c.mods.every((m) => m === 1));
    expect(bumped).toHaveLength(1);
    expect(s.effects[0].bonusUsed).toBe(true);
    expect(openingBonusNotes(s)).toHaveLength(1);
  });

  it('蜀：第一次有己方武將被翻面時抽 1 張，只發動一次', () => {
    let s = setup(SHU5, NONE, ['liushan', 'zhaoyun'], ['machao', 'machao', S]);
    s.piles[0] = [makeCard('guanyu', 0)];
    s = step(s, 0, 4)[0];
    const [next, says] = step(s, 0, 3); // 馬超右 8 翻劉禪左 3
    expect(next.board[4]!.owner).toBe(1);
    expect(next.hands[0].map((c) => c.defId)).toContain('guanyu');
    expect(says.some((t) => t.includes('【蜀陣營・開局】'))).toBe(true);
    expect(next.effects[0].bonusUsed).toBe(true);
  });

  it('蜀：牌庫空了改為隨機一張手牌四邊 +1', () => {
    let s = setup(SHU5, NONE, ['liushan', 'zhaoyun'], ['machao', S]);
    s = step(s, 0, 4)[0];
    const [next, says] = step(s, 0, 3);
    s = next;
    expect(handStat(s.hands[0][0], 0)).toBe(7); // 趙雲 6 → 7
    expect(says.some((t) => t.includes('牌庫空了，改為手牌 趙雲 四邊各 +1'))).toBe(true);
  });

  it('吳：第一張登場的吳將四邊 +1，第二張沒有', () => {
    let s = setup(WU5, NONE, ['ganning', 'lingtong'], [S, S]);
    s = step(s, 0, 0)[0];
    expect(sum(s, 0)).toBe(20 + 4);
    s = step(s, 0, 8)[0];
    s = step(s, 0, 2)[0];
    expect(sum(s, 2)).toBe(20);
  });

  it('群：第一次被攻擊的群雄防守邊 +1', () => {
    let s = setup(QUN5, NONE, ['gaoshun', S], ['zhaoyun', S]);
    s = step(s, 0, 4)[0];
    s = step(s, 0, 3)[0]; // 趙雲右 6 打高順左 5 → 6，不翻
    expect(s.board[4]!.owner).toBe(0);
  });

  it('牌組沒有 5 名同陣營時不發動', () => {
    let s = setup(NONE, NONE, ['gaoshun', S], ['zhaoyun', S]);
    s = step(s, 0, 4)[0];
    s = step(s, 0, 3)[0];
    expect(s.board[4]!.owner).toBe(1);
  });
});

describe('陣營加成：終盤（8 張同陣營）', () => {
  it('8 張同陣營不發動開局效果', () => {
    const s = createGame(WEI8, NONE, 0, 7);
    expect(s.hands[0].every((c) => c.mods.every((m) => m === 0))).toBe(true);
  });

  it('魏：棋盤剩 3 格以下時，最弱的手牌四邊 +1', () => {
    let s = setup(WEI8, NONE, ['caocao', 'guojia'], [S, S]);
    fill(s, [0, 1, 2, 3, 4], 1);
    [s] = step(s, 0, 8); // 還剩 4 格：不發動
    expect(s.effects[0].bonusUsed).toBe(false);
    let says: string[];
    [s, says] = step(s, 0, 7); // 剩 2 格：輪到己方回合開始，郭嘉 +1
    expect(says.some((t) => t.includes('【魏陣營・終盤】'))).toBe(true);
    [s] = step(s, 0, 6);
    expect(sum(s, 6)).toBe(8 + 4);
  });

  it('蜀：終盤時場上的牌比對手少就抽 1 張', () => {
    let s = setup(SHU8, NONE, ['liushan', 'zhaoyun'], [S]);
    s.piles[0] = [makeCard('guanyu', 0)];
    fill(s, [0, 1, 2, 3, 4], 1);
    s = step(s, 0, 8)[0];
    let says: string[];
    [s, says] = step(s, 0, 7); // 剩 2 格，己方場上 1 張比對手少
    expect(says.some((t) => t.includes('【蜀陣營・終盤】'))).toBe(true);
    expect(s.hands[0].map((c) => c.defId)).toContain('guanyu');
  });

  it('吳：打出最後一張手牌時那張牌四邊 +1', () => {
    let s = setup(WU8, NONE, ['ganning'], [S, S]);
    s = step(s, 0, 4)[0];
    expect(sum(s, 4)).toBe(20 + 4);
  });

  it('群：終盤時場上最弱的群雄四邊 +1', () => {
    let s = setup(QUN8, NONE, ['diaochan', 'gaoshun'], [S, S]);
    s = step(s, 0, 0)[0]; // 貂蟬 1/1/1/1
    fill(s, [2, 3, 5, 6], 1);
    let says: string[];
    [s, says] = step(s, 0, 8); // 剩 3 格：輪到己方回合開始
    expect(says.some((t) => t.includes('【群陣營・終盤】'))).toBe(true);
    expect(sum(s, 0)).toBe(4 + 4);
  });
});

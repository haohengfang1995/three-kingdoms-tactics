import { describe, expect, it } from 'vitest';
import { boardStat, createGame, hasStatus } from '../../engine';
import { at, lv, owner, play, seedsFor, step, W } from '../helpers';

/* 技能分類「他牌登場」的技能（對應 src/engine/skills/others-enter.ts） */

describe('他牌登場', () => {
  it('飛矢：周圍無敵人時搶先攻擊進場的敵人', () => {
    let s = createGame(['zhangren', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4); // 張任上 7
    s = play(s, 0, 1); // 趙雲下 6 → 被搶先翻轉
    expect(owner(s, 1)).toBe(0);
  });

  it('妖惑：進場的鄰敵有一半機會變成己方複製品', () => {
    const { hit, miss } = seedsFor((seed) => {
      let s = createGame(['yuji', ...W], ['zhaoyun', ...W], 0, seed);
      s = play(s, 0, 4);
      s = play(s, 0, 1);
      return s.board[1]!.defId === 'yuji' && owner(s, 1) === 0;
    });
    expect(hit.length).toBeGreaterThan(0);
    expect(miss.length).toBeGreaterThan(0);
  });

  it('巧變：有單位進場到旁邊時，移到能翻牌的空位重新入場', () => {
    let s = createGame(['zhanghe', ...W], ['diaochan', ...W], 0);
    s = play(s, 0, 0); // 張郃 5/6/5/6
    s = play(s, 0, 1); // 貂蟬進場 → 張郃移到 2 號格，左 6 > 1
    expect(s.board[0]).toBeNull();
    expect(s.board[2]!.defId).toBe('zhanghe');
    expect(owner(s, 1)).toBe(0);
  });

  it('巧變：移過去也翻不到牌時不移動', () => {
    let s = createGame(['zhanghe', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 趙雲 6/6/6/6，張郃贏不了
    expect(s.board[0]!.defId).toBe('zhanghe');
  });

  it('威嚇2：敵人登場在身邊時扣 2 點', () => {
    let s = lv(createGame(['dianwei', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1);
    expect(boardStat(s, 1, 0)).toBe(4);
  });

  it('陣勢1：友軍登場在身邊時加 1 點', () => {
    let s = lv(createGame(['xiahoudun', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    expect(boardStat(s, 1, 0)).toBe(7);
  });

  it('洞察1：第一個登場在身邊的敵軍失去技能', () => {
    let s = lv(createGame(['zhugeliang', ...W], ['luxun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    s = play(s, 0, 1);
    expect(hasStatus(s.board[1]!, 'silence')).toBe(true);
  });

  it('警戒：敵人一放到身旁就搶先攻擊', () => {
    let s = lv(createGame(['guanyu', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 關羽上 8 > 趙雲下 6
    expect(owner(s, 1)).toBe(0);
  });

  it('警戒：搶先進攻沒有翻面時，戰報寫出結果', () => {
    let s = lv(createGame(['guanyu', ...W], ['machao', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    const [next, says] = step(s, 0, 3); // 關羽左 7 打不過馬超右 8
    expect(owner(next, 3)).toBe(1);
    expect(says).toContain('關羽【警戒】：搶先進攻 馬超');
    expect(says).toContain('關羽【警戒】：沒能把 馬超 翻面');
  });

  it('機進：友軍登場在身旁時換位', () => {
    let s = lv(createGame(['xiahouyuan', 'zhaoyun', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    expect([at(s, 0), at(s, 1)]).toEqual(['zhaoyun', 'xiahouyuan']);
  });

  it('雲遊：敵軍放到旁邊時轉往空格重新入場', () => {
    let s = createGame([], [], 0);
    for (let seed = 1; ; seed++) {
      s = play(lv(createGame(['zuoci', ...W], ['zhaoyun', ...W], 0, seed), 0, 0, 2), 0, 4);
      if (!s.board.some((c) => c?.token)) break;
    }
    const uid = s.board[4]!.uid;
    s = play(s, 0, 1);
    expect(s.board[4]?.uid).not.toBe(uid);
    expect(s.board.some((c) => c?.uid === uid)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { createGame } from '../../engine';
import { lv, owner, play, W } from '../helpers';

/* 技能分類「他牌被翻面」的技能（對應 src/engine/skills/others-flipped.ts） */

describe('他牌被翻面', () => {
  it('反骨：相鄰友軍被翻時跟著倒戈', () => {
    let s = createGame(['weiyan', 'diaochan', ...W.slice(1)], ['zhaoyun', 'guanyu', ...W.slice(2)], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 2); // 關羽左 7 > 貂蟬右 1
    expect(owner(s, 1)).toBe(1);
    expect(owner(s, 0)).toBe(1);
  });

  it('協同：相鄰友軍翻轉敵牌後跟著進攻', () => {
    let s = createGame(['guanping', 'machao', 'zhaoyun', ...W.slice(2)], ['diaochan', 'diaochan', ...W.slice(1)], 0);
    s = play(s, 0, 3); // 關平
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 8); // 馬超
    s = play(s, 0, 6); // 貂蟬上 1 < 關平下 3，不翻
    s = play(s, 0, 0); // 趙雲翻 1 號貂蟬 → 關平跟著攻擊 6 號
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 6)).toBe(0);
  });

  it('協同（公孫瓚）：相鄰友軍翻面敵軍後跟著進攻', () => {
    let s = createGame(['gongsunzan', 'machao', 'zhaoyun', ...W.slice(2)], ['diaochan', 'diaochan', ...W.slice(1)], 0);
    s = play(s, 0, 3); // 公孫瓚
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 8); // 馬超
    s = play(s, 0, 6); // 貂蟬上 1 < 公孫瓚下 5，不翻
    expect(owner(s, 6)).toBe(1);
    s = play(s, 0, 0); // 趙雲翻 1 號貂蟬 → 公孫瓚跟著進攻 6 號
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 6)).toBe(0);
  });

  it('應援：相鄰友軍遭翻時送回原擁有者手中', () => {
    let s = lv(createGame(['lingtong', 'diaochan', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 2);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 2); // 趙雲左 6 > 貂蟬右 1
    expect(s.board[1]).toBeNull();
    expect(s.hands[0].map((c) => c.defId)).toContain('diaochan');
  });

  it('護援：同一張牌只送回一次，第二次被翻走就留在場上', () => {
    let s = lv(createGame(['lingtong', 'diaochan', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 5);
    s = play(s, 0, 0); // 凌統 Lv5
    s = play(s, 0, 8);
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 2); // 趙雲左 6 > 貂蟬右 1：第一次送回手牌
    expect(s.board[1]).toBeNull();
    s = play(s, s.hands[0].findIndex((c) => c.defId === 'diaochan'), 1); // 再打出貂蟬
    s = play(s, 0, 4); // 趙雲上 6 > 貂蟬下 1：第二次不再送回
    expect(s.board[1]?.defId).toBe('diaochan');
    expect(owner(s, 1)).toBe(1);
    expect(s.hands[0].map((c) => c.defId)).not.toContain('diaochan');
  });

  it('幽歌：相鄰友軍遭翻後改為離場', () => {
    let s = lv(createGame(['zhenji', 'diaochan', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 3);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    s = play(s, 0, 2);
    expect(s.board[1]).toBeNull();
    expect(s.hands[0].map((c) => c.defId)).not.toContain('diaochan');
  });

  describe('雪恥（原創）', () => {
    /** 關興在中央，己方趙雲在第 3 格；敵方關羽從第 6 格翻走趙雲（上 8 > 下 6），關羽不和關興相鄰 */
    const avengeGame = (level: number) => {
      let s = lv(createGame(['guanxing', 'zhaoyun', ...W.slice(1)], ['zhaoyun', 'guanyu', ...W.slice(1)], 0), 0, 0, level);
      s = play(s, 0, 4); // 關興
      s = play(s, 0, 2);
      s = play(s, 0, 3); // 己方趙雲
      return play(s, 0, 6); // 敵方關羽
    };

    it('雪恥：相鄰友軍被翻面後，關興立刻進攻，把它翻回來', () => {
      const s = avengeGame(3);
      expect(owner(s, 3)).toBe(0); // 關興左 8 > 趙雲右 6
    });

    it('雪恥：Lv2 還沒有雪恥，友軍維持被翻走', () => {
      const s = avengeGame(2);
      expect(owner(s, 3)).toBe(1);
    });
  });
});

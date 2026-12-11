import { describe, expect, it } from 'vitest';
import { createGame, hasStatus } from '../../engine';
import { at, lv, owner, play, W } from '../helpers';

/* 技能分類「進攻」的技能（對應 src/engine/skills/attack.ts） */

describe('進攻', () => {
  it('謙遜：較低的一邊獲勝', () => {
    let s = createGame(['luxun', ...W], ['diaochan', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 貂蟬左 1 < 陸遜右 6 → 翻
    expect(owner(s, 0)).toBe(1);
  });

  it('箭矢：穿過空格攻擊', () => {
    let s = createGame(['huangzhong', ...W], ['diaochan', ...W], 1);
    s = play(s, 0, 2);
    s = play(s, 0, 0); // 黃忠右 4 > 貂蟬左 1，中間隔空格
    expect(owner(s, 2)).toBe(0);
  });

  it('點破：用敵人最低的邊比點', () => {
    let s = createGame(['jiangwei', ...W], ['machao', ...W], 1);
    s = play(s, 0, 1); // 馬超左 8，最低邊 3
    s = play(s, 0, 0); // 姜維右 5 > 3
    expect(owner(s, 1)).toBe(0);
  });

  it('雷擊：同一直線上可攻擊，只隨機翻一張', () => {
    let s = createGame(['zhangjiao', ...W], ['diaochan', 'diaochan', ...W.slice(2)], 1);
    s = play(s, 0, 2);
    s = play(s, 0, 8);
    s = play(s, 0, 6);
    s = play(s, 0, 0); // 右 3 > 1、下 7 > 1，只翻一張
    expect([owner(s, 2), owner(s, 6)].filter((o) => o === 0).length).toBe(1);
  });

  it('無雙：同時打相鄰敵軍與其後的敵軍', () => {
    let s = lv(createGame(['zhaoyun', 'lvbu', ...W.slice(1)], ['diaochan', 'diaochan', ...W.slice(1)], 1), 0, 1, 3);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 2);
    s = play(s, 0, 0); // 呂布右 8
    expect([owner(s, 1), owner(s, 2)]).toEqual([0, 0]);
  });

  it('貫矢：箭矢可穿過己方單位', () => {
    let s = lv(createGame(['zhaoyun', 'huangzhong', ...W.slice(1)], ['diaochan', ...W], 0), 0, 1, 4);
    s = play(s, 0, 1);
    s = play(s, 0, 2); // 貂蟬左 1 < 趙雲右 6
    s = play(s, 0, 0); // 黃忠右 5 穿過趙雲
    expect(owner(s, 2)).toBe(0);
  });

  it('狙擊：隔空打中較弱的敵人時，對方失去技能', () => {
    let s = lv(createGame(['huangzhong', ...W], ['diaochan', ...W], 1), 0, 0, 5);
    s = play(s, 0, 2);
    s = play(s, 0, 0);
    expect(owner(s, 2)).toBe(0);
    expect(hasStatus(s.board[2]!, 'silence')).toBe(true);
  });

  it('集智：沒有技能的敵牌可被任意攻擊翻面', () => {
    let s = createGame([], [], 0);
    for (let seed = 1; ; seed++) {
      s = play(lv(createGame(['huangyueying', 'diaochan', ...W.slice(1)], ['machao', ...W], 0, seed), 0, 0, 4), 0, 8);
      if (!s.board[0] && !s.board[1]) break;
    }
    s = play(s, 0, 1); // 馬超（白板）
    s = play(s, 0, 0); // 貂蟬右 1 < 馬超左 8
    expect(owner(s, 1)).toBe(0);
  });

  it('黃天引發剛烈連鎖，目標在比點途中被送回手牌時略過它而不出錯', () => {
    // 平衡模擬找到的對局：張角雷擊打到夏侯惇與高順，黃天讓夏侯惇失效 → 剛烈全體進攻 → …… → 凌統護援把高順送回手牌
    const e = (ids: string[]) => ids.map((id) => ({ id, level: 5 }));
    let s = createGame(
      e(['zhaoyun', 'lingtong', 'wenchou', 'xuchu', 'gaoshun', 'zhangbao', 'yuanshu', 'zhangfei']),
      e(['liushan', 'lingtong', 'chengpu', 'yuji', 'dengai', 'huanggai', 'zhangjiao', 'xiahoudun']),
      0,
      613074939,
    );
    for (const [h, c] of [[0, 3], [1, 4], [3, 7], [3, 6], [2, 0]]) s = play(s, h, c);
    expect(at(s, 3)).toBe('gaoshun');
    s = play(s, 2, 5); // 張角
    expect(at(s, 5)).toBe('zhangjiao');
    expect(s.board[3]).toBeNull();
  });

  it('狙擊引發剛烈連鎖，黃忠在比點途中離場時不出錯，也不會翻掉目標', () => {
    // 平衡模擬找到的對局：黃忠箭矢打夏侯惇，狙擊讓它失效 → 剛烈全體進攻 → 龐德翻走黃忠 → 甄姬悲歌讓黃忠離場
    const e = (ids: string[]) => ids.map((id) => ({ id, level: 5 }));
    let s = createGame(
      e(['caoren', 'zhanghe', 'dianwei', 'jiaxu', 'xiahoudun', 'xuhuang', 'guojia', 'yujin']),
      e(['caopi', 'pangde', 'huangzhong', 'zhurong', 'sunquan', 'fazheng', 'xushu', 'zhenji']),
      1,
      70706861,
    );
    for (const [h, c] of [[1, 2], [1, 1], [0, 0], [3, 3], [0, 8]]) s = play(s, h, c);
    expect(at(s, 3)).toBe('xiahoudun');
    s = play(s, 2, 5); // 黃忠
    expect(s.board[5]).toBeNull();
    expect(owner(s, 3)).toBe(0);
  });
});

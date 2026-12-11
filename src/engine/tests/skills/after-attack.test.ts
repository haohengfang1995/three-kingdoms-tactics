import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, handStat, hasStatus, makeCard } from '../../engine';
import { at, lv, owner, play, setup, stats, step, sum, W } from '../helpers';

/* 技能分類「戰後」的技能（對應 src/engine/skills/after-attack.ts） */

describe('戰後', () => {
  it('掠襲：只有一方抽得到牌時，戰報分開寫出雙方的結果', () => {
    // 己方牌庫是空的，對方牌庫有牌
    const s = lv(setup(['zhangliao', 'zhaoyun', 'zhaoyun', 'zhaoyun'], [], ['zhaoyun', 'zhaoyun'], ['zhaoyun'], 0), 0, 0, 5);
    s.board[1] = makeCard('soldier', 1);
    const [next, says] = step(s, 0, 0);
    expect(owner(next, 1)).toBe(0);
    expect(says).toContain('張遼【掠襲】：棄掉對方 1 張手牌，己方沒有抽到牌（牌庫空了），對方抽 1 張');
  });

  it('伏擊：初次被相鄰敵攻擊時反翻攻擊者', () => {
    let s = createGame(['panzhang', ...W], [...W, 'zhaoyun'], 0);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 趙雲下 6 > 潘璋上 5，但被伏擊
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 4)).toBe(0);
  });

  it('叛亂：回合結束時這回合沒翻過敵人就倒戈', () => {
    let s = createGame(['menghuo', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    expect(owner(s, 4)).toBe(1);
  });

  it('心術、幕僚：翻過來的牌取得幕僚，有相鄰友軍時擋一次翻面', () => {
    let s = createGame(['masu', ...W], ['diaochan', 'guanyu', ...W.slice(1)], 1);
    s = play(s, 0, 1);
    s = play(s, 0, 0); // 馬謖翻貂蟬
    expect(hasStatus(s.board[1]!, 'muliao')).toBe(true);
    s = play(s, 0, 2); // 關羽左 7 > 貂蟬右 1，被幕僚擋下
    expect(owner(s, 1)).toBe(0);
    expect(hasStatus(s.board[1]!, 'muliao')).toBe(false);
  });

  it('堅守：翻轉其他單位前不會翻面', () => {
    let s = lv(createGame(['luxun', ...W], ['diaochan', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    const { state, events } = applyMove(s, { handIndex: 0, cell: 1 }); // 謙遜：1 < 6，但有堅守
    expect(owner(state, 4)).toBe(0);
    expect(events).toContainEqual(expect.objectContaining({ type: 'blocked', reason: '堅守' }));
  });

  it('陷陣：翻過來的單位接著攻擊', () => {
    let s = lv(createGame(['zhaoyun', 'gaoshun', ...W.slice(1)], ['guanyu', 'diaochan', ...W.slice(1)], 1), 0, 1, 2);
    s = play(s, 0, 1); // 關羽
    s = play(s, 0, 8);
    s = play(s, 0, 2); // 貂蟬
    s = play(s, 0, 4); // 高順上 7 > 關羽下 4 → 關羽右 3 > 貂蟬左 1
    expect([owner(s, 1), owner(s, 2)]).toEqual([0, 0]);
  });

  it('武聖：只攻到一個單位時把它向後推一格', () => {
    let s = lv(createGame(['guanyu', ...W], ['diaochan', ...W], 1), 0, 0, 4);
    s = play(s, 0, 1);
    s = play(s, 0, 0);
    expect(s.board[1]).toBeNull();
    expect(at(s, 2)).toBe('diaochan');
  });

  it('戰後技能讓自己移走後，之後的戰後技能不再發動', () => {
    // 關羽另外取得收刃；武聖推不動角落的貂蟬，改由自己後退一格，收刃不該再對原本的格子發動
    let s = lv(createGame(['guanyu', ...W], ['diaochan', ...W], 1), 0, 0, 4);
    s.hands[0][0].marks['gain:1332'] = 1;
    s = play(s, 0, 0); // 貂蟬
    s = play(s, 0, 3); // 關羽上 9 翻貂蟬
    expect(owner(s, 0)).toBe(0);
    expect(s.board[3]).toBeNull();
    expect(at(s, 6)).toBe('guanyu');
    expect(s.board[6]!.mods).toEqual([0, 0, 0, 0]);
  });

  it('橫槊：登場翻牌後相鄰魏將最弱邊 +1', () => {
    let s = lv(createGame(['xiahoudun', 'caocao', ...W.slice(1)], ['diaochan', ...W], 0), 0, 1, 5);
    s = play(s, 0, 3);
    s = play(s, 0, 1);
    const before = sum(stats(s, 3));
    s = play(s, 0, 4); // 曹操上 5 翻貂蟬
    expect(sum(stats(s, 3))).toBe(before + 1);
  });

  it('毒計：登場翻牌後對手一張手牌四邊 -1', () => {
    let s = createGame(['zhaoyun', ...W], ['diaochan', ...W], 1);
    lv(s, 0, 0, 1);
    s.hands[0][0] = makeCard('jiaxu', 0, 5);
    s = play(s, 0, 1);
    s = play(s, 0, 4); // 賈詡上 4 翻貂蟬
    expect(s.hands[1].map((c) => handStat(c, 0)).sort()).toEqual([5, 6, 6, 6]);
  });

  it('怒喝：登場翻牌後，相鄰沒被翻的敵軍朝向自己的邊 -1', () => {
    let s = lv(createGame(['zhaoyun', 'zhangfei', ...W.slice(1)], ['diaochan', 'guanyu', ...W.slice(1)], 1), 0, 1, 2);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 5);
    s = play(s, 0, 4); // 張飛上 8 翻貂蟬，右 7 沒翻關羽
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 5)).toBe(1);
    expect(boardStat(s, 5, 3)).toBe(6);
  });

  describe('關興（原創）', () => {
    it('奪刀：登場那一步翻面一張敵軍，自己最弱的一邊 +1', () => {
      let s = lv(createGame(['guanxing', ...W], ['zhaoyun', ...W], 1), 0, 0, 5);
      s = play(s, 0, 3);
      s = play(s, 0, 4); // 關興左 8 > 趙雲右 6
      expect(owner(s, 3)).toBe(0);
      expect(stats(s, 4)).toEqual([7, 5, 4, 8]);
    });

    it('奪刀：翻面兩張敵軍時，每次重新找最弱的一邊，共 +2', () => {
      let s = lv(createGame(['diaochan', 'guanxing', ...W.slice(1)], ['zhaoyun', ...W], 1), 0, 1, 5);
      s = play(s, 0, 3);
      s = play(s, 0, 8); // 貂蟬
      s = play(s, 0, 1);
      s = play(s, 0, 4); // 上 7 > 6、左 8 > 6
      expect([owner(s, 1), owner(s, 3)]).toEqual([0, 0]);
      expect(stats(s, 4)).toEqual([7, 5, 5, 8]);
    });

    it('奪刀：沒有翻面敵軍時不發動；從手牌打出也不會發動繼刃', () => {
      let s = lv(createGame(['guanxing', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
      const [t, msgs] = step(s, 0, 4);
      expect(stats(t, 4)).toEqual([7, 4, 4, 8]);
      expect(msgs).toEqual([]);
    });
  });
});

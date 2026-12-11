import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, handStat, hasStatus, makeCard } from '../../engine';
import { at, lv, owner, play, W } from '../helpers';

/* 技能分類「常駐與工事」的技能（對應 src/engine/skills/passive.ts） */

describe('常駐與工事', () => {
  it('國色：己方增點多加 1', () => {
    let s = createGame(['daqiao', 'guojia', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 8);
    s = play(s, 0, 6);
    s = play(s, 0, 0); // 郭嘉先驅 +1，國色再 +1
    expect(handStat(s.hands[0][0], 0)).toBe(8);
  });

  it('鐵蒺藜：相鄰進場的敵牌朝向它的邊 -1，被比點翻面時換邊', () => {
    let s = createGame(W.concat('zhaoyun'), ['zhaoyun', ...W], 1);
    s.board[4] = makeCard('tiejili', 0);
    s = play(s, 0, 1); // 趙雲下 6 → 5，仍大於 2
    expect(boardStat(s, 1, 2)).toBe(5);
    expect(owner(s, 4)).toBe(1);
  });

    // 黃月英 Lv4 也有善器（隨機空格放拒馬），挑一個拒馬不會擋到 0、1 號格的種子
  it('禁酒：全場不能取得幕僚', () => {
    let s = lv(createGame(['gaoshun', ...W], ['zhangzhao', ...W], 0), 0, 0, 3);
    s = play(s, 0, 8);
    s = play(s, 0, 0);
    expect(hasStatus(s.board[0]!, 'muliao')).toBe(false);
  });

  it('禁宵：手上還有牌的玩家不能抽牌', () => {
    let s = lv(createGame(['gaoshun', ...W], ['guojia', ...W], 0), 0, 0, 5);
    lv(s, 1, 0, 4); // 郭嘉 Lv4：先知（加點後抽一張）
    s.piles[1] = [makeCard('zhaoyun', 1)];
    s = play(s, 0, 8);
    s = play(s, 0, 0);
    expect(s.piles[1].length).toBe(1);
  });

  it('禁宵：被擋下的抽牌，戰報寫出是哪個技能', () => {
    let s = lv(createGame(['gaoshun', ...W], ['xunyu', ...W], 0), 0, 0, 5);
    lv(s, 1, 0, 5); // 荀彧 Lv5：舉薦2
    s = play(s, 0, 8);
    const says = applyMove(s, { handIndex: 0, cell: 0 }).events.flatMap((e) => (e.type === 'skill' ? [e.text] : []));
    expect(says).toContain('荀彧【舉薦2】：沒有抽到牌（受高順的【禁宵】影響不能抽牌）');
  });

  it('嚴整：棋盤上的單位不能移位', () => {
    let s = lv(createGame(['xuhuang', 'dingfeng', ...W.slice(1)], ['zhaoyun', 'diaochan', ...W.slice(1)], 0), 0, 0, 3);
    lv(s, 0, 1, 2);
    s = play(s, 0, 8);
    s = play(s, 0, 6);
    s = play(s, 0, 0); // 丁奉的衝陣被擋下
    expect(at(s, 0)).toBe('dingfeng');
  });
});

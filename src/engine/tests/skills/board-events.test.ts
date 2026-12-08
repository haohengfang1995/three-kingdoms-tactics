import { describe, expect, it } from 'vitest';
import { createGame } from '../../engine';
import { at, lv, owner, play, W } from '../helpers';

/* 技能分類「離場、移動、抽牌」的技能（對應 src/engine/skills/board-events.ts） */

describe('離場、移動、抽牌', () => {
  it('絆索：敵人移到身旁時把它翻面', () => {
    let s = lv(createGame(['zhurong', 'diaochan', ...W.slice(1)], ['zhaoyun', 'dingfeng', ...W.slice(1)], 0), 0, 0, 3);
    lv(s, 1, 1, 2);
    s = play(s, 0, 4); // 祝融
    s = play(s, 0, 8);
    s = play(s, 0, 2); // 貂蟬
    s = play(s, 0, 0); // 丁奉衝陣移到 1，被絆索翻面
    expect(at(s, 1)).toBe('dingfeng');
    expect(owner(s, 1)).toBe(0);
  });
});

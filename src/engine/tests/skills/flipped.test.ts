import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, handStat, hasStatus, makeCard, skillIdsOf } from '../../engine';
import { lv, owner, play, stats, sum, W } from '../helpers';

/* 技能分類「被翻面」的技能（對應 src/engine/skills/flipped.ts） */

describe('被翻面', () => {
  it('望江：第二次遭翻面後，讓相鄰敵軍浸水', () => {
    let s = lv(createGame(['sunshangxiang', 'zhaoyun', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4); // 結姻：倒戈（第 1 次翻面）
    s = play(s, 0, 0); // 對方下一張也倒戈
    s = play(s, 0, 1); // 趙雲下 6 > 孫尚香上 4（第 2 次翻面）
    expect(owner(s, 4)).toBe(0);
    expect(hasStatus(s.board[1]!, 'jinshui')).toBe(true);
  });

  it('涅槃：第一次遭翻面會自動翻回來', () => {
    let s = lv(createGame(['pangtong', ...W], ['zhoutai', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 周泰下 8 > 龐統上 6
    expect(owner(s, 4)).toBe(0);
  });

  it('使節：第一個翻轉自己的單位也跟著翻面', () => {
    let s = lv(createGame(['lusu', ...W], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 8); // 締約消耗在不相鄰的牌上
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 趙雲下 6 > 魯肅上 2
    expect(owner(s, 4)).toBe(1);
    expect(owner(s, 1)).toBe(0);
  });

  it('緘默：遭翻轉就離場', () => {
    let s = lv(createGame(['yujin', ...W], ['zhoutai', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 周泰被禁言；下 8 > 于禁上 6
    expect(s.board[4]).toBeNull();
  });

  it('詐屍：遭翻面後回到原主手中，並留下敵方拒馬', () => {
    let s = lv(createGame(['liaohua', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 趙雲下 6 > 廖化上 3
    expect(s.board[4]!.defId).toBe('juma');
    expect(owner(s, 4)).toBe(1);
    expect(s.hands[0].map((c) => c.defId)).toContain('liaohua');
  });

  it('礪艱：第二次遭翻面後去掉抖M', () => {
    let s = lv(createGame(['zhoutai', 'diaochan', ...W.slice(1)], ['diaochan', ...W], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 抖M：第 1 次翻面
    s = play(s, 0, 3); // 抖M：第 2 次翻面
    expect(owner(s, 4)).toBe(0);
    expect(skillIdsOf(s.board[4]!)).not.toContain('1320');
  });

  it('留香：被翻面時原本相鄰的友軍最弱邊 +1', () => {
    let s = lv(createGame(['zhaoyun', 'xunyu', ...W.slice(1)], ['soldier', 'machao', 'guanyu', ...W.slice(2)], 0), 0, 1, 2);
    s = play(s, 0, 3);
    s = play(s, 0, 8);
    s = play(s, 0, 4); // 鼓舞2：趙雲 8/8/8/8
    s = play(s, 0, 5); // 馬超被幕僚擋下
    s = play(s, 0, 0);
    s = play(s, 0, 7); // 關羽上 8 翻荀彧
    expect(owner(s, 4)).toBe(1);
    expect(sum(stats(s, 3))).toBe(33);
  });

  it('託孤：被翻面時原持有方抽 1 張並加點', () => {
    let s = lv(createGame(['liubei', ...W], ['machao', ...W], 0), 0, 0, 5);
    s.piles[0].push(makeCard('diaochan', 0));
    s = play(s, 0, 4);
    s = play(s, 0, 3); // 馬超右 8 翻劉備左 6
    expect(owner(s, 4)).toBe(1);
    const d = s.hands[0].find((c) => c.defId === 'diaochan')!;
    expect(handStat(d, 0)).toBe(2);
  });

  it('抬櫬：被翻面時，翻它的牌朝向自己的邊 -2', () => {
    let s = lv(createGame(['pangde', ...W], ['machao', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    s = play(s, 0, 3); // 馬超右 8 翻龐德左 2
    expect(owner(s, 4)).toBe(1);
    expect(boardStat(s, 3, 1)).toBe(6);
  });
});

describe('被翻面：抽牌後馬上被棄掉', () => {
  it('託孤抽到的牌被對手的典論棄掉時，不會出錯，也不會替別張牌加點', () => {
    // 劉備（Lv5 託孤）在左上，曹丕（Lv5 典論）在右下；己方沒有手牌、牌庫剩 1 張
    const s = createGame(['zhaoyun'], ['machao'], 1);
    s.hands[0] = [];
    s.piles[0] = [makeCard('zhaoyun', 0)];
    s.board[0] = makeCard('liubei', 0, 5);
    s.board[8] = makeCard('caopi', 1, 5);
    // 馬超（左 8）打在上方，翻掉劉備（右 6）
    const { state, events } = applyMove(s, { handIndex: 0, cell: 1 });
    expect(state.board[0]!.owner).toBe(1);
    expect(events.some((e) => e.type === 'discard' && e.player === 0)).toBe(true);
    expect(state.hands[0]).toEqual([]);
  });
});

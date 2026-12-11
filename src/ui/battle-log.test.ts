import { describe, expect, it } from 'vitest';
import { applyMove, createGame, viewFor } from '../engine/engine';
import { CARDS } from '../engine/cards';
import type { FlipCompare, Player } from '../engine/types';
import { compareText, eventEntry } from './battle-log';

const who = (p: Player) => (p === 0 ? '你' : '電腦');

describe('戰報文字', () => {
  it('出牌寫出牌名與位置；看不到的對手手牌改用棋盤上的牌名', () => {
    const s = createGame(CARDS.slice(0, 8).map((c) => c.id), CARDS.slice(8, 16).map((c) => c.id), 1, 3);
    const { state, events } = applyMove(s, { handIndex: 0, cell: 4 });
    const place = events.find((e) => e.type === 'place')!;
    const name = CARDS.find((c) => c.id === state.board[4]!.defId)!.name;
    // 從玩家 0 的視角：對手手牌是看不到內容的牌
    const entry = eventEntry(place, viewFor(s, 0), viewFor(state, 0), who)!;
    expect(entry).toEqual({ text: `電腦打出 ${name}，放在中央`, who: 1, kind: 'move' });
  });

  it('自己倒戈（沒有別的牌翻它）寫成倒戈，不寫成自己翻自己', () => {
    const s = createGame(CARDS.slice(0, 8).map((c) => c.id), CARDS.slice(8, 16).map((c) => c.id), 0, 3);
    const after = applyMove(s, { handIndex: 0, cell: 4 }).state;
    after.board[4]!.owner = 1;
    const name = CARDS.find((c) => c.id === after.board[4]!.defId)!.name;
    expect(eventEntry({ type: 'flip', cell: 4, by: 4, combo: true, to: 1, name }, s, after, who)).toEqual({ text: `${name} 倒戈到電腦這一方`, who: 1, kind: 'flip' });
  });

  it('分身消失：寫出誰進攻與比點；不是比點造成的翻面也寫明分身消失', () => {
    const s = createGame(CARDS.slice(0, 8).map((c) => c.id), CARDS.slice(8, 16).map((c) => c.id), 0, 3);
    const cmp: FlipCompare = { atkSide: 2, defSide: 0, atk: 4, def: 3, skills: [] };
    const leave = { type: 'leave' as const, cell: 3, uid: 99, name: '左慈' };
    expect(eventEntry({ ...leave, clone: { owner: 1, byName: '郭嘉', byOwner: 0, cmp } }, s, s, who)!.text).toBe('你的郭嘉 進攻 電腦的左慈（分身）（下 4 > 上 3），分身消失');
    expect(eventEntry({ ...leave, clone: { owner: 1, byName: '袁術', byOwner: 1 } }, s, s, who)!.text).toBe('電腦的左慈（分身） 將被電腦的袁術 翻面，分身消失');
    expect(eventEntry({ ...leave, clone: { owner: 1 } }, s, s, who)!.text).toBe('電腦的左慈（分身） 將被翻面，分身消失');
    expect(eventEntry(leave, s, s, who)!.text).toBe('左慈 離場');
  });

  it('比點說明寫出實際比較的邊與點數，技能改變比較方式時附上說明', () => {
    const base: FlipCompare = { atkSide: 1, defSide: 3, atk: 8, def: 4, skills: [] };
    expect(compareText(base)).toBe('右 8 > 左 4');
    expect(compareText({ ...base, def: 10, defSide: 0 })).toBe('右 8 > 對方上邊 A');
    expect(compareText({ ...base, rule: 'lower', atk: 2 })).toBe('右 2 < 左 4，點數較低者勝');
    expect(compareText({ ...base, rule: 'always', skills: [{ name: '抖M', desc: '被進攻時一定翻面。' }] })).toBe('被進攻就一定會翻面。【抖M】被進攻時一定翻面。');
  });

  it('技能與擋下的持有方用發動當下的值：同一步裡之後被翻走，仍寫原持有方', () => {
    // 你的夏侯惇（Lv5，左 5）在下方；電腦的周泰登場在左下，先吃【威嚇2】變成 6/6/6/6，再用右 6 翻走夏侯惇
    const s = createGame(['xiahoudun', ...CARDS.slice(0, 7).map((c) => c.id)], ['zhoutai', ...CARDS.slice(8, 15).map((c) => c.id)], 0, 3);
    s.hands[0].find((c) => c.defId === 'xiahoudun')!.level = 5;
    s.hands[1].find((c) => c.defId === 'zhoutai')!.level = 5;
    const mid = applyMove(s, { handIndex: s.hands[0].findIndex((c) => c.defId === 'xiahoudun'), cell: 7 }).state;
    const { state, events } = applyMove(mid, { handIndex: mid.hands[1].findIndex((c) => c.defId === 'zhoutai'), cell: 6 });
    expect(state.board[7]!.owner).toBe(1);
    const weixia = events.find((e) => e.type === 'skill' && e.text.includes('威嚇2'))!;
    expect(eventEntry(weixia, mid, state, who)).toMatchObject({ text: expect.stringMatching(/^你的夏侯惇【威嚇2】/), who: 0 });
  });

  it('翻面寫出當下的牌名，即使被翻的牌在同一步裡離場（例如死節）', () => {
    // 棋盤是空的：被翻的典韋與進攻的龐德都已不在場上
    const s = createGame(CARDS.slice(0, 8).map((c) => c.id), CARDS.slice(8, 16).map((c) => c.id), 0, 3);
    const flip = { type: 'flip' as const, cell: 7, by: 4, combo: false, to: 1 as const, name: '典韋', byName: '龐德', cmp: { atkSide: 2 as const, defSide: 0 as const, atk: 6, def: 3, skills: [] } };
    expect(eventEntry(flip, s, s, who)).toEqual({ text: '電腦的龐德 把 你的典韋 翻面（下 6 > 上 3）', who: 1, kind: 'flip' });
  });

  it('被迫進攻友軍（離間）：翻面寫出進攻那張牌的原持有方與歸屬，沒贏也寫出比點', () => {
    const s = createGame(CARDS.slice(0, 8).map((c) => c.id), CARDS.slice(8, 16).map((c) => c.id), 0, 3);
    const flip = { type: 'flip' as const, cell: 7, by: 4, combo: false, to: 1 as const, byOwner: 0 as const, name: '徐晃', byName: '曹仁', cmp: { atkSide: 2 as const, defSide: 0 as const, atk: 9, def: 8, skills: [] } };
    expect(eventEntry(flip, s, s, who)).toEqual({ text: '你的曹仁 把 你的徐晃 翻面（下 9 > 上 8），歸電腦', who: 1, kind: 'flip' });
    const miss = { type: 'miss' as const, cell: 7, by: 4, owner: 0 as const, name: '徐晃', byName: '曹仁', atkSide: 2 as const, defSide: 0 as const, atk: 7, def: 8 };
    expect(eventEntry(miss, s, s, who)).toEqual({ text: '你的曹仁 沒能把 你的徐晃 翻面（下 7 沒有大於 上 8）', who: 0, kind: 'skill' });
  });

  it('護衛、護駕反攻沒贏：寫出反攻的牌與被攻的敵軍各屬哪一方', () => {
    const s = createGame(CARDS.slice(0, 8).map((c) => c.id), CARDS.slice(8, 16).map((c) => c.id), 0, 3);
    const miss = { type: 'miss' as const, cell: 3, by: 4, owner: 0 as const, targetOwner: 1 as const, name: '孫策', byName: '程普', atkSide: 3 as const, defSide: 1 as const, atk: 7, def: 9 };
    expect(eventEntry(miss, s, s, who)).toEqual({ text: '你的程普 沒能把 電腦的孫策 翻面（左 7 沒有大於 右 9）', who: 0, kind: 'skill' });
  });

  it('擋下翻面時寫出被擋下的那張牌，即使之後換成了別的牌', () => {
    const blocked = { type: 'blocked' as const, cell: 8, by: 7, reason: '犬子', owner: 1 as const, name: '張飛' };
    const s = createGame(CARDS.slice(0, 8).map((c) => c.id), CARDS.slice(8, 16).map((c) => c.id), 0, 3);
    expect(eventEntry(blocked, s, s, who)).toEqual({ text: '電腦的張飛 受【犬子】保護，沒有被翻面', who: 1, kind: 'blocked' });
  });

  it('步數上限：寫出對局因步數上限結束', () => {
    const s = createGame(Array(5).fill('zhaoyun'), Array(5).fill('zhaoyun'), 0);
    expect(eventEntry({ type: 'turnLimit', limit: 30 }, s, s, who)).toEqual({ text: '已經下了 30 手，對局到此結束，依目前盤面計分', kind: 'note' });
  });
});

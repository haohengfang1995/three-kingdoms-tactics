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
    expect(eventEntry({ type: 'flip', cell: 4, by: 4, combo: true, to: 1 }, s, after, who)).toEqual({ text: `${name} 倒戈到電腦這一方`, who: 1, kind: 'flip' });
  });

  it('比點說明寫出實際比較的邊與點數，技能改變比較方式時附上說明', () => {
    const base: FlipCompare = { atkSide: 1, defSide: 3, atk: 8, def: 4, skills: [] };
    expect(compareText(base)).toBe('右 8 > 左 4');
    expect(compareText({ ...base, def: 10, defSide: 0 })).toBe('右 8 > 對方上邊 A');
    expect(compareText({ ...base, rule: 'lower', atk: 2 })).toBe('右 2 < 左 4，點數較低者勝');
    expect(compareText({ ...base, rule: 'always', skills: [{ name: '抖M', desc: '被進攻時一定翻面。' }] })).toBe('被進攻就一定會翻面。【抖M】被進攻時一定翻面。');
  });
});

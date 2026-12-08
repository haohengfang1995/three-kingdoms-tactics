import { describe, expect, it } from 'vitest';
import { applyMove, createGame, DECK_SIZE, legalMoves, score } from '../engine';
import { chooseMove } from '../ai';
import { CARD_MAP, CARDS } from '../cards';
import type { GameState, Player } from '../types';

/* 整局模擬（AI 對戰、隨機對局） */

describe('整局', () => {
  const P0 = ['caocao', 'liubei', 'sunquan', 'lvbu', 'huatuo'];
  const P1 = ['simayi', 'guanyu', 'zhouyu', 'diaochan', 'yuanshao'];

  /** 下到結束；步數上限避免無窮迴圈 */
  function finish(s: GameState, level: 'easy' | 'normal') {
    for (let i = 0; i < 30 && !s.finished; i++) s = applyMove(s, chooseMove(s, level)).state;
    expect(s.finished).toBe(true);
    const cards = s.board.filter((c) => c && !CARD_MAP[c.defId].structure).length + s.hands[0].length + s.hands[1].length;
    expect(score(s, 0) + score(s, 1)).toBe(cards);
    return s;
  }


  it('AI 對 AI 能下完', () => {
    finish(createGame(P0, P1, 0), 'normal');
  });

  it('所有卡隨機對局不會出錯', () => {
    for (let g = 0; g < 80; g++) {
      const pick = () => [...CARDS].sort(() => Math.random() - 0.5).slice(0, DECK_SIZE).map((c) => c.id);
      finish(createGame(pick(), pick(), (g % 2) as Player, g + 1), 'easy');
    }
  });

  it('隨機等級（Lv1～Lv5）隨機出牌 300 局不會出錯', () => {
    let rnd = 12345;
    const r = (n: number) => {
      rnd = (rnd * 1103515245 + 12345) % 2147483648;
      return rnd % n;
    };
    for (let g = 0; g < 300; g++) {
      const pick = () => [...CARDS].sort(() => r(3) - 1).slice(0, DECK_SIZE).map((c) => c.id);
      let s = createGame(pick(), pick(), (g % 2) as Player, g + 1);
      for (const c of [...s.hands[0], ...s.hands[1], ...s.piles[0], ...s.piles[1]]) c.level = 1 + r(5);
      for (let i = 0; i < 40 && !s.finished; i++) {
        const moves = legalMoves(s);
        s = applyMove(s, moves[r(moves.length)]).state;
      }
      expect(s.finished).toBe(true);
    }
  });

  it('困難 AI 首步夠快', () => {
    const s = createGame(P0, P1, 0);
    const t = performance.now();
    chooseMove(s, 'hard');
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

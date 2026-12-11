import { describe, expect, it } from 'vitest';
import crashGames from './fixtures/crash-games.json';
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

describe('曾經讓引擎出錯的對局', () => {
  /*
   * 2026-12-08 以 Lv5 隨機牌組模擬 3 萬局時，有 13 局拋出錯誤（請降、定數等讓牌技能失效時觸發剛烈，
   * 途中有牌被翻走；託孤與蜀陣營加成抽到的牌馬上被典論棄掉）。這裡用同樣的牌組、亂數種子與出牌重播，
   * 並在每一步試算所有出法（錯誤可能發生在 AI 試算、但最後沒選的出法裡）。
   * 2026-12-11 張苞加上繼矛後，第 4 局在第 8 步走偏（犬子換出的張苞多 1 點沒被翻面，武聖改為推開），
   * 錄製的出法只保留前 7 步，之後由下方迴圈依序出第一個合法步打完。
   */
  it.each(crashGames.map((g, i) => [i + 1, g] as const))('第 %i 局能正常打完', (_i, g) => {
    let s = createGame(g.d0.map((id) => ({ id, level: 5 })), g.d1.map((id) => ({ id, level: 5 })), g.first as Player, g.seed);
    for (const [handIndex, cell] of g.moves) {
      if (s.finished) break;
      // 模擬時 AI 會試算每一種出法，有些錯誤發生在試算中，所以每一步都把所有出法跑一次
      for (const m of legalMoves(s)) applyMove(s, m);
      // 錄下的出法必須仍然合法；引擎或亂數順序改變導致重播走偏時，這裡會失敗，提醒重新錄製
      expect(legalMoves(s)).toContainEqual({ handIndex, cell });
      s = applyMove(s, { handIndex, cell }).state;
    }
    for (let k = 0; k < 40 && !s.finished; k++) {
      for (const m of legalMoves(s)) applyMove(s, m);
      s = applyMove(s, legalMoves(s)[0]).state;
    }
    expect(s.finished).toBe(true);
  });
});

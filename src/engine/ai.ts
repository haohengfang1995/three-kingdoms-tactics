import { SIDES, applyMove, boardStat, legalMoves, other, score } from './engine';
import type { GameState, Move, Player } from './types';

export type Difficulty = 'easy' | 'normal' | 'hard';

function evaluate(s: GameState, me: Player): number {
  let v = (score(s, me) - score(s, other(me))) * 100;
  // 次要考量：場上己方卡的總點數越高越不容易被翻
  for (let i = 0; i < 9; i++) {
    const c = s.board[i];
    if (!c) continue;
    const sum = SIDES.reduce<number>((acc, sd) => acc + boardStat(s, i, sd), 0);
    v += c.owner === me ? sum : -sum;
  }
  return v;
}

function search(s: GameState, depth: number, alpha: number, beta: number, me: Player): number {
  if (s.finished || depth === 0) return evaluate(s, me);
  const maximizing = s.turn === me;
  let best = maximizing ? -Infinity : Infinity;
  for (const m of legalMoves(s)) {
    const v = search(applyMove(s, m).state, depth - 1, alpha, beta, me);
    if (maximizing) {
      best = Math.max(best, v);
      alpha = Math.max(alpha, v);
    } else {
      best = Math.min(best, v);
      beta = Math.min(beta, v);
    }
    if (beta <= alpha) break;
  }
  return best;
}

export function chooseMove(s: GameState, difficulty: Difficulty): Move {
  const me = s.turn;
  const moves = legalMoves(s);
  const empty = s.board.filter((c) => !c).length;

  let depth = 1;
  if (difficulty === 'normal') depth = 2;
  if (difficulty === 'hard') depth = empty <= 6 ? empty : 3;

  const scored = moves.map((m) => ({
    m,
    v: search(applyMove(s, m).state, depth - 1, -Infinity, Infinity, me) + Math.random(), // 小亂數打破平手
  }));
  scored.sort((a, b) => b.v - a.v);

  if (difficulty === 'easy' && Math.random() < 0.4) {
    // 簡單模式：有時從前半段隨便挑
    const pool = scored.slice(0, Math.max(1, Math.ceil(scored.length / 2)));
    return pool[Math.floor(Math.random() * pool.length)].m;
  }
  return scored[0].m;
}

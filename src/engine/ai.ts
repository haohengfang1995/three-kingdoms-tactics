import { SIDES, applyMove, boardStat, legalMoves, other, score } from './engine';
import type { GameState, Move, Player } from './types';

export type Difficulty = 'easy' | 'normal' | 'hard';

/**
 * 各難度的搜尋設定：maxDepth 為最多往後看幾步（剩 6 格以下時困難會算到終局），
 * timeMs 為每一步的思考時間上限。逐步加深，時間到就用最後一層完整算完的結果，
 * 所以高等級技能連鎖很多的局面也不會卡住。
 */
const SEARCH: Record<Difficulty, { maxDepth: (empty: number) => number; timeMs: number }> = {
  easy: { maxDepth: () => 1, timeMs: 300 },
  normal: { maxDepth: () => 2, timeMs: 1000 },
  hard: { maxDepth: (empty) => (empty <= 6 ? empty : 3), timeMs: 2000 },
};

class Timeout extends Error {}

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

function search(s: GameState, depth: number, alpha: number, beta: number, me: Player, deadline: number): number {
  if (performance.now() > deadline) throw new Timeout();
  if (s.finished || depth === 0) return evaluate(s, me);
  const maximizing = s.turn === me;
  let best = maximizing ? -Infinity : Infinity;
  for (const m of legalMoves(s)) {
    const v = search(applyMove(s, m).state, depth - 1, alpha, beta, me, deadline);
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

/** 搜尋設定：maxDepth 依空格數決定最多往後看幾步，timeMs 為每一步的思考時間上限 */
export interface SearchOptions {
  maxDepth: (empty: number) => number;
  timeMs: number;
}

/** 依難度設定的搜尋（平衡模擬也用這個，和遊戲中的電腦下法一致） */
export const SEARCH_OPTIONS: Readonly<Record<Difficulty, SearchOptions>> = SEARCH;

/**
 * 逐步加深搜尋，回傳由好到壞排序的候選步。random 用來打破平手（預設 Math.random，模擬時傳入固定種子的亂數）。
 */
export function rankMoves(s: GameState, { maxDepth, timeMs }: SearchOptions, random: () => number = Math.random): { m: Move; v: number }[] {
  const me = s.turn;
  const deadline = performance.now() + timeMs;
  const empty = s.board.filter((c) => !c).length;
  // 每個候選步先算一次結果；小亂數打破平手
  const roots = legalMoves(s).map((m) => ({ m, next: applyMove(s, m).state, v: 0, jitter: random() }));

  let scored = roots.map((r) => ({ m: r.m, v: r.jitter }));
  for (let depth = 1; depth <= maxDepth(empty); depth++) {
    try {
      // 第一層一定算完，避免在很慢的局面退化成亂下
      const limit = depth === 1 ? Infinity : deadline;
      for (const r of roots) r.v = search(r.next, depth - 1, -Infinity, Infinity, me, limit) + r.jitter;
    } catch (e) {
      if (e instanceof Timeout) break; // 這一層沒算完，沿用上一層
      throw e;
    }
    scored = roots.map((r) => ({ m: r.m, v: r.v }));
    // 下一層先算這一層最好的步，讓剪枝更有效
    roots.sort((a, b) => b.v - a.v);
  }
  return scored.sort((a, b) => b.v - a.v);
}

export function chooseMove(s: GameState, difficulty: Difficulty): Move {
  const scored = rankMoves(s, SEARCH[difficulty]);
  if (difficulty === 'easy' && Math.random() < 0.4) {
    // 簡單模式：有時從前半段隨便挑
    const pool = scored.slice(0, Math.max(1, Math.ceil(scored.length / 2)));
    return pool[Math.floor(Math.random() * pool.length)].m;
  }
  return scored[0].m;
}

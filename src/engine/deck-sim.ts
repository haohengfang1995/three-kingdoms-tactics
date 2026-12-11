import { rankMoves, SEARCH_OPTIONS, type SearchOptions } from './ai';
import { CARDS } from './cards';
import { applyMove, createGame, DECK_SIZE, score } from './engine';
import { pairKey, rng, type Tally } from './sim';
import type { Faction, GameState, Move, Player } from './types';

/**
 * 陣容模擬：找出某個陣營最強的 8 人陣容，或比較指定陣容的強弱。
 * 對手一律是隨機 8 名武將（和練習、開發者模式的電腦一樣），先後攻隨機。
 * 不會打包進網頁，由 scripts/deck-sim.ts（npm run sim:deck）與測試使用。
 */

/**
 * 模擬用的 AI：
 * greedy 只看一步，很快，適合大量初篩；需要刻意搭配的組合會被低估。
 * normal、hard 和遊戲中同名難度的搜尋設定相同（hard 每步最多想 2 秒，一局約 7 秒）。
 */
export type SimAi = 'greedy' | 'normal' | 'hard';
export const SIM_AI: Record<SimAi, SearchOptions> = {
  greedy: { maxDepth: () => 1, timeMs: Infinity },
  normal: SEARCH_OPTIONS.normal,
  hard: SEARCH_OPTIONS.hard,
};

/** 拋出錯誤的對局：記下重現所需的一切（引擎問題，應為 0） */
export interface SimError {
  deck0: string[];
  deck1: string[];
  first: Player;
  seed: number;
  moves: Move[];
  error: string;
  stack?: string;
}

/** 陣營的所有武將 id */
export const factionIds = (faction: Faction) => CARDS.filter((c) => c.faction === faction).map((c) => c.id);

/** 從 pool 隨機取 n 張，不重複 */
export function pick(pool: readonly string[], n: number, random: () => number): string[] {
  const a = [...pool];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

/** ids 中取 k 個的所有組合（保持原順序） */
export function combinations<T>(ids: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const rec = (from: number, acc: T[]) => {
    if (acc.length === k) return void out.push(acc);
    for (let i = from; i <= ids.length - (k - acc.length); i++) rec(i + 1, [...acc, ids[i]]);
  };
  rec(0, []);
  return out;
}

/** 打一局，回傳 deck0 的勝分（勝 1、平 0.5、負 0）；引擎出錯時回傳錯誤紀錄 */
export function playGame(deck0: string[], deck1: string[], level: number, ai: SimAi, random: () => number): { win: number } | { error: SimError } {
  const first = (random() < 0.5 ? 0 : 1) as Player;
  const seed = Math.floor(random() * 2 ** 31);
  const entries = (ids: string[]) => ids.map((id) => ({ id, level }));
  let s: GameState = createGame(entries(deck0), entries(deck1), first, seed);
  const moves: Move[] = [];
  try {
    for (let k = 0; k < 40 && !s.finished; k++) {
      const m = rankMoves(s, SIM_AI[ai], random)[0].m;
      moves.push(m);
      s = applyMove(s, m).state;
    }
    if (!s.finished) throw new Error('40 步內沒有結束');
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    // moves 的最後一步可能是 AI 試算時出錯（還沒真的走），重現時要從那個局面試所有合法步
    return { error: { deck0, deck1, first, seed, moves, error: err.message, stack: err.stack?.split('\n').slice(1, 6).map((l) => l.trim()).join(' ← ') } };
  }
  const a = score(s, 0), b = score(s, 1);
  return { win: a > b ? 1 : a < b ? 0 : 0.5 };
}

const add = (t: Record<string, Tally>, key: string, win: number) => {
  t[key] ??= { wins: 0, games: 0 };
  t[key].wins += win;
  t[key].games += 1;
};

export interface PoolResult {
  /** 每名武將所在陣容的勝場 */
  generals: Record<string, Tally>;
  /** 兩名武將同在陣容時的勝場，鍵是 pairKey(a, b) */
  pairs: Record<string, Tally>;
  errors: SimError[];
}

/** 從 pool 隨機組 8 人陣容對上隨機全武將陣容，統計單人與兩兩搭配的勝率 */
export function runPool(opts: { pool: string[]; games: number; level: number; ai: SimAi; seed: number }): PoolResult {
  const random = rng(opts.seed);
  const all = CARDS.map((c) => c.id);
  const r: PoolResult = { generals: {}, pairs: {}, errors: [] };
  for (let g = 0; g < opts.games; g++) {
    const d0 = pick(opts.pool, DECK_SIZE, random);
    const res = playGame(d0, pick(all, DECK_SIZE, random), opts.level, opts.ai, random);
    if ('error' in res) {
      r.errors.push(res.error);
      continue;
    }
    for (const id of d0) add(r.generals, id, res.win);
    for (let i = 0; i < d0.length; i++) for (let j = i + 1; j < d0.length; j++) add(r.pairs, pairKey(d0[i], d0[j]), res.win);
  }
  return r;
}

export interface DeckResult {
  deck: string[];
  tally: Tally;
  errors: SimError[];
}

/** 每副陣容各打 games 局，對手為隨機全武將陣容 */
export function runDecks(opts: { decks: string[][]; games: number; level: number; ai: SimAi; seed: number }): DeckResult[] {
  const random = rng(opts.seed);
  const all = CARDS.map((c) => c.id);
  return opts.decks.map((deck) => {
    const r: DeckResult = { deck, tally: { wins: 0, games: 0 }, errors: [] };
    for (let g = 0; g < opts.games; g++) {
      const res = playGame(deck, pick(all, DECK_SIZE, random), opts.level, opts.ai, random);
      if ('error' in res) r.errors.push(res.error);
      else {
        r.tally.wins += res.win;
        r.tally.games += 1;
      }
    }
    return r;
  });
}

/** 合併多個平行批次的統計 */
export function mergeTallies(into: Record<string, Tally>, from: Record<string, Tally>) {
  for (const [k, t] of Object.entries(from)) {
    into[k] ??= { wins: 0, games: 0 };
    into[k].wins += t.wins;
    into[k].games += t.games;
  }
}

export const winRate = (t: Tally) => (t.games ? t.wins / t.games : 0);
/** 95% 信賴區間的半寬 */
export const margin = (t: Tally) => (t.games ? 1.96 * Math.sqrt((winRate(t) * (1 - winRate(t))) / t.games) : 1);

/**
 * 搭配加成：兩人同隊的勝率，減去只看各自單獨勝率時的預期（加法模型），再除以標準誤差得到 z。
 * z 越大越不像運氣；負的代表互相拖累。
 */
export function pairSynergy(r: PoolResult, minGames = 100) {
  const all = Object.values(r.generals).reduce((a, t) => ({ wins: a.wins + t.wins, games: a.games + t.games }), { wins: 0, games: 0 });
  const base = winRate(all);
  return Object.entries(r.pairs)
    .filter(([, t]) => t.games >= minGames)
    .map(([key, t]) => {
      const [a, b] = key.split('|');
      const expected = Math.min(0.99, Math.max(0.01, winRate(r.generals[a]) + winRate(r.generals[b]) - base));
      const se = Math.sqrt((expected * (1 - expected)) / t.games);
      return { a, b, rate: winRate(t), bonus: winRate(t) - expected, z: (winRate(t) - expected) / se, games: t.games };
    })
    .sort((x, y) => y.z - x.z);
}

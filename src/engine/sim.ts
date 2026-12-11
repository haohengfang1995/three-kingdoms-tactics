import { CARD_MAP, CARDS } from './cards';
import { applyMove, boardStat, createGame, DECK_SIZE, legalMoves, SIDES } from './engine';
import { factionBonus } from './factions';
import type { DeckEntry, GameState, Player } from './types';

/**
 * 平衡模擬：雙方用貪心 AI（每步選當下評分最好的出法）、隨機牌組大量對打，
 * 統計武將、陣營、陣營加成與先後攻的勝率。不會打包進網頁，由 scripts/sim.ts（npm run sim）與測試使用。
 *
 * 貪心 AI 只看一步，需要刻意搭配的組合會被低估；適合看單張強弱與規則的結構性問題。
 */

/**
 * 計分規則（用來比較規則方案，不改變遊戲本身）：
 * hand：目前的規則，場上的牌＋手牌。
 * board：只算場上的牌，平手時才比手牌。
 * second-short：目前的計分，但後攻開局少拿 1 張手牌（那張放在牌庫最上面）。
 * first-ties：目前的計分，平手時先攻勝。
 * first-card：目前的計分，先攻打出的第一張牌四邊 +1。
 */
export type ScoreRule = 'hand' | 'board' | 'second-short' | 'first-ties' | 'first-card';
export const SCORE_RULES: Record<ScoreRule, string> = {
  hand: '目前規則：場上＋手牌',
  board: '方案 A：只算場上，平手才比手牌',
  'second-short': '方案 B：目前計分，後攻少拿 1 張手牌',
  'first-ties': '方案 C：目前計分，平手時先攻勝',
  'first-card': '方案 D：目前計分，先攻第一張牌四邊 +1',
};

export interface SimOptions {
  games: number;
  level: number;
  rule: ScoreRule;
  /** 亂數種子；同一組設定與種子會得到同樣結果 */
  seed?: number;
}

export interface Tally {
  wins: number;
  games: number;
}

export interface SimResult {
  options: SimOptions;
  /** 先攻方的勝場（平手算半場） */
  first: Tally;
  generals: Record<string, Tally>;
  /** 兩名武將同在一副牌組時的勝場，鍵是 pairKey(a, b) */
  pairs: Record<string, Tally>;
  factions: Record<string, Tally>;
  /** 陣營加成：none 或「陣營-tier」 */
  bonuses: Record<string, Tally>;
  /** 拋出錯誤的對局（引擎問題，應為 0） */
  errors: { deck0: string[]; deck1: string[]; first: Player; seed: number; moves: [number, number][]; error: string; stack?: string }[];
}

/** mulberry32 */
export function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates 洗牌，每張牌被抽到的機率相同 */
export function randomDeck(random: () => number, size = DECK_SIZE): string[] {
  const ids = CARDS.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, size);
}

/** 依計分規則算出 p 的分數；board 規則把手牌當平手時的次要比較，first-ties 讓先攻在平手時勝 */
export function ruleScore(s: GameState, p: Player, rule: ScoreRule, first: Player): number {
  const board = s.board.filter((c) => c && c.owner === p && !CARD_MAP[c.defId].structure).length;
  const hand = s.hands[p].length;
  if (rule === 'board') return board + hand / 10;
  return board + hand + (rule === 'first-ties' && p === first ? 0.5 : 0);
}

function evaluate(s: GameState, p: Player, rule: ScoreRule, first: Player): number {
  const foe = (1 - p) as Player;
  let v = (ruleScore(s, p, rule, first) - ruleScore(s, foe, rule, first)) * 100;
  // 次要考量：場上己方牌的點數越高越不容易被翻
  for (let i = 0; i < 9; i++) {
    const c = s.board[i];
    if (!c) continue;
    let t = 0;
    for (const sd of SIDES) t += boardStat(s, i, sd);
    v += c.owner === p ? t : -t;
  }
  return v;
}

function greedyMove(s: GameState, rule: ScoreRule, first: Player, random: () => number) {
  const p = s.turn;
  let best = -Infinity;
  let move = legalMoves(s)[0];
  for (const m of legalMoves(s)) {
    const v = evaluate(applyMove(s, m).state, p, rule, first) + random();
    if (v > best) [best, move] = [v, m];
  }
  return move;
}

const add = (t: Record<string, Tally>, key: string, win: number) => {
  t[key] ??= { wins: 0, games: 0 };
  t[key].wins += win;
  t[key].games += 1;
};

export function simulate(options: SimOptions): SimResult {
  const random = rng(options.seed ?? 1);
  const result: SimResult = { options, first: { wins: 0, games: 0 }, generals: {}, pairs: {}, factions: {}, bonuses: {}, errors: [] };
  const entries = (ids: string[]): DeckEntry[] => ids.map((id) => ({ id, level: options.level }));
  for (let g = 0; g < options.games; g++) {
    const decks = [randomDeck(random), randomDeck(random)];
    const first = (random() < 0.5 ? 0 : 1) as Player;
    const seed = Math.floor(random() * 2 ** 31);
    let s = createGame(entries(decks[0]), entries(decks[1]), first, seed);
    if (options.rule === 'second-short') {
      const second = (1 - first) as Player;
      s.piles[second].unshift(s.hands[second].pop()!);
    }
    // 用引擎的「下一張牌四邊加點」（悲憤的機制）實作先攻第一張牌 +1
    if (options.rule === 'first-card') s.effects[first].nextCardBonus += 1;
    const moves: [number, number][] = [];
    try {
      for (let k = 0; k < 40 && !s.finished; k++) {
        const m = greedyMove(s, options.rule, first, random);
        moves.push([m.handIndex, m.cell]);
        s = applyMove(s, m).state;
      }
      if (!s.finished) throw new Error('40 步內沒有結束');
    } catch (e) {
      result.errors.push({ deck0: decks[0], deck1: decks[1], first, seed, moves, error: e instanceof Error ? e.message : String(e), stack: e instanceof Error ? e.stack?.split('\n').slice(1, 6).map((l) => l.trim()).join(' ← ') : undefined });
      continue;
    }
    const a = ruleScore(s, 0, options.rule, first);
    const b = ruleScore(s, 1, options.rule, first);
    const win0 = a > b ? 1 : a < b ? 0 : 0.5;
    result.first.wins += first === 0 ? win0 : 1 - win0;
    result.first.games += 1;
    ([0, 1] as Player[]).forEach((p) => {
      const win = p === 0 ? win0 : 1 - win0;
      for (const id of decks[p]) {
        add(result.generals, id, win);
        add(result.factions, CARD_MAP[id].faction, win);
      }
      const d = decks[p];
      for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) add(result.pairs, pairKey(d[i], d[j]), win);
      const b = factionBonus(decks[p]);
      add(result.bonuses, b ? `${b.faction}-${b.tier}` : 'none', win);
    });
  }
  return result;
}

/** 兩名武將組合的鍵，與順序無關 */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface Synergy {
  a: string;
  b: string;
  /** 兩人同隊的勝率（%） */
  rate: number;
  /** 只看各自單獨勝率時預期的同隊勝率（%）：兩人各自比 50% 多或少的部分直接相加 */
  expected: number;
  /** rate − expected，正值代表搭配起來比各自加總更強 */
  bonus: number;
  /** bonus 除以標準誤差；組合很多，z 不到 3 的差距多半只是運氣 */
  z: number;
  games: number;
}

/**
 * 計算每組武將的搭配加成。預期勝率用最簡單的加法模型：50 + (A 勝率 − 50) + (B 勝率 − 50)，
 * 夾在 1%～99% 之間。同隊局數少於 minGames 的組合略過。
 */
export function synergies(r: SimResult, minGames = 100): Synergy[] {
  const pct = (t: Tally) => (t.wins / t.games) * 100;
  const out: Synergy[] = [];
  for (const [key, t] of Object.entries(r.pairs)) {
    if (t.games < minGames) continue;
    const [a, b] = key.split('|');
    const rate = pct(t);
    const expected = Math.min(99, Math.max(1, pct(r.generals[a]) + pct(r.generals[b]) - 50));
    const se = Math.sqrt((expected / 100) * (1 - expected / 100) / t.games) * 100;
    out.push({ a, b, rate, expected, bonus: rate - expected, z: (rate - expected) / se, games: t.games });
  }
  return out.sort((x, y) => y.z - x.z);
}

export interface Orphan {
  id: string;
  /** 單獨勝率（%） */
  rate: number;
  /** 搭配加成最明顯的搭檔；沒有任何組合達到門檻時仍列出 z 最高的那位，供參考 */
  best?: Synergy;
}

/**
 * 找出偏弱又沒有好搭檔的武將：單獨勝率的 95% 信賴區間上限低於 50%，
 * 而且沒有任何搭檔的搭配加成 z 值達到 minZ。每名武將有七十多位搭檔，門檻太低時總會有幾組靠運氣過關，所以預設用 3。
 */
export function orphans(r: SimResult, minZ = 3, minGames = 100): Orphan[] {
  const list = synergies(r, minGames);
  const out: Orphan[] = [];
  for (const [id, t] of Object.entries(r.generals)) {
    const p = t.wins / t.games;
    if ((p + 1.96 * Math.sqrt((p * (1 - p)) / t.games)) * 100 >= 50) continue;
    const best = list.find((s) => s.a === id || s.b === id);
    if (best && best.z >= minZ) continue;
    out.push({ id, rate: p * 100, best });
  }
  return out.sort((x, y) => x.rate - y.rate);
}

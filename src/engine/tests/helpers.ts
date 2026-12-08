import { applyMove, boardStat, createGame, makeCard } from '../engine';
import type { GameState, Player } from '../types';

/** 引擎測試共用的牌組與小工具 */

/*
 * 測試用武將（Lv1，上／右／下／左）：
 *   趙雲 6/6/6/6、馬超 3/8/3/8、關羽 8/3/4/7 —— 白板
 *   貂蟬 1/1/1/1 —— Lv1 有離心（只對非女性的相鄰敵軍發動）
 */
export const W = ['zhaoyun', 'zhaoyun', 'zhaoyun', 'zhaoyun'];

export function play(s: GameState, h: number, c: number) {
  return applyMove(s, { handIndex: h, cell: c }).state;
}
export const owner = (s: GameState, cell: number) => s.board[cell]!.owner;
export const stats = (s: GameState, cell: number) => [0, 1, 2, 3].map((sd) => boardStat(s, cell, sd as 0));

/** 找出讓 check 成立的種子，確認 50% 機率的兩種結果都會出現 */
export function seedsFor(run: (seed: number) => boolean) {
  const hit: number[] = [], miss: number[] = [];
  for (let seed = 1; seed <= 40; seed++) (run(seed) ? hit : miss).push(seed);
  return { hit, miss };
}

export const EIGHT = ['caocao', 'liubei', 'sunquan', 'lvbu', 'huatuo', 'zhaoyun', 'guanyu', 'machao'];
/** 指定雙方手牌與牌庫（不洗牌） */
export function setup(hand0: string[], pile0: string[], hand1: string[], pile1: string[], first: Player) {
  const s = createGame(hand0, hand1, first);
  s.piles = [pile0.map((id) => makeCard(id, 0)), pile1.map((id) => makeCard(id, 1))];
  return s;
}

/** 把某方手牌第 i 張設成指定等級 */
export function lv(s: GameState, p: Player, i: number, level: number) {
  s.hands[p][i].level = level;
  return s;
}

export const at = (s: GameState, cell: number) => s.board[cell]?.defId;

/** 出牌並回傳技能訊息 */
export function step(s: GameState, h: number, c: number): [GameState, string[]] {
  const r = applyMove(s, { handIndex: h, cell: c });
  return [r.state, r.events.flatMap((e) => (e.type === 'skill' ? [e.text] : []))];
}
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export const flipOf = (events: ReturnType<typeof applyMove>['events']) => events.find((e) => e.type === 'flip');

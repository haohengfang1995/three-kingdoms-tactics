import type { Player, Side } from './types';

/*
 * 棋盤幾何。棋盤編號：
 *   0 1 2
 *   3 4 5
 *   6 7 8
 */

export const SIDES: Side[] = [0, 1, 2, 3];
export const CORNERS = new Set([0, 2, 6, 8]);
export const EDGE_MIDS = new Set([1, 3, 5, 7]);

export const opposite = (s: Side): Side => ((s + 2) % 4) as Side;
export const other = (p: Player): Player => (p === 0 ? 1 : 0);

export function neighbor(cell: number, side: Side): number | null {
  const r = Math.floor(cell / 3);
  const c = cell % 3;
  switch (side) {
    case 0: return r > 0 ? cell - 3 : null;
    case 1: return c < 2 ? cell + 1 : null;
    case 2: return r < 2 ? cell + 3 : null;
    case 3: return c > 0 ? cell - 1 : null;
  }
}

export function adjacentCells(cell: number): number[] {
  return SIDES.map((sd) => neighbor(cell, sd)).filter((n): n is number => n !== null);
}

/** from 朝向 to 的那一邊；兩格不相鄰時回傳 null */
export function sideToward(from: number, to: number): Side | null {
  return SIDES.find((sd) => neighbor(from, sd) === to) ?? null;
}

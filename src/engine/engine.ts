import { CARD_MAP } from './cards';
import { adjacentCells, neighbor, opposite, other, SIDES } from './board';
import { levelOf, type LevelData } from './levels';
import { SKILLS, type Attack, type SkillContext, type SkillHandler } from './skills';
import type { CardInstance, GameEvent, GameState, Move, Player, Side, Stats } from './types';

/*
 * 規則引擎：純函式、不碰 DOM，之後做線上對戰時可以直接搬到伺服器端。
 * 卡片的點數與技能依等級從 levels.ts 的 levelOf(id, level) 取得，技能效果見 skills.ts。
 *
 * 一步的結算順序：
 *   1. 出牌玩家的回合開始技能
 *   2. 牌放上棋盤（結姻：這張牌倒戈）
 *   3. 其他牌對「有牌進場」的反應（先登、飛矢；飛矢攔截成功則跳過 4、5）
 *   4. 登場技能
 *   5. 登場比點 → 同時翻面 → 被翻面、友軍被翻面、戰後、協同等技能
 *   6. 出牌玩家的回合結束技能（依棋盤格 0→8）
 */

export { SIDES, neighbor, opposite, other };

const clamp = (v: number) => Math.max(1, Math.min(10, v));

// ───────── 卡片等級資料 ─────────

const levelCache = new Map<string, LevelData>();
function levelData(card: CardInstance): LevelData {
  const key = `${card.defId}:${card.level}`;
  let data = levelCache.get(key);
  if (!data) {
    data = levelOf(card.defId, card.level) ?? levelOf(card.defId, 1)!;
    levelCache.set(key, data);
  }
  return data;
}

/** 這張牌在目前等級的技能 ID（含未實作） */
export function skillIdsOf(card: CardInstance): string[] {
  return levelData(card).skills.map((k) => k.id).filter((id): id is string => !!id);
}

/** 這張牌已實作的技能 */
function handlersOf(card: CardInstance): [string, SkillHandler][] {
  return skillIdsOf(card).flatMap((id) => (SKILLS[id] ? [[id, SKILLS[id]] as [string, SkillHandler]] : []));
}

function skillName(card: CardInstance, id: string): string {
  const name = levelData(card).skills.find((k) => k.id === id)?.name ?? SKILLS[id]?.name ?? id;
  return name.replace(/（ID \d+）$/, '');
}

/** 這張牌在目前等級、未經技能增減的四邊點數 */
export function baseStats(card: CardInstance): Stats {
  return levelData(card).stats;
}

// ───────── 建立對局 ─────────

let uidSeq = 1;
export function makeCard(defId: string, owner: Player, level = 1): CardInstance {
  return { uid: uidSeq++, defId, level, owner, origin: owner, mods: [0, 0, 0, 0], placedAt: -1, flipped: 0, marks: {} };
}

export function createGame(deck0: string[], deck1: string[], first: Player): GameState {
  return {
    board: Array(9).fill(null),
    hands: [deck0.map((id) => makeCard(id, 0)), deck1.map((id) => makeCard(id, 1))],
    turn: first,
    turnNo: 0,
    effects: [{ nextCardDefects: false }, { nextCardDefects: false }],
    finished: false,
  };
}

export function cloneState(s: GameState): GameState {
  const cc = (c: CardInstance): CardInstance => ({ ...c, mods: [...c.mods] as Stats, marks: { ...c.marks } });
  return {
    board: s.board.map((c) => (c ? cc(c) : null)),
    hands: [s.hands[0].map(cc), s.hands[1].map(cc)],
    turn: s.turn,
    turnNo: s.turnNo,
    effects: [{ ...s.effects[0] }, { ...s.effects[1] }],
    finished: s.finished,
  };
}

// ───────── 點數 ─────────

/** 手牌上的點數 */
export function handStat(card: CardInstance, side: Side): number {
  return clamp(baseStats(card)[side] + card.mods[side]);
}

/** 場上卡某一邊的實際點數 */
export function boardStat(s: GameState, cell: number, side: Side): number {
  const card = s.board[cell]!;
  return clamp(baseStats(card)[side] + card.mods[side]);
}

const totalStat = (s: GameState, cell: number) => SIDES.reduce<number>((acc, sd) => acc + boardStat(s, cell, sd), 0);

// ───────── 結算 ─────────

class Resolver implements SkillContext {
  constructor(readonly s: GameState, readonly events: GameEvent[]) {}

  stat(cell: number, side: Side) {
    return boardStat(this.s, cell, side);
  }

  total(cell: number) {
    return totalStat(this.s, cell);
  }

  handTotal(card: CardInstance) {
    return SIDES.reduce<number>((acc, sd) => acc + handStat(card, sd), 0);
  }

  adjust(card: CardInstance, delta: number, sides: readonly Side[] = SIDES) {
    let d = delta;
    for (const holder of this.s.board) {
      if (!holder) continue;
      for (const [, h] of handlersOf(holder)) if (h.adjustAura) d = h.adjustAura(holder, card, d);
    }
    if (!d) return;
    for (const sd of sides) card.mods[sd] += d;
  }

  say(card: CardInstance, skillId: string, text: string) {
    this.events.push({ type: 'skill', uid: card.uid, text: `${CARD_MAP[card.defId].name}【${skillName(card, skillId)}】：${text}` });
  }

  /** 對 cell 上的每個技能呼叫 fn */
  each(cell: number, fn: (h: SkillHandler, card: CardInstance) => void) {
    const card = this.s.board[cell];
    if (!card) return;
    for (const [, h] of handlersOf(card)) fn(h, card);
  }

  flip(cell: number, to: Player, by: number, combo = by === cell) {
    const card = this.s.board[cell];
    if (!card || card.owner === to) return;
    const prev = card.owner;
    card.owner = to;
    card.flipped++;
    this.events.push({ type: 'flip', cell, by, combo });
    this.each(cell, (h) => h.onFlipped?.(this, cell, prev));
    for (const n of adjacentCells(cell)) {
      if (this.s.board[n]?.owner === prev) this.each(n, (h) => h.onAllyFlipped?.(this, n, cell, to));
    }
  }

  /** 攻擊範圍：相鄰的敵牌；有箭矢時可穿過空格 */
  private targets(cell: number, entering: boolean): Attack[] {
    const me = this.s.board[cell]!;
    const arrow = skillIdsOf(me).includes('1151');
    const list: Attack[] = [];
    for (const side of SIDES) {
      let n = neighbor(cell, side);
      let adjacent = true;
      while (n !== null && !this.s.board[n] && arrow) {
        n = neighbor(n, side);
        adjacent = false;
      }
      const t = n !== null ? this.s.board[n] : null;
      if (n === null || !t || t.owner === me.owner) continue;
      const defSide = opposite(side);
      list.push({ from: cell, target: n, atkSide: side, defSide, atk: this.stat(cell, side), def: this.stat(n, defSide), entering, adjacent });
    }
    return list;
  }

  attack(cell: number, opts: { only?: number; entering?: boolean } = {}): number[] {
    const me = this.s.board[cell];
    if (!me) return [];
    const entering = opts.entering ?? false;
    const attacker = me.owner;
    const mine = handlersOf(me).map(([, h]) => h);
    const attacks = this.targets(cell, entering).filter((a) => opts.only === undefined || a.target === opts.only);
    if (!attacks.length) return [];

    const wins: Attack[] = [];
    let reversedBy: number | null = null;
    for (const a of attacks) {
      const theirs = handlersOf(this.s.board[a.target]!).map(([, h]) => h);
      if (reversedBy === null && theirs.some((h) => h.interceptAttack?.(this, a.target, a))) {
        reversedBy = a.target;
        continue;
      }
      for (const h of mine) h.modifyAttack?.(this, a);
      for (const h of theirs) h.modifyDefense?.(this, a);
      const lowerWins = mine.some((h) => h.lowerWins) || theirs.some((h) => h.lowerWins);
      const win = theirs.some((h) => h.alwaysFlipped) || (lowerWins ? a.atk < a.def : a.atk > a.def);
      if (win) wins.push(a);
    }

    // 同時翻面
    for (const a of wins) this.flip(a.target, attacker, cell, false);
    if (reversedBy !== null) this.flip(cell, this.s.board[reversedBy]!.owner, reversedBy, true);
    const flipped = wins.map((a) => a.target).filter((t) => this.s.board[t]!.owner === attacker);

    // 戰後：仍是自己的牌才發動
    if (this.s.board[cell]?.owner === attacker) {
      const sides = wins.map((a) => a.atkSide);
      for (const h of mine) h.afterAttack?.(this, cell, flipped, sides, entering);
    }
    // 協同：相鄰友軍翻轉其他牌之後
    if (flipped.length) {
      for (const n of adjacentCells(cell)) {
        if (this.s.board[n]?.owner === attacker) this.each(n, (h) => h.onAllyFlips?.(this, n, cell));
      }
    }
    return flipped;
  }
}

export function legalMoves(s: GameState): Move[] {
  if (s.finished) return [];
  const moves: Move[] = [];
  const hand = s.hands[s.turn];
  for (let h = 0; h < hand.length; h++)
    for (let c = 0; c < 9; c++) if (!s.board[c]) moves.push({ handIndex: h, cell: c });
  return moves;
}

/** 執行一步，回傳新狀態與事件（不修改原狀態） */
export function applyMove(prev: GameState, move: Move): { state: GameState; events: GameEvent[] } {
  const s = cloneState(prev);
  const events: GameEvent[] = [];
  const r = new Resolver(s, events);
  const p = s.turn;
  if (s.finished) throw new Error('遊戲已結束');
  if (s.board[move.cell]) throw new Error('這格已經有卡');
  const card = s.hands[p][move.handIndex];
  if (!card) throw new Error('手牌不存在');

  // 1. 回合開始
  for (let cell = 0; cell < 9; cell++) {
    if (s.board[cell]?.owner === p) r.each(cell, (h) => h.onTurnStart?.(r, cell));
  }

  // 2. 出牌
  s.hands[p].splice(move.handIndex, 1);
  card.owner = p;
  card.placedAt = s.turnNo;
  s.board[move.cell] = card;
  events.push({ type: 'place', player: p, cell: move.cell, uid: card.uid });
  if (s.effects[p].nextCardDefects) {
    s.effects[p].nextCardDefects = false;
    card.owner = other(p);
    events.push({ type: 'skill', uid: card.uid, text: `${CARD_MAP[card.defId].name} 受【結姻】影響，登場即倒戈` });
  }

  // 3. 其他牌的反應
  let intercepted = false;
  for (let cell = 0; cell < 9 && !intercepted; cell++) {
    if (cell === move.cell || !s.board[cell]) continue;
    r.each(cell, (h) => {
      if (!intercepted && h.onOtherEnter?.(r, cell, move.cell)) intercepted = true;
    });
  }

  // 4、5. 登場技能與比點
  if (!intercepted) {
    let skipAttack = false;
    r.each(move.cell, (h) => {
      if (h.onEnter?.(r, move.cell) === 'skipAttack') skipAttack = true;
    });
    if (!skipAttack) r.attack(move.cell, { entering: true });
  }

  // 6. 回合結束
  for (let cell = 0; cell < 9; cell++) {
    if (s.board[cell]?.owner === p) r.each(cell, (h) => h.onTurnEnd?.(r, cell));
  }

  s.turnNo++;
  s.turn = other(p);
  s.finished = s.board.every((c) => c !== null);
  return { state: s, events };
}

/** 分數 = 場上自己的卡 + 手上剩下的卡 */
export function score(s: GameState, p: Player): number {
  return s.board.filter((c) => c && c.owner === p).length + s.hands[p].length;
}

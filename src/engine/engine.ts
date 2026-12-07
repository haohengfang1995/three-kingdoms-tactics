import { CARD_MAP } from './cards';
import type { CardInstance, GameEvent, GameState, Move, Player, Side, Stats } from './types';

/*
 * 規則引擎：純函式、不碰 DOM，之後做線上對戰時可以直接搬到伺服器端（或照著移植成 Java）。
 * 棋盤編號：
 *   0 1 2
 *   3 4 5
 *   6 7 8
 */

export const SIDES: Side[] = [0, 1, 2, 3];
export const opposite = (s: Side): Side => ((s + 2) % 4) as Side;
export const other = (p: Player): Player => (p === 0 ? 1 : 0);
const CORNERS = new Set([0, 2, 6, 8]);
const EDGE_MIDS = new Set([1, 3, 5, 7]);
const QIQIN_MAX = 3;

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

/** 斜角：[目標格, 我方朝向的兩邊, 對方朝向的兩邊] */
function diagonals(cell: number): [number, [Side, Side], [Side, Side]][] {
  const r = Math.floor(cell / 3);
  const c = cell % 3;
  const out: [number, [Side, Side], [Side, Side]][] = [];
  const add = (dr: number, dc: number, mine: [Side, Side]) => {
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nr > 2 || nc < 0 || nc > 2) return;
    out.push([nr * 3 + nc, mine, [opposite(mine[0]), opposite(mine[1])]]);
  };
  add(-1, 1, [0, 1]);
  add(1, 1, [2, 1]);
  add(1, -1, [2, 3]);
  add(-1, -1, [0, 3]);
  return out;
}

const skillOf = (card: CardInstance) => CARD_MAP[card.defId].skill;
const clamp = (v: number) => Math.max(1, Math.min(10, v));

let uidSeq = 1;
export function makeCard(defId: string, owner: Player): CardInstance {
  return { uid: uidSeq++, defId, owner, mods: [0, 0, 0, 0], placedAt: -1, flipped: 0 };
}

export function createGame(deck0: string[], deck1: string[], first: Player): GameState {
  return {
    board: Array(9).fill(null),
    hands: [deck0.map((id) => makeCard(id, 0)), deck1.map((id) => makeCard(id, 1))],
    turn: first,
    turnNo: 0,
    pendingMod: [0, 0],
    finished: false,
  };
}

export function cloneState(s: GameState): GameState {
  const cc = (c: CardInstance): CardInstance => ({ ...c, mods: [...c.mods] as Stats });
  return {
    board: s.board.map((c) => (c ? cc(c) : null)),
    hands: [s.hands[0].map(cc), s.hands[1].map(cc)],
    turn: s.turn,
    turnNo: s.turnNo,
    pendingMod: [...s.pendingMod] as [number, number],
    finished: s.finished,
  };
}

/** 手牌上的點數（不含場上被動） */
export function handStat(card: CardInstance, side: Side): number {
  return clamp(CARD_MAP[card.defId].stats[side] + card.mods[side]);
}

/** 場上卡某一邊的實際點數（含被動技能） */
export function boardStat(s: GameState, cell: number, side: Side): number {
  const card = s.board[cell]!;
  let v = CARD_MAP[card.defId].stats[side] + card.mods[side];
  const skill = skillOf(card);
  if (skill === 'shenmou' && CORNERS.has(cell)) v += 2;
  if (skill === 'tieqi' && EDGE_MIDS.has(cell)) v += 2;
  if (skill === 'jieyin') {
    const allies = adjacentCells(cell).filter((n) => s.board[n]?.owner === card.owner).length;
    v += Math.min(2, allies);
  }
  if (skill === 'baima') {
    const r = Math.floor(cell / 3);
    for (let i = r * 3; i < r * 3 + 3; i++) {
      const o = s.board[i];
      if (o && i !== cell && o.owner === card.owner) v += 1;
    }
  }
  if (skill === 'zuoduan') {
    for (let i = 0; i < 9; i++) {
      const o = s.board[i];
      if (o && i !== cell && o.owner === card.owner && CARD_MAP[o.defId].faction === 'wu') v += 1;
    }
  }
  return clamp(v);
}

function adjacentCells(cell: number): number[] {
  return SIDES.map((sd) => neighbor(cell, sd)).filter((n): n is number => n !== null);
}

function hasAdjacentAlly(s: GameState, cell: number, skill: string): boolean {
  const me = s.board[cell]!;
  return adjacentCells(cell).some((n) => {
    const o = s.board[n];
    return !!o && o.owner === me.owner && skillOf(o) === skill;
  });
}

/** 防守方是否受保護（典韋、諸葛亮） */
function protectedReason(s: GameState, cell: number): string | null {
  const card = s.board[cell]!;
  if (skillOf(card) === 'kongcheng' && s.turnNo <= card.placedAt + 1) return '空城';
  if (hasAdjacentAlly(s, cell, 'huwei')) return '護衛';
  return null;
}

interface Attack {
  target: number;
  atk: number;
  def: number;
  /** 攻擊者用到的邊（夏侯惇剛烈要扣這邊） */
  atkSide: Side;
}

function attacksFrom(s: GameState, cell: number, entering: boolean): Attack[] {
  const me = s.board[cell]!;
  const skill = skillOf(me);
  // 夏侯淵【神速】：登場當下比點各邊 +1
  const bonus = entering && skill === 'shensu' ? 1 : 0;
  const atkStat = (side: Side) => Math.min(10, boardStat(s, cell, side) + bonus);
  const list: Attack[] = [];
  for (const side of SIDES) {
    const n = neighbor(cell, side);
    if (n === null) continue;
    const t = s.board[n];
    if (!t) {
      // 黃忠【烈弓】：隔一個空格攻擊同一直線的敵卡
      if (skill !== 'liegong') continue;
      const far = neighbor(n, side);
      const ft = far !== null ? s.board[far] : null;
      if (far !== null && ft && ft.owner !== me.owner)
        list.push({ target: far, atk: atkStat(side), def: boardStat(s, far, opposite(side)), atkSide: side });
      continue;
    }
    if (t.owner === me.owner) continue;
    list.push({ target: n, atk: atkStat(side), def: boardStat(s, n, opposite(side)), atkSide: side });
  }
  if (skillOf(me) === 'longdan') {
    for (const [n, mine, theirs] of diagonals(cell)) {
      const t = s.board[n];
      if (!t || t.owner === me.owner) continue;
      const a0 = atkStat(mine[0]);
      const a1 = atkStat(mine[1]);
      const def = Math.min(boardStat(s, n, theirs[0]), boardStat(s, n, theirs[1]));
      list.push({ target: n, atk: Math.min(a0, a1), def, atkSide: a0 <= a1 ? mine[0] : mine[1] });
    }
  }
  return list;
}

/** 計算 cell 上的卡發動攻擊，回傳被翻轉的格子 */
function resolveAttacks(s: GameState, cell: number, combo: boolean, events: GameEvent[], entering = false): number[] {
  const me = s.board[cell]!;
  const mySkill = skillOf(me);
  const ignore = mySkill === 'baiyi';
  const flips: { target: number; atkSide: Side }[] = [];

  for (const a of attacksFrom(s, cell, entering)) {
    const target = s.board[a.target]!;
    const tSkill = skillOf(target);
    let def = a.def;
    if (!ignore && hasAdjacentAlly(s, a.target, 'rende')) def += 1;
    if (mySkill === 'biyue') def -= 2;
    let need = def + 1;
    if (!ignore && tSkill === 'wushuang') need = def + 2;
    if (mySkill === 'wusheng') need -= 1;
    if (a.atk < need) continue;
    const reason = ignore ? null : protectedReason(s, a.target);
    if (reason) {
      events.push({ type: 'blocked', cell: a.target, by: cell, reason });
      continue;
    }
    flips.push({ target: a.target, atkSide: a.atkSide });
  }

  // 同時翻轉
  const attacker = me.owner;
  let rebelledFrom: number | null = null;
  for (const f of flips) {
    const t = s.board[f.target]!;
    t.owner = attacker;
    t.flipped++;
    events.push({ type: 'flip', cell: f.target, by: cell, combo });
    const tSkill = skillOf(t);
    if (tSkill === 'ganglie') {
      me.mods[f.atkSide] -= 2;
      events.push({ type: 'skill', uid: t.uid, text: `${CARD_MAP[t.defId].name}【剛烈】：${CARD_MAP[me.defId].name} 的攻擊邊 -2` });
    }
    if (tSkill === 'qiqin' && t.flipped <= QIQIN_MAX) {
      addAll(t, 1);
      events.push({ type: 'skill', uid: t.uid, text: `${CARD_MAP[t.defId].name}【七擒】：各邊 +1` });
    }
    if (tSkill === 'fangu' && t.flipped === 1 && rebelledFrom === null) rebelledFrom = f.target;
  }
  // 魏延【反骨】：攻擊者翻到魏延原本的陣營
  if (rebelledFrom !== null) {
    me.owner = other(attacker);
    me.flipped++;
    events.push({ type: 'skill', uid: s.board[rebelledFrom]!.uid, text: `魏延【反骨】：${CARD_MAP[me.defId].name} 倒戈` });
    events.push({ type: 'flip', cell, by: rebelledFrom, combo: true });
  }

  const flipped = flips.map((f) => f.target);
  // 張飛咆哮：連鎖
  if (mySkill === 'paoxiao' || combo) {
    const chained: number[] = [];
    for (const f of flipped) chained.push(...resolveAttacks(s, f, true, events));
    return [...flipped, ...chained];
  }
  return flipped;
}

function addAll(card: CardInstance, n: number) {
  for (const sd of SIDES) card.mods[sd] += n;
}

function totalStat(s: GameState, cell: number): number {
  return SIDES.reduce<number>((acc, sd) => acc + boardStat(s, cell, sd), 0);
}

function onEnter(s: GameState, cell: number, events: GameEvent[]) {
  const me = s.board[cell]!;
  const name = CARD_MAP[me.defId].name;
  const foe = other(me.owner);
  const say = (text: string) => events.push({ type: 'skill', uid: me.uid, text: `${name}${text}` });

  switch (skillOf(me)) {
    case 'yiji':
      s.pendingMod[foe] -= 1;
      say('【遺計】：對手下一張卡各邊 -1');
      break;
    case 'huogong': {
      let hit = 0;
      for (const sd of SIDES) {
        const n = neighbor(cell, sd);
        const t = n !== null ? s.board[n] : null;
        if (t && t.owner === foe) { t.mods[opposite(sd)] -= 2; hit++; }
      }
      if (hit) say(`【火攻】：${hit} 張敵卡朝向邊 -2`);
      break;
    }
    case 'jieying': {
      const hand = s.hands[foe];
      if (hand.length) {
        const sum = (c: CardInstance) => SIDES.reduce<number>((acc, sd) => acc + handStat(c, sd), 0);
        const target = hand.reduce((best, c) => (sum(c) > sum(best) ? c : best));
        addAll(target, -1);
        say(`【劫營】：對手手牌 ${CARD_MAP[target.defId].name} 各邊 -1`);
      }
      break;
    }
    case 'lianying': {
      let hit = 0;
      const r = Math.floor(cell / 3), c = cell % 3;
      for (let i = 0; i < 9; i++) {
        const t = s.board[i];
        if (i === cell || !t || t.owner !== foe) continue;
        if (Math.floor(i / 3) === r || i % 3 === c) { addAll(t, -1); hit++; }
      }
      if (hit) say(`【連營】：${hit} 張敵卡各邊 -1`);
      break;
    }
    case 'qingnang': {
      let hit = 0;
      for (const n of adjacentCells(cell)) {
        const t = s.board[n];
        if (t && t.owner === me.owner) { addAll(t, 1); hit++; }
      }
      if (hit) say(`【青囊】：${hit} 張己方卡各邊 +1`);
      break;
    }
    case 'baonue': {
      for (const n of adjacentCells(cell)) {
        const t = s.board[n];
        if (t && t.owner === me.owner) addAll(t, -1);
      }
      addAll(me, 2);
      say('【暴虐】：自身各邊 +2，相鄰己方卡各邊 -1');
      break;
    }
    case 'sishi': {
      const count = (p: Player) => s.board.filter((t, i) => t && i !== cell && t.owner === p).length;
      if (count(me.owner) < count(foe)) {
        addAll(me, 2);
        say('【四世】：劣勢時自身各邊 +2');
      }
      break;
    }
    case 'luoyi': {
      for (const sd of SIDES) {
        const n = neighbor(cell, sd);
        const t = n !== null ? s.board[n] : null;
        if (t && t.owner === foe) me.mods[sd] += 2;
        else if (!t) me.mods[sd] -= 1;
      }
      say('【裸衣】：朝向敵卡的邊 +2，朝向空處的邊 -1');
      break;
    }
    case 'lianhuan': {
      const foes = adjacentCells(cell).filter((n) => s.board[n]?.owner === foe);
      if (foes.length >= 2) {
        for (const n of foes) addAll(s.board[n]!, -1);
        say(`【連環】：${foes.length} 張敵卡各邊 -1`);
      }
      break;
    }
    case 'kurou': {
      addAll(me, -1);
      for (const c of s.hands[me.owner]) addAll(c, 1);
      say('【苦肉】：自身各邊 -1，己方手牌各邊 +1');
      break;
    }
    case 'dimeng': {
      let hit = 0;
      for (const n of adjacentCells(cell)) {
        const t = s.board[n];
        if (t && t.owner === me.owner && CARD_MAP[t.defId].faction !== 'wu') { addAll(t, 1); hit++; }
      }
      if (hit) say(`【締盟】：${hit} 張己方非吳將各邊 +1`);
      break;
    }
    case 'weidi': {
      addAll(me, 2);
      s.pendingMod[foe] += 1;
      say('【偽帝】：自身各邊 +2，對手下一張卡各邊 +1');
      break;
    }
  }
}

/** 回合結束技能：只有該回合玩家場上的卡會發動，依格子順序結算 */
function onTurnEnd(s: GameState, p: Player, events: GameEvent[]) {
  for (let cell = 0; cell < 9; cell++) {
    const me = s.board[cell];
    if (!me || me.owner !== p) continue;
    const name = CARD_MAP[me.defId].name;
    switch (skillOf(me)) {
      case 'wangzuo': {
        const allies = adjacentCells(cell).filter((n) => s.board[n]?.owner === p);
        if (!allies.length) break;
        const low = allies.reduce((a, b) => (totalStat(s, b) < totalStat(s, a) ? b : a));
        addAll(s.board[low]!, 1);
        events.push({ type: 'skill', uid: me.uid, text: `${name}【王佐】：${CARD_MAP[s.board[low]!.defId].name} 各邊 +1` });
        break;
      }
      case 'hanzhan': {
        if (adjacentCells(cell).some((n) => s.board[n] && s.board[n]!.owner !== p)) {
          addAll(me, 1);
          events.push({ type: 'skill', uid: me.uid, text: `${name}【酣戰】：自身各邊 +1` });
        }
        break;
      }
      case 'leigong': {
        let best = -1;
        for (let i = 0; i < 9; i++) {
          const t = s.board[i];
          if (t && t.owner !== p && (best < 0 || totalStat(s, i) > totalStat(s, best))) best = i;
        }
        if (best >= 0) {
          addAll(s.board[best]!, -1);
          events.push({ type: 'skill', uid: me.uid, text: `${name}【雷公】：${CARD_MAP[s.board[best]!.defId].name} 各邊 -1` });
        }
        break;
      }
    }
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
  const p = s.turn;
  if (s.finished) throw new Error('遊戲已結束');
  if (s.board[move.cell]) throw new Error('這格已經有卡');
  const card = s.hands[p][move.handIndex];
  if (!card) throw new Error('手牌不存在');

  s.hands[p].splice(move.handIndex, 1);
  card.owner = p;
  card.placedAt = s.turnNo;
  s.board[move.cell] = card;
  events.push({ type: 'place', player: p, cell: move.cell, uid: card.uid });

  const pm = s.pendingMod[p];
  if (pm !== 0) {
    addAll(card, pm);
    events.push({ type: 'skill', uid: card.uid, text: `${CARD_MAP[card.defId].name} 受前一手技能影響，各邊 ${pm > 0 ? '+' : ''}${pm}` });
    s.pendingMod[p] = 0;
  }

  onEnter(s, move.cell, events);
  const flipped = resolveAttacks(s, move.cell, false, events, true).filter((c) => c !== move.cell);

  // 戰後技能（卡片仍屬於自己時才發動）
  if (card.owner === p && skillOf(card) === 'jianxiong' && flipped.length) {
    addAll(card, flipped.length);
    events.push({ type: 'skill', uid: card.uid, text: `曹操【奸雄】：各邊 +${flipped.length}` });
  }
  if (card.owner === p && skillOf(card) === 'weizhen' && flipped.length >= 2 && s.hands[other(p)].length) {
    for (const c of s.hands[other(p)]) addAll(c, -1);
    events.push({ type: 'skill', uid: card.uid, text: '張遼【威震】：對手手牌各邊 -1' });
  }

  onTurnEnd(s, p, events);

  s.turnNo++;
  s.turn = other(p);
  s.finished = s.board.every((c) => c !== null);
  return { state: s, events };
}

/** 分數 = 場上自己的卡 + 手上剩下的卡 */
export function score(s: GameState, p: Player): number {
  return s.board.filter((c) => c && c.owner === p).length + s.hands[p].length;
}

import { other } from '../engine/board';
import { applyMove, createGame, openingBonusNotes, score, viewFor } from '../engine/engine';
import { CARD_MAP } from '../engine/cards';
import type { GameEvent, GameState, Player } from '../engine/types';
import { cleanName, duelDeckProblem, DUEL_LEVEL, type ClientMsg, type EndReason, type SeatInfo, type ServerMsg } from './protocol';

/** 一條連線：伺服器只需要能送訊息給它 */
export interface Conn {
  send(msg: ServerMsg): void;
}

interface Seat {
  conn: Conn;
  name: string;
  /** 按下準備時送來的牌組；null 表示還沒準備 */
  deck: string[] | null;
}

interface Room {
  code: string;
  seats: [Seat | null, Seat | null];
  /** 對戰中的局面（完整資訊，只留在伺服器）；準備階段為 null */
  state: GameState | null;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAYERS: Player[] = [0, 1];

/** 玩家 p 收到的局面：看不到對手手牌與牌庫，也看不到對手的牌組名單 */
export function duelView(s: GameState, p: Player): GameState {
  const v = viewFor(s, p);
  v.decklists[other(p)] = [];
  return v;
}

/**
 * 玩家 p 收到的戰報：對手的技能說明裡提到「手牌 某武將」（王佐、陣營加成等），而那張是 p 看不到的手牌時，
 * 改成「手牌 一張牌」，避免從戰報看出對手手上有什麼。只處理對手的效果，自己的手牌照常顯示。
 */
export function duelEvents(s: GameState, events: GameEvent[], p: Player): GameEvent[] {
  const foe = other(p);
  const hidden = [...s.hands[foe], ...s.piles[foe]].filter((c) => !c.seenBy?.includes(p)).map((c) => CARD_MAP[c.defId].name);
  if (!hidden.length) return events;
  const names = [...new Set(hidden)].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // 牌名後面要接空白或句尾，避免只遮到較長牌名的一部分
  const re = new RegExp(`手牌 (${names.join('|')})(?= |$)`, 'g');
  const all = [...s.board, ...s.hands[0], ...s.hands[1], ...s.piles[0], ...s.piles[1]];
  /** 事件屬於哪一方：陣營加成等玩家效果看 player，技能看發動的那張牌 */
  const ownerOf = (e: Extract<GameEvent, { type: 'skill' }>) => e.player ?? all.find((c) => c?.uid === e.uid)?.owner;
  return events.map((e) => (e.type === 'skill' && ownerOf(e) === foe ? { ...e, text: e.text.replace(re, '手牌 一張牌') } : e));
}

/**
 * 好友對戰的房間與對局：純邏輯，不碰網路。
 * 每間房兩個座位，座位編號就是引擎裡的玩家編號；對局只在這裡計算，玩家只收到自己的視角。
 */
export class DuelRooms {
  private rooms = new Map<string, Room>();
  private where = new Map<Conn, { room: Room; seat: Player }>();

  constructor(private random: () => number = Math.random) {}

  get roomCount() {
    return this.rooms.size;
  }

  handle(conn: Conn, msg: ClientMsg) {
    const err = (message: string) => conn.send({ t: 'error', message });
    const at = this.where.get(conn);
    switch (msg?.t) {
      case 'create': {
        const name = cleanName(msg.name);
        if (!name) return err('請先輸入暱稱');
        if (at) this.leave(conn);
        const room: Room = { code: this.newCode(), seats: [{ conn, name, deck: null }, null], state: null };
        this.rooms.set(room.code, room);
        this.where.set(conn, { room, seat: 0 });
        return this.sendRoom(room);
      }
      case 'join': {
        const name = cleanName(msg.name);
        if (!name) return err('請先輸入暱稱');
        const room = this.rooms.get(String(msg.code ?? '').toUpperCase());
        if (!room) return err('找不到這個房間，可能已經關閉');
        if (at?.room === room) return this.sendRoom(room);
        const seat = room.seats.findIndex((x) => !x);
        if (seat < 0 || room.state) return err('房間已滿');
        if (at) this.leave(conn);
        room.seats[seat] = { conn, name, deck: null };
        this.where.set(conn, { room, seat: seat as Player });
        return this.sendRoom(room);
      }
      case 'ready': {
        if (!at) return err('還沒有加入房間');
        if (at.room.state) return err('對戰進行中');
        const problem = duelDeckProblem(msg.deck);
        if (problem) return err(problem);
        at.room.seats[at.seat]!.deck = [...msg.deck];
        this.sendRoom(at.room);
        if (at.room.seats.every((x) => x?.deck)) this.start(at.room);
        return;
      }
      case 'unready': {
        if (!at || at.room.state) return;
        at.room.seats[at.seat]!.deck = null;
        return this.sendRoom(at.room);
      }
      case 'move': {
        const s = at?.room.state;
        if (!at || !s || s.finished) return err('現在不在對戰中');
        if (s.turn !== at.seat) return err('還沒輪到你');
        if (!Number.isInteger(msg.handIndex) || !Number.isInteger(msg.cell)) return err('出牌格式不正確');
        let result: ReturnType<typeof applyMove>;
        try {
          result = applyMove(s, { handIndex: msg.handIndex, cell: msg.cell });
        } catch (e) {
          return err(e instanceof Error ? e.message : '不能這樣出牌');
        }
        const room = at.room;
        room.state = result.state;
        for (const p of PLAYERS) room.seats[p]!.conn.send({ t: 'update', view: duelView(result.state, p), events: duelEvents(result.state, result.events, p) });
        if (result.state.finished) {
          const [a, b] = [score(result.state, 0), score(result.state, 1)];
          this.end(room, a > b ? 0 : b > a ? 1 : null, 'score');
        }
        return;
      }
      case 'surrender': {
        if (!at?.room.state) return;
        return this.end(at.room, other(at.seat), 'surrender');
      }
      case 'leave':
        return this.leave(conn);
      default:
        return err('看不懂的訊息');
    }
  }

  /** 連線中斷：等同離開房間 */
  disconnect(conn: Conn) {
    this.leave(conn);
  }

  private leave(conn: Conn) {
    const at = this.where.get(conn);
    if (!at) return;
    const { room, seat } = at;
    this.where.delete(conn);
    room.seats[seat] = null;
    const foe = room.seats[other(seat)];
    if (room.state && foe) {
      // 對戰中離開：對方獲勝，房間關閉
      foe.conn.send({ t: 'end', winner: other(seat), reason: 'left' });
      this.where.delete(foe.conn);
      this.rooms.delete(room.code);
      return;
    }
    if (!foe) {
      this.rooms.delete(room.code);
      return;
    }
    this.sendRoom(room);
  }

  private start(room: Room) {
    const [a, b] = room.seats as [Seat, Seat];
    const first = (this.random() < 0.5 ? 0 : 1) as Player;
    const seed = Math.floor(this.random() * 2 ** 31);
    const entries = (deck: string[]) => deck.map((id) => ({ id, level: DUEL_LEVEL }));
    room.state = createGame(entries(a.deck!), entries(b.deck!), first, seed);
    for (const p of PLAYERS) {
      const notes = openingBonusNotes(room.state, (q) => (q === p ? '你' : room.seats[q]!.name));
      room.seats[p]!.conn.send({ t: 'start', seat: p, view: duelView(room.state, p), notes });
    }
    this.sendRoom(room);
  }

  /** 對局結束：通知雙方，回到準備階段（雙方都要重新準備才開下一局） */
  private end(room: Room, winner: Player | null, reason: EndReason) {
    room.state = null;
    for (const s of room.seats) {
      if (!s) continue;
      s.deck = null;
      s.conn.send({ t: 'end', winner, reason });
    }
    this.sendRoom(room);
  }

  private sendRoom(room: Room) {
    const seats = room.seats.map((s): SeatInfo | null => (s ? { name: s.name, ready: !!s.deck } : null)) as [SeatInfo | null, SeatInfo | null];
    for (const p of PLAYERS) room.seats[p]?.conn.send({ t: 'room', code: room.code, seat: p, seats, playing: !!room.state });
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(this.random() * CODE_CHARS.length)]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }
}

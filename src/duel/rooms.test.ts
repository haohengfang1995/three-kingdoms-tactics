import { describe, expect, it } from 'vitest';
import { CARDS } from '../engine/cards';
import { legalMoves } from '../engine/engine';
import type { GameState, Player } from '../engine/types';
import { duelDeckProblem, type ServerMsg } from './protocol';
import { duelEvents, DuelRooms, type Conn } from './rooms';
import { createGame } from '../engine/engine';

class FakeConn implements Conn {
  msgs: ServerMsg[] = [];
  send(msg: ServerMsg) {
    this.msgs.push(msg);
  }
  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    return [...this.msgs].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
  }
}

/** 固定順序的亂數，讓房號與先後攻可預期 */
function seq() {
  let i = 0;
  return () => ((i++ * 0.37) % 1);
}

const deckA = CARDS.slice(0, 8).map((c) => c.id);
const deckB = CARDS.slice(8, 16).map((c) => c.id);

function setup() {
  const rooms = new DuelRooms(seq());
  const a = new FakeConn();
  const b = new FakeConn();
  rooms.handle(a, { t: 'create', name: '小明' });
  const code = a.last('room')!.code;
  rooms.handle(b, { t: 'join', code, name: '阿華' });
  return { rooms, a, b, code };
}

function startGame() {
  const env = setup();
  env.rooms.handle(env.a, { t: 'ready', deck: deckA });
  env.rooms.handle(env.b, { t: 'ready', deck: deckB });
  return env;
}

describe('好友對戰牌組', () => {
  it('必須是 8 名不重複的武將', () => {
    expect(duelDeckProblem(deckA)).toBeNull();
    expect(duelDeckProblem(deckA.slice(0, 7))).not.toBeNull();
    expect(duelDeckProblem([...deckA.slice(0, 7), deckA[0]])).toBe('同一名武將只能放一張');
    expect(duelDeckProblem([...deckA.slice(0, 7), 'soldier'])).toBe('牌組裡有不能使用的卡');
    expect(duelDeckProblem([...deckA.slice(0, 7), 'tiejili'])).toBe('牌組裡有不能使用的卡');
    expect(duelDeckProblem('nope')).not.toBeNull();
  });
});

describe('好友對戰房間', () => {
  it('建立房間後朋友可以用房號加入，雙方都看得到暱稱', () => {
    const { a, b, code } = setup();
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(a.last('room')!.seats.map((s) => s?.name)).toEqual(['小明', '阿華']);
    expect(b.last('room')!.seat).toBe(1);
  });

  it('沒有暱稱不能開房；房號不存在時回報錯誤', () => {
    const rooms = new DuelRooms(seq());
    const c = new FakeConn();
    rooms.handle(c, { t: 'create', name: '  ' });
    expect(c.last('error')?.message).toBe('請先輸入暱稱');
    rooms.handle(c, { t: 'join', code: 'ZZZZZZ', name: '路人' });
    expect(c.last('error')?.message).toContain('找不到');
  });

  it('第三個人加入時房間已滿', () => {
    const { rooms, code } = setup();
    const c = new FakeConn();
    rooms.handle(c, { t: 'join', code, name: '路人' });
    expect(c.last('error')?.message).toBe('房間已滿');
  });

  it('雙方都準備後開局，各自只看到自己的手牌，也看不到對手牌組名單', () => {
    const { a, b } = startGame();
    const sa = a.last('start')!;
    const sb = b.last('start')!;
    expect(sa.seat).toBe(0);
    expect(sb.seat).toBe(1);
    expect(sa.view.hands[0].every((c) => !c.hidden)).toBe(true);
    expect(sa.view.hands[1].every((c) => c.hidden)).toBe(true);
    expect(sb.view.hands[0].every((c) => c.hidden)).toBe(true);
    expect(sa.view.decklists[1]).toEqual([]);
    expect(sa.view.rng).toBe(0);
    // 一律 Lv5
    expect(sa.view.hands[0].every((c) => c.level === 5)).toBe(true);
    expect(a.last('room')!.playing).toBe(true);
  });

  it('只有輪到的一方能出牌，出牌後雙方都收到更新', () => {
    const { rooms, a, b } = startGame();
    const turn = a.last('start')!.view.turn;
    const [mover, waiter] = turn === 0 ? [a, b] : [b, a];
    rooms.handle(waiter, { t: 'move', handIndex: 0, cell: 0 });
    expect(waiter.last('error')?.message).toBe('還沒輪到你');
    rooms.handle(mover, { t: 'move', handIndex: 0, cell: 4 });
    expect(a.last('update')!.view.board[4]).not.toBeNull();
    expect(b.last('update')!.view.board[4]).not.toBeNull();
    rooms.handle(waiter, { t: 'move', handIndex: 0, cell: 4 });
    expect(waiter.last('error')?.message).toBe('這格已經有卡');
  });

  it('打到底時依分數判定，雙方回到準備階段', () => {
    const { rooms, a, b } = startGame();
    const conns: Record<Player, FakeConn> = { 0: a, 1: b };
    let view: GameState = a.last('start')!.view;
    for (let i = 0; i < 20 && !a.last('end'); i++) {
      const mover = conns[view.turn];
      const own = (mover.last('update') ?? mover.last('start')!).view;
      const move = legalMoves(own)[0];
      rooms.handle(mover, { t: 'move', ...move });
      view = a.last('update')!.view;
    }
    const end = a.last('end')!;
    expect(end.reason).toBe('score');
    expect(b.last('end')).toEqual(end);
    const room = a.last('room')!;
    expect(room.playing).toBe(false);
    expect(room.seats.every((s) => s && !s.ready)).toBe(true);
  });

  it('投降時對方獲勝，可以再準備開下一局', () => {
    const { rooms, a, b } = startGame();
    rooms.handle(a, { t: 'surrender' });
    expect(b.last('end')).toEqual({ t: 'end', winner: 1, reason: 'surrender' });
    rooms.handle(a, { t: 'ready', deck: deckA });
    rooms.handle(b, { t: 'ready', deck: deckB });
    expect(a.msgs.filter((m) => m.t === 'start')).toHaveLength(2);
  });

  it('對戰中斷線時對方獲勝，房間關閉', () => {
    const { rooms, a, b, code } = startGame();
    rooms.disconnect(a);
    expect(b.last('end')).toEqual({ t: 'end', winner: 1, reason: 'left' });
    expect(rooms.roomCount).toBe(0);
    const c = new FakeConn();
    rooms.handle(c, { t: 'join', code, name: '路人' });
    expect(c.last('error')?.message).toContain('找不到');
  });

  it('準備階段有人離開只空出座位，其他人可以補進來；沒人時房間關閉', () => {
    const { rooms, a, b, code } = setup();
    rooms.handle(b, { t: 'leave' });
    expect(a.last('room')!.seats[1]).toBeNull();
    const c = new FakeConn();
    rooms.handle(c, { t: 'join', code, name: '路人' });
    expect(a.last('room')!.seats[1]?.name).toBe('路人');
    rooms.disconnect(a);
    rooms.disconnect(c);
    expect(rooms.roomCount).toBe(0);
  });

  it('取消準備後不會開局', () => {
    const { rooms, a, b } = setup();
    rooms.handle(a, { t: 'ready', deck: deckA });
    rooms.handle(a, { t: 'unready' });
    rooms.handle(b, { t: 'ready', deck: deckB });
    expect(a.last('start')).toBeUndefined();
    expect(a.last('room')!.seats.map((s) => s?.ready)).toEqual([false, true]);
  });
});

describe('好友對戰的陣營加成', () => {
  it('雙方的陣營加成都會發動：隱藏對手牌組名單不能改到伺服器的對局資料', () => {
    // 5 名魏將：開局時隨機一張手牌四邊 +1，雙方都要收到自己的提示
    const wei = ['caocao', 'jiaxu', 'caoren', 'yujin', 'pangde'];
    const deck0 = [...wei, ...CARDS.filter((c) => c.faction === 'shu').slice(0, 3).map((c) => c.id)];
    const deck1 = [...wei, ...CARDS.filter((c) => c.faction === 'wu').slice(0, 3).map((c) => c.id)];
    const rooms = new DuelRooms(seq());
    const a = new FakeConn();
    const b = new FakeConn();
    rooms.handle(a, { t: 'create', name: '甲' });
    rooms.handle(b, { t: 'join', code: a.last('room')!.code, name: '乙' });
    rooms.handle(a, { t: 'ready', deck: deck0 });
    rooms.handle(b, { t: 'ready', deck: deck1 });
    expect(a.last('start')!.notes.join()).toContain('你的魏陣營加成');
    expect(b.last('start')!.notes.join()).toContain('你的魏陣營加成');
    // 各自看不到對手名單，但自己的名單還在
    expect(a.last('start')!.view.decklists).toEqual([deck0, []]);
    expect(b.last('start')!.view.decklists).toEqual([[], deck1]);
  });
});

describe('好友對戰戰報', () => {
  it('對手效果提到看不到的手牌時遮掉牌名；自己的效果照常顯示，即使對手也有同名武將', () => {
    const s = createGame(deckA, deckB, 0, 1);
    const foeCard = s.hands[1][0];
    const name = (c: typeof foeCard) => CARDS.find((d) => d.id === c.defId)!.name;
    const text = `手牌 ${name(foeCard)} 四邊各 +1`;
    const events = [
      { type: 'skill' as const, uid: 0, owner: 1 as const, player: 1 as const, text },
      { type: 'skill' as const, uid: 0, owner: 0 as const, player: 0 as const, text },
    ];
    const seen = duelEvents(s, events, 0);
    expect(seen[0]).toMatchObject({ text: '手牌 一張牌 四邊各 +1' });
    expect(seen[1]).toMatchObject({ text });
    // 被占星看見的牌不遮
    foeCard.seenBy = [0];
    expect(duelEvents(s, events, 0)[0]).toMatchObject({ text });
  });

  it('只遮完整的牌名，不會遮到較長牌名的一部分', () => {
    const s = createGame(deckA, deckB, 0, 1);
    const n = CARDS.find((d) => d.id === s.hands[1][0].defId)!.name;
    const events = [{ type: 'skill' as const, uid: 0, owner: 1 as const, player: 1 as const, text: `手牌 ${n}之子 四邊各 +1` }];
    expect(duelEvents(s, events, 0)[0]).toMatchObject({ text: `手牌 ${n}之子 四邊各 +1` });
  });
});

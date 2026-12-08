import { CARDS } from '../engine/cards';
import { DECK_SIZE } from '../engine/engine';
import type { GameEvent, GameState, Player } from '../engine/types';

/** 好友對戰的固定等級（自選等級之後再開放） */
export const DUEL_LEVEL = 5;
/** 瀏覽器連到伺服器的路徑 */
export const DUEL_PATH = '/duel-ws';
export const NAME_MAX = 12;

export type ClientMsg =
  | { t: 'create'; name: string }
  | { t: 'join'; code: string; name: string }
  | { t: 'ready'; deck: string[] }
  | { t: 'unready' }
  | { t: 'move'; handIndex: number; cell: number }
  | { t: 'surrender' }
  | { t: 'leave' };

export interface SeatInfo {
  name: string;
  ready: boolean;
}

/** 對局結束的原因：score 依分數、surrender 有人投降、left 有人離開 */
export type EndReason = 'score' | 'surrender' | 'left';

export type ServerMsg =
  /** 連線後伺服器先告訴瀏覽器可用的區網位址（host:port），用來產生給朋友的連結 */
  | { t: 'hello'; hosts: string[] }
  | { t: 'room'; code: string; seat: Player; seats: [SeatInfo | null, SeatInfo | null]; playing: boolean }
  | { t: 'start'; seat: Player; view: GameState; notes: string[] }
  | { t: 'update'; view: GameState; events: GameEvent[] }
  /** winner 為 null 表示平手 */
  | { t: 'end'; winner: Player | null; reason: EndReason }
  | { t: 'closed'; reason: string }
  | { t: 'error'; message: string };

const GENERALS = new Set<unknown>(CARDS.map((c) => c.id));

/** 好友對戰牌組的問題；沒問題時回傳 null */
export function duelDeckProblem(deck: unknown): string | null {
  if (!Array.isArray(deck) || deck.length !== DECK_SIZE) return `牌組必須是 ${DECK_SIZE} 名武將`;
  if (deck.some((id) => !GENERALS.has(id))) return '牌組裡有不能使用的卡';
  if (new Set(deck).size !== deck.length) return '同一名武將只能放一張';
  return null;
}

export const cleanName = (name: unknown) => (typeof name === 'string' ? name.trim().slice(0, NAME_MAX) : '');

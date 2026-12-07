import { CARD_MAP, SOLDIER } from '../engine/cards';
import { DECK_SIZE } from '../engine/engine';
import type { DeckEntry, Stats } from '../engine/types';

/*
 * 玩家個人檔案：收藏（擁有的武將、等級、突破調整）、牌組、金幣與進度。
 * 設計見 docs/progression-design.md。
 *
 * 存取一律透過 ProfileStore。現在是瀏覽器本機版（LocalProfileStore）；
 * 做玩家對戰時換成伺服器版，屆時金幣、等級與突破都以伺服器為準。
 */

export const PROFILE_VERSION = 1;

/** 起始武將：四陣營各一名白板武將 */
export const STARTER_CARDS = ['xiahoudun', 'zhaoyun', 'ganning', 'gaoshun'];

export type Level = 1 | 2 | 3 | 4 | 5;

export interface OwnedCard {
  level: Level;
  /** 突破的四邊調整量（上、右、下、左），只有 Lv5 才會不為 0 */
  tune: Stats;
  obtainedAt: string;
}

export interface Deck {
  id: string;
  name: string;
  /** 8 張；士兵（'soldier'）可重複 */
  cards: string[];
}

export interface PlayerProfile {
  version: typeof PROFILE_VERSION;
  id: string;
  name: string;
  gold: number;
  collection: Record<string, OwnedCard>;
  decks: Deck[];
  activeDeck: string;
  inventory: { breakthrough: number };
  cleared: string[];
  unlocks: { allCards: boolean; pvp: boolean };
  /** 最後一次領取每日登入獎勵的日期（YYYY-MM-DD）；空字串表示還沒領過 */
  lastDaily: string;
  record: { wins: number; losses: number; draws: number };
}

const randomId = () => Math.random().toString(36).slice(2, 10);

/** 新玩家：起始武將 Lv1，預設牌組為起始武將加上士兵補滿 8 張 */
export function newProfile(now = new Date()): PlayerProfile {
  const at = now.toISOString();
  const collection: Record<string, OwnedCard> = {};
  for (const id of STARTER_CARDS) collection[id] = { level: 1, tune: [0, 0, 0, 0], obtainedAt: at };
  const deck: Deck = { id: 'main', name: '主力', cards: fillWithSoldiers(STARTER_CARDS) };
  return {
    version: PROFILE_VERSION,
    id: randomId(),
    name: '主公',
    gold: 0,
    collection,
    decks: [deck],
    activeDeck: deck.id,
    inventory: { breakthrough: 0 },
    cleared: [],
    unlocks: { allCards: false, pvp: false },
    lastDaily: '',
    record: { wins: 0, losses: 0, draws: 0 },
  };
}

/** 不足 8 張時用士兵補滿 */
export function fillWithSoldiers(cards: string[]): string[] {
  return [...cards, ...Array(Math.max(0, DECK_SIZE - cards.length)).fill(SOLDIER)].slice(0, DECK_SIZE);
}

/**
 * 讀進來的資料轉成目前版本。格式不認得就回傳 null（由呼叫端建立新檔案）。
 * 之後改版時，在這裡把舊版本逐步升級。
 */
export function migrate(raw: unknown): PlayerProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<PlayerProfile>;
  if (p.version !== PROFILE_VERSION || !p.collection || !Array.isArray(p.decks)) return null;
  // 舊名「家奴」（jianu）改為士兵
  for (const d of p.decks) d.cards = d.cards.map((id) => (id === 'jianu' ? SOLDIER : id));
  // 移除已不存在的武將，避免資料改版後出錯
  for (const id of Object.keys(p.collection)) if (!CARD_MAP[id] || CARD_MAP[id].npc || CARD_MAP[id].structure) delete p.collection[id];
  return { ...newProfile(), ...p } as PlayerProfile;
}

/** 擁有這名武將（士兵不算收藏，但任何人都能使用） */
export const owns = (p: PlayerProfile, id: string) => !!p.collection[id];

/** 檢查牌組；合法回傳 null，否則回傳原因 */
export function deckProblem(p: PlayerProfile, cards: string[]): string | null {
  if (cards.length !== DECK_SIZE) return `牌組需要 ${DECK_SIZE} 張`;
  const seen = new Set<string>();
  for (const id of cards) {
    if (id === SOLDIER) continue;
    if (CARD_MAP[id]?.npc) return `${CARD_MAP[id].name} 只會出現在關卡`;
    if (!owns(p, id)) return `尚未擁有 ${CARD_MAP[id]?.name ?? id}`;
    if (seen.has(id)) return `${CARD_MAP[id].name} 重複了`;
    seen.add(id);
  }
  return null;
}

/** 牌組轉成對戰用的資料：帶上每張武將目前的等級與突破調整 */
export function deckEntries(p: PlayerProfile, cards: string[]): DeckEntry[] {
  return cards.map((id) => {
    const owned = p.collection[id];
    return owned ? { id, level: owned.level, tune: owned.tune } : id;
  });
}

export const activeDeck = (p: PlayerProfile) => p.decks.find((d) => d.id === p.activeDeck) ?? p.decks[0];

/** 存取個人檔案；本機版與伺服器版都實作這個介面 */
export interface ProfileStore {
  load(): PlayerProfile;
  save(profile: PlayerProfile): void;
}

/** 瀏覽器本機存檔。localStorage 不能用時（私密瀏覽等）退回只存在記憶體 */
export class LocalProfileStore implements ProfileStore {
  private memory: PlayerProfile | null = null;
  constructor(private readonly key = 'tkt.profile') {}

  load(): PlayerProfile {
    if (this.memory) return this.memory;
    let profile: PlayerProfile | null = null;
    try {
      profile = migrate(JSON.parse(localStorage.getItem(this.key) ?? 'null'));
    } catch { /* 讀不到或格式錯誤就建立新檔案 */ }
    this.memory = profile ?? newProfile();
    if (!profile) this.save(this.memory);
    return this.memory;
  }

  save(profile: PlayerProfile) {
    this.memory = profile;
    try {
      localStorage.setItem(this.key, JSON.stringify(profile));
    } catch { /* 只存在記憶體 */ }
  }
}

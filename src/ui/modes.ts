import type { Difficulty } from '../engine/ai';
import { CARD_MAP, CARDS, SOLDIER } from '../engine/cards';
import { DECK_SIZE } from '../engine/engine';
import type { CardInstance, DeckEntry, Stats } from '../engine/types';
import { duelDeckProblem, DUEL_LEVEL } from '../duel/protocol';
import { activeDeck, deckEntries, deckProblem, LocalProfileStore } from '../profile/profile';
import { nextStage, STAGES } from '../profile/stages';
import { view } from './app';
import { loadJson, localGet, localSet } from './html';

/**
 * 選將畫面的模式與玩家的牌組狀態。
 *
 * stage：關卡模式，依序挑戰 1-1～6-9，首次破關有獎勵。
 * practice：練習模式，只能用自己擁有的武將與士兵，沒有獎勵。
 * dev：開發者模式（只在 npm run dev 時出現），可用全部武將並自由設定等級，方便測試高等級技能。
 * duel：好友對戰（見 docs/friend-duel.md），全部武將一律 Lv5，與個人檔案隔離，對手是同一個 Wi-Fi 下的真人。
 */
export type Mode = 'stage' | 'practice' | 'dev' | 'duel';

interface ModeRules {
  label: string;
  /** 可選全部武將（否則只有收藏中的） */
  allCards: boolean;
  /** 可以放士兵補位 */
  soldiers: boolean;
  /** 固定的對戰等級（好友對戰） */
  fixedLevel?: number;
  /** 牌組另外存在這個 localStorage 鍵；沒有時存在個人檔案 */
  deckKey?: string;
}

export const MODES: Record<Mode, ModeRules> = {
  stage: { label: '關卡', allCards: false, soldiers: true },
  practice: { label: '練習', allCards: false, soldiers: true },
  dev: { label: '開發者', allCards: true, soldiers: true, deckKey: 'devDeck' },
  duel: { label: '好友對戰', allCards: true, soldiers: false, fixedLevel: DUEL_LEVEL, deckKey: 'duelDeck' },
};

export const DEV = import.meta.env.DEV;
/** 模式分頁的順序；開發者模式只在 npm run dev 時出現 */
export const MODE_TABS: Mode[] = DEV ? ['stage', 'practice', 'dev', 'duel'] : ['stage', 'practice', 'duel'];

export const store = new LocalProfileStore();

/** 網址帶著好友對戰房號（#/duel/房號）時，直接切到好友對戰並準備加入 */
const joinCode = location.hash.match(/^#\/duel\/([A-Za-z0-9]{6})$/)?.[1]?.toUpperCase() ?? null;
const savedMode = localGet('mode');

export const deck = {
  profile: store.load(),
  mode: (joinCode ? 'duel' : savedMode === 'practice' || savedMode === 'duel' || (DEV && savedMode === 'dev') ? savedMode : 'stage') as Mode,
  /** 網址帶來、還沒加入的好友對戰房號 */
  joinCode,
  /** 目前的牌組（武將 id） */
  chosen: [] as string[],
  /** 關卡模式選中的關卡 */
  stageId: '',
  /** 開發者模式的全體等級；個別武將可在詳情中另外指定（devLevels） */
  devLevel: Math.min(5, Math.max(1, Number(localGet('devLevel')) || 1)),
  devLevels: loadJson<Record<string, number>>('devLevels', {}),
  difficulty: ((d) => (d === 'easy' || d === 'hard' ? d : 'normal'))(localGet('difficulty')) as Difficulty,
};

/** 牌組或模式改變時的通知：好友對戰用來取消準備、離開房間 */
export const deckHooks = {
  changed: () => {},
  leavingMode: (_from: Mode) => {},
};

export function rules(): ModeRules {
  return MODES[deck.mode];
}

/** 這名武將在目前模式下的等級 */
export function levelFor(id: string): number {
  if (CARD_MAP[id]?.npc) return 1;
  const r = rules();
  if (r.fixedLevel) return r.fixedLevel;
  if (deck.mode === 'dev') return deck.devLevels[id] ?? deck.devLevel;
  return deck.profile.collection[id]?.level ?? 1;
}
/** 突破調整：只有用個人檔案的模式才有 */
export const tuneFor = (id: string): Stats | undefined => (rules().allCards ? undefined : deck.profile.collection[id]?.tune);

/** 列表中可選的武將：關卡與練習模式只有擁有的 */
export const rosterCards = () => (rules().allCards ? CARDS : CARDS.filter((c) => deck.profile.collection[c.id]));

/** 畫面用的假卡：帶上目前模式下的等級與突破調整 */
export function fakeCard(id: string, level = levelFor(id)): CardInstance {
  const card: CardInstance = { uid: 0, defId: id, level, owner: view.me, origin: view.me, mods: [0, 0, 0, 0], placedAt: -1, flipped: 0, marks: {}, statuses: [] };
  const tune = tuneFor(id);
  if (tune?.some((v) => v)) card.tune = tune;
  return card;
}

export function loadDeck(): string[] {
  const key = rules().deckKey;
  if (!key) return [...activeDeck(deck.profile).cards];
  const raw = loadJson<unknown>(key, []);
  if (!Array.isArray(raw)) return [];
  // 舊存檔的士兵 id 是 'jianu'
  const ids = raw.map((id) => (id === 'jianu' ? SOLDIER : id));
  const ok = (id: unknown) => CARDS.some((c) => c.id === id) || (rules().soldiers && id === SOLDIER);
  if (!rules().soldiers) return [...new Set(ids.filter(ok))].slice(0, DECK_SIZE) as string[];
  return ids.every(ok) ? (ids.slice(0, DECK_SIZE) as string[]) : [];
}

export function saveDeck() {
  const key = rules().deckKey;
  if (key) localSet(key, JSON.stringify(deck.chosen));
  else {
    activeDeck(deck.profile).cards = [...deck.chosen];
    store.save(deck.profile);
  }
  deckHooks.changed();
}

export function switchMode(m: Mode) {
  if (m !== deck.mode) deckHooks.leavingMode(deck.mode);
  deck.mode = m;
  localSet('mode', m);
  deck.chosen = loadDeck();
}

/** 加入或移出一名武將；士兵每按一次就多放一張 */
export function toggleChosen(id: string) {
  if (id !== SOLDIER && deck.chosen.includes(id)) deck.chosen = deck.chosen.filter((x) => x !== id);
  else if (deck.chosen.length < DECK_SIZE) deck.chosen = [...deck.chosen, id];
  else return;
  saveDeck();
}

/** 牌組不能出戰的原因；可以出戰時為 null */
export function deckIssue(): string | null {
  if (deck.chosen.length < DECK_SIZE) return `還差 ${DECK_SIZE - deck.chosen.length} 名`;
  if (deck.mode === 'duel') return duelDeckProblem(deck.chosen);
  if (deck.mode === 'dev') return null;
  return deckProblem(deck.profile, deck.chosen);
}

/** 出戰用的牌組：等級依模式決定 */
export function battleDeck(): DeckEntry[] {
  if (!rules().allCards) return deckEntries(deck.profile, deck.chosen);
  return deck.chosen.map((id) => (id === SOLDIER ? id : { id, level: levelFor(id) }));
}

/** 電腦的陣容隨機抽 8 名，不重複；開發者模式下用全體等級 */
export const randomDeck = (): DeckEntry[] =>
  [...CARDS].sort(() => Math.random() - 0.5).slice(0, DECK_SIZE).map((c) => (deck.mode === 'dev' ? { id: c.id, level: deck.devLevel } : c.id));

// 初始值要用到上面的函式，放在最後
deck.stageId = nextStage(deck.profile)?.id ?? STAGES[STAGES.length - 1].id;
deck.chosen = loadDeck();

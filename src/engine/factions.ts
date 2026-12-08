import { CARD_MAP, FACTION_NAME } from './cards';
import type { Faction } from './types';

/*
 * 陣營加成（設計見 docs/game-design.md 的「陣營加成」）。
 * 依牌組決定：8 張牌組中有 5～7 名同陣營武將發動「開局」效果，8 名全同陣營改發動「終盤」效果，兩者不疊加。
 * 士兵等 NPC 不算陣營。每名玩家每局只會發動一次。效果的結算寫在 engine.ts。
 */

export type BonusTier = 'opening' | 'full';

export interface FactionBonus {
  faction: Exclude<Faction, 'none'>;
  tier: BonusTier;
  /** 同陣營武將張數 */
  count: number;
}

/** 觸發陣營加成需要的張數 */
export const BONUS_MIN = 5;
/** 終盤：棋盤空格剩這麼多以下 */
export const ENDGAME_EMPTY = 3;
const DECK = 8;

/** 牌組的陣營加成；牌組不是 8 張或沒有 5 名以上同陣營武將時為 null */
export function factionBonus(decklist: readonly string[]): FactionBonus | null {
  if (decklist.length !== DECK) return null;
  const counts = new Map<Faction, number>();
  for (const id of decklist) {
    const def = CARD_MAP[id];
    if (!def || def.npc || def.structure || def.faction === 'none') continue;
    counts.set(def.faction, (counts.get(def.faction) ?? 0) + 1);
  }
  for (const [faction, count] of counts) {
    if (count >= BONUS_MIN && faction !== 'none') return { faction, tier: count === DECK ? 'full' : 'opening', count };
  }
  return null;
}

/** 效果說明，畫面與對戰紀錄共用 */
export const BONUS_TEXT: Record<FactionBonus['faction'], Record<BonusTier, string>> = {
  wei: {
    opening: '開局時，隨機一張手牌四邊各 +1',
    full: '終盤（棋盤剩 3 格以下）己方回合開始時，四邊總和最低的一張手牌四邊各 +1',
  },
  shu: {
    opening: '第一次有己方武將被翻面時，從牌庫抽 1 張',
    full: '終盤（棋盤剩 3 格以下）己方回合開始時，若己方場上的牌比對手少，從牌庫抽 1 張',
  },
  wu: {
    opening: '第一張登場的吳將四邊各 +1',
    full: '己方打出最後一張手牌時，那張牌四邊各 +1',
  },
  qun: {
    opening: '第一次被進攻的群雄，這次防守的邊 +1',
    full: '終盤（棋盤剩 3 格以下）己方回合開始時，場上四邊總和最低的群雄四邊各 +1',
  },
};

/** 抽牌落空時的保底說明（蜀） */
export const DRAW_FALLBACK_TEXT = '牌庫空了或手牌已滿時，改為隨機一張手牌四邊各 +1；手上也沒牌時，改為己方場上隨機一張牌最弱的一邊 +1';

export const bonusTitle = (b: FactionBonus) => `${FACTION_NAME[b.faction]}・${b.tier === 'opening' ? '開局' : '終盤'}`;

import type { SkillHandler } from './skill-kit';
import { SKILLS } from './skills';

/**
 * 技能分類：依技能在引擎中「什麼時候發動」自動判斷，不手寫標籤，
 * 所以分類永遠和實際結算一致。一個技能可能屬於多類（例如登場＋戰後）。
 * 分類看的是發動時機，不是效果：例如據守是登場時取得抵抗翻面的狀態，歸在「登場」。
 */
export type SkillCategory =
  | '登場' | '進攻' | '戰後' | '防守' | '被翻面' | '回合開始' | '回合結束'
  | '他牌登場' | '他牌被翻面' | '離場' | '移動' | '抽牌' | '常駐';

export interface CategoryInfo {
  name: SkillCategory;
  /** 什麼時候發動 */
  desc: string;
  /** 對應的引擎時機（SkillHandler 的欄位） */
  hooks: (keyof SkillHandler)[];
}

/** 分類與顯示順序 */
export const SKILL_CATEGORIES: CategoryInfo[] = [
  { name: '登場', desc: '自己放上棋盤時發動。', hooks: ['onEnter'] },
  { name: '進攻', desc: '自己比點時，改變比較的方式、點數或進攻範圍。', hooks: ['modifyAttack', 'reach', 'lowerWins', 'skilllessFall', 'pickOne', 'removeAttacked'] },
  { name: '戰後', desc: '自己比點結束後，依翻面的結果發動。', hooks: ['afterAttack'] },
  { name: '防守', desc: '自己被進攻、快被翻面，或技能被封鎖時發動。', hooks: ['modifyDefense', 'beforeFlipped', 'interceptAttack', 'losesTo', 'alwaysFlipped', 'removeInsteadOfFlip', 'onAttacked', 'onSilenced', 'onHeir'] },
  { name: '被翻面', desc: '自己被翻面之後發動。', hooks: ['onFlipped'] },
  { name: '回合開始', desc: '己方或對手的回合開始時發動。', hooks: ['onTurnStart', 'onOpponentTurnStart'] },
  { name: '回合結束', desc: '己方或對手的回合結束時發動，也包含對局結束時。', hooks: ['onTurnEnd', 'onOpponentTurnEnd', 'onGameEnd'] },
  { name: '他牌登場', desc: '其他牌放上棋盤時發動。', hooks: ['onOtherEnter', 'onNonHandEnter'] },
  { name: '他牌被翻面', desc: '隊友或其他牌被翻面時發動。', hooks: ['onAllyFlipped', 'onAnyFlipped', 'onAllyFlips', 'onFriendlyFlips'] },
  { name: '離場', desc: '有牌離開棋盤時發動。', hooks: ['onAnyLeave'] },
  { name: '移動', desc: '有牌在棋盤上移動時發動。', hooks: ['onMoved', 'onUnitMoved'] },
  { name: '抽牌', desc: '有人從牌庫抽牌時發動。', hooks: ['onCardsDrawn'] },
  { name: '常駐', desc: '只要在場上就一直有效，例如光環加點、禁止抽牌、擋下狀態。', hooks: ['blocksStatus', 'blocksDraw', 'adjustAura', 'blocksMove'] },
];

/** 這個技能 ID 屬於哪些分類；未實作的技能回傳空陣列 */
export function skillCategories(id: string | undefined): SkillCategory[] {
  const h = id ? SKILLS[id] : undefined;
  if (!h) return [];
  return SKILL_CATEGORIES.filter((c) => c.hooks.some((k) => h[k] !== undefined)).map((c) => c.name);
}

export interface SkillEntry {
  id: string;
  name: string;
  desc: string;
  categories: SkillCategory[];
  /** 擁有這個技能的武將與等級，例如「曹操 Lv1～5」 */
  owners: string[];
}

/** 等級清單寫成區間：[1,2,3,5] → 「Lv1～3、Lv5」 */
export function levelRange(levels: number[]): string {
  const parts: string[] = [];
  const sorted = [...new Set(levels)].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? `Lv${sorted[i]}` : `Lv${sorted[i]}～${sorted[j]}`);
    i = j;
  }
  return parts.join('、');
}

/**
 * 全部武將 Lv1～Lv5 用到的技能，同一個 ID、名稱與說明合併成一筆，附上擁有者。
 * 給遊戲說明的技能清單用；沒有分類的技能（沒有效果或未實作）不列入。
 */
export function skillEntries(cards: readonly { id: string; name: string }[], levelSkills: (id: string, level: number) => readonly { id?: string; name: string; desc: string }[]): SkillEntry[] {
  const map = new Map<string, { entry: SkillEntry; levels: Map<string, number[]> }>();
  for (const card of cards) {
    for (let lv = 1; lv <= 5; lv++) {
      for (const k of levelSkills(card.id, lv)) {
        const categories = skillCategories(k.id);
        if (!k.id || !categories.length) continue;
        const key = `${k.id}|${k.name}|${k.desc}`;
        let item = map.get(key);
        if (!item) {
          item = { entry: { id: k.id, name: k.name, desc: k.desc, categories, owners: [] }, levels: new Map() };
          map.set(key, item);
        }
        const lvls = item.levels.get(card.name) ?? [];
        lvls.push(lv);
        item.levels.set(card.name, lvls);
      }
    }
  }
  return [...map.values()].map(({ entry, levels }) => ({ ...entry, owners: [...levels].map(([name, l]) => `${name} ${levelRange(l)}`) }));
}

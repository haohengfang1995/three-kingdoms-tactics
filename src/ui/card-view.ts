import { CARD_MAP, FACTION_NAME } from '../engine/cards';
import { baseStats, SIDES } from '../engine/engine';
import { levelArtOf, levelOf, type LevelSkill } from '../engine/levels';
import { skillCategories, type SkillCategory } from '../engine/skill-categories';
import { isImplemented } from '../engine/skills';
import type { CardInstance, Status } from '../engine/types';
import { view } from './app';
import { esc } from './html';
import { CARD_ART, PORTRAITS } from './portraits';

/** 卡片、技能、狀態的共用 HTML：選將、詳情、對戰畫面都用這裡的元件 */

/** 這張牌的全身卡圖：高等級有專屬卡圖時用高等級的 */
export const artOf = (card: CardInstance) => (card.level > 1 ? levelArtOf(card.defId, card.level)?.cardArt : undefined) ?? CARD_ART[card.defId];

/**
 * 手牌、牌組、列表用的小圖：依序找高等級頭像、基本頭像；都沒有時從卡圖裁出頭部（crop）。
 * NPC 與工事沒有頭像，直接縮小顯示整張卡圖（full-body）。
 */
function headOf(card: CardInstance): { src?: string; cls: string } {
  const def = CARD_MAP[card.defId];
  if (def.npc || def.structure) return { src: CARD_ART[def.id], cls: ' full-body' };
  const lv = card.level > 1 ? levelArtOf(def.id, card.level) : null;
  if (lv?.portrait) return { src: lv.portrait, cls: '' };
  if (lv?.cardArt) return { src: lv.cardArt, cls: ' crop' };
  if (PORTRAITS[def.id]) return { src: PORTRAITS[def.id], cls: '' };
  return { src: CARD_ART[def.id], cls: ' crop' };
}

/** 狀態的縮寫與說明（卡片右上角的小字、遊戲說明的狀態圖示） */
export const STATUS_LABEL: Record<Status['kind'], [string, string]> = {
  muliao: ['僚', '幕僚：有相鄰友軍時，擋下一次進攻造成的翻面，擋完就消失'],
  mulian: ['簾', '幕簾：有相鄰友軍時，擋下進攻造成的翻面，次數不限'],
  jushou: ['守', '據守：到期前不會被進攻翻面'],
  hongyan: ['紅', '紅顏：擋下進攻造成的翻面，次數用完就消失'],
  jinshui: ['水', '浸水：技能失效，身上的幕僚、幕簾、據守、紅顏也擋不住翻面'],
  yeyan: ['炎', '業炎：四邊各扣點，持有者每個回合開始時回復 1 點'],
  chain: ['鎖', '連鎖：被翻面後，替新的持有者進攻一次，然後消失'],
  silence: ['封', '技能失效（鎖定技仍有效），被翻面也不會解除'],
  noattack: ['止', '本回合不能進攻'],
  fangshu: ['術', '方術：抵消接下來的扣點'],
  buff: ['增', '暫時加點：四邊各加點，到期移除'],
  huwei: ['衛', '護衛：相鄰友軍被翻面時，進攻那張牌一次嘗試翻回來，用一次就消失'],
  hujia: ['駕', '護駕：相鄰友軍被翻面時，進攻那張牌一次嘗試翻回來，每回合一次'],
};
/** 業炎、紅顏、方術、暫時加點附上目前的數值 */
const STATUS_AMOUNT: Partial<Record<Status['kind'], string>> = { yeyan: '四邊各 −', hongyan: '剩 ', fangshu: '剩 ', buff: '四邊各 +' };
const STATUS_UNIT: Partial<Record<Status['kind'], string>> = { hongyan: ' 次', fangshu: ' 次' };
export const statusText = (st: Status) =>
  `${STATUS_LABEL[st.kind][1]}${STATUS_AMOUNT[st.kind] ? `（${STATUS_AMOUNT[st.kind]}${st.n}${STATUS_UNIT[st.kind] ?? ''}）` : ''}`;

export const categoryTags = (cats: readonly SkillCategory[]) => cats.map((c) => `<span class="stype">${c}</span>`).join('');

/**
 * 一張卡片。values 是四邊要顯示的點數；和 compareTo（預設為基本點數）相比較高或較低時上色。
 * 顏色依視角決定：自己的牌一律藍色、對手的牌紅色。
 */
export function cardHtml(card: CardInstance, values: number[], extraClass = '', cardArt?: string, compareTo?: readonly number[], portraitOverride?: string): string {
  const def = CARD_MAP[card.defId];
  const base = compareTo ?? baseStats(card);
  const v = SIDES.map((sd) => {
    const d = values[sd] - base[sd];
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
    return `<span class="v v${sd} ${cls}">${values[sd] === 10 ? 'A' : values[sd]}</span>`;
  }).join('');
  return `<div class="card owner-${card.owner === view.me ? 0 : 1} ${def.structure ? 'structure' : `fac-${def.faction}`} ${extraClass}" data-uid="${card.uid}">
    ${v}
    ${portraitHtml(card, def.name, cardArt, portraitOverride)}
    <div class="name">${def.name}${card.token ? '（分身）' : ''}</div>
    <div class="seal">${def.structure ? '械' : FACTION_NAME[def.faction]}</div>
    ${card.level > 1 ? `<div class="lv-badge">Lv${card.level}</div>` : ''}
    ${card.statuses.length ? `<div class="statuses">${card.statuses.map((st) => `<span title="${esc(statusText(st))}">${STATUS_LABEL[st.kind][0]}</span>`).join('')}</div>` : ''}
  </div>`;
}

function portraitHtml(card: CardInstance, name: string, cardArt?: string, portraitOverride?: string): string {
  const { src, cls } = cardArt ? { src: cardArt, cls: ' full-body' } : portraitOverride ? { src: portraitOverride, cls: '' } : headOf(card);
  return `<div class="portrait${cls}">${src ? `<img src="${src}" alt="" loading="lazy" onerror="this.remove()" />` : ''}<span>${name[0]}</span></div>`;
}

/** 技能的一行說明：分類、名稱、未實作標示與效果 */
export function skillLine(k: LevelSkill): string {
  const todo = isImplemented(k.id) ? '' : '<span class="tag todo">未實作</span>';
  return `${categoryTags(skillCategories(k.id))}<b>【${esc(k.name)}】</b>${todo}${esc(k.desc)}`;
}

export function skillsSummary(id: string, level = 1): string {
  const skills = levelOf(id, level)?.skills ?? [];
  return skills.length ? skills.map((k) => `<div>${skillLine(k)}</div>`).join('') : '<div class="muted">無技能（白板）</div>';
}

import { CARDS, CARD_MAP, SOLDIER } from '../engine/cards';
import type { Difficulty } from '../engine/ai';
import type { DeckEntry } from '../engine/types';
import type { PlayerProfile } from './profile';

/*
 * 關卡 1-1～6-9（共 54 關）。設計見 docs/progression-design.md。
 * 對手牌組、金幣與提示都是草案，維護者可直接改這個檔案調整。
 */

export interface Chapter {
  no: number;
  title: string;
  /** 章節說明：這一章要學的機制 */
  intro: string;
  difficulty: Difficulty;
  /** 這一章每關的首次破關金幣（草案） */
  gold: number;
}

export interface Stage {
  /** 例如 '1-3' */
  id: string;
  chapter: number;
  /** 1～9 */
  no: number;
  difficulty: Difficulty;
  /** 電腦的牌組，8 張；可指定等級 */
  deck: DeckEntry[];
  /** 首次破關金幣 */
  gold: number;
  /** 首次破關送的武將 */
  card?: string;
  /** 這一關的提示（沒有時顯示章節說明） */
  tip?: string;
}

/** 送的武將已擁有時，改送這麼多金幣（草案） */
export const DUPLICATE_CARD_GOLD = 300;

export const CHAPTERS: Chapter[] = [
  { no: 1, title: '比點與翻牌', intro: '雙方都是沒有技能的武將，只靠比點：放下的卡和相鄰敵卡比較相對的邊，點數大就翻過來。', difficulty: 'easy', gold: 50 },
  { no: 2, title: '登場加減點', intro: '這一章的武將登場時會替自己、友軍或手牌加減點。留意出牌順序與時機。', difficulty: 'easy', gold: 80 },
  { no: 3, title: '特殊比點', intro: '謙遜、點破、箭矢、抖M、伏擊等技能改變了比點的方式，不再只是大的贏。', difficulty: 'normal', gold: 110 },
  { no: 4, title: '狀態與技能失效', intro: '幕僚、據守能擋翻面，業炎讓敵人扣點，禁聲、定數讓技能失效。先拆掉對手的防護再進攻。', difficulty: 'normal', gold: 140 },
  { no: 5, title: '隨機、離場與抽牌', intro: '分身、傳世、魏王、占星等技能帶來隨機、離場與從牌庫抽牌。部分敵將已升到 Lv2。', difficulty: 'normal', gold: 170 },
  { no: 6, title: '移動、工事與高等級', intro: '巧變能移動武將，善工能放下鐵蒺藜等工事。敵將多為 Lv2～Lv3，電腦也更難纏。', difficulty: 'hard', gold: 200 },
];

const J = SOLDIER;
const lv = (level: number, ...ids: string[]): DeckEntry[] => ids.map((id) => ({ id, level }));

/** 各關的牌組與獎勵；金幣預設用章節金額，第 9 關加倍 */
const RAW: Omit<Stage, 'id' | 'chapter' | 'no' | 'difficulty' | 'gold'>[][] = [
  // ── 第 1 章：白板對白板 ──
  [
    { deck: [J, J, J, J, J, J, J, J], tip: '對手全是士兵（四邊 2）。把點數大的邊朝向對手的卡，就能翻過來。' },
    { deck: ['lingtong', J, J, J, J, J, J, J], tip: '凌統的下、左很強，上、右很弱。從它弱的一邊進攻。' },
    { deck: ['madai', 'xiahouyuan', J, J, J, J, J, J], card: 'guanyu', tip: '角落的卡只有兩邊會被攻擊，弱邊朝外的卡適合放角落。' },
    { deck: ['dianwei', 'lingtong', 'sunce', J, J, J, J, J] },
    { deck: ['pangde', 'zhangfei', 'taishici', J, J, J, J, J], tip: '先手的人要放第一張卡，盡量別把弱邊露給對手。' },
    { deck: ['guanxing', 'zhurong', 'madai', 'xuchu', J, J, J, J], card: 'machao' },
    { deck: ['zhaoyun', 'huanggai', 'gaoshun', 'xuhuang', J, J, J, J] },
    { deck: ['guanyu', 'machao', 'ganning', 'huaxiong', 'chengpu', J, J, J], tip: '手上剩的牌也算分。棋盤填滿時，手牌多的一方佔優勢。' },
    { deck: ['dongzhuo', 'zhangbao', 'dingfeng', 'gongsunzan', 'huaxiong', 'xiahoudun', J, J], card: 'dongzhuo' },
  ],
  // ── 第 2 章：登場加減點 ──
  [
    { deck: ['guojia', 'lingtong', 'madai', J, J, J, J, J], tip: '郭嘉的先驅在登場時替手牌加點，之後打出的卡都會變強。' },
    { deck: ['xunyu', 'dianwei', 'sunce', 'pangde', J, J, J, J], tip: '荀彧的鼓舞在登場時替場上友軍加點。' },
    { deck: ['guojia', 'xunyu', 'zhangfei', 'taishici', 'gaoshun', J, J, J], card: 'guojia' },
    { deck: ['zhangliao', 'guanxing', 'xuchu', 'zhurong', 'huaxiong', J, J, J], tip: '張遼登場時按手牌張數加點，之後每回合扣 1 點，等它變弱再進攻。' },
    { deck: ['sunjian', 'liaohua', 'zhaoyun', 'madai', 'chengpu', J, J, J], tip: '孫堅的先登會依友軍數量扣自己的點，友軍越多越容易翻。' },
    { deck: ['caopi', 'xunyu', 'zhangliao', 'xuhuang', 'huanggai', 'gaoshun', J, J], card: 'xunyu' },
    { deck: ['sunjian', 'guojia', 'liaohua', 'guanyu', 'dingfeng', 'zhangbao', J, J] },
    { deck: ['zhangliao', 'caopi', 'sunjian', 'machao', 'xiahoudun', 'huaxiong', 'dongzhuo', J] },
    { deck: ['zhangliao', 'guojia', 'xunyu', 'sunjian', 'liaohua', 'caopi', 'zhaoyun', 'dingfeng'], card: 'zhangliao' },
  ],
  // ── 第 3 章：特殊比點 ──
  [
    { deck: ['luxun', 'zhaoyun', 'lingtong', 'madai', J, J, J, J], tip: '陸遜的謙遜讓小點數也能翻大點數。' },
    { deck: ['jiangwei', 'huanggai', 'gaoshun', 'sunce', J, J, J, J], tip: '姜維的點破在主動出擊時，改用你最低的邊來比點。' },
    { deck: ['huangzhong', 'jiangwei', 'zhangfei', 'taishici', 'xuchu', J, J, J], card: 'jiangwei' },
    { deck: ['zhoutai', 'luxun', 'chengpu', 'dianwei', 'huaxiong', J, J, J], tip: '周泰的抖M不論點數，被攻擊就會翻面。' },
    { deck: ['panzhang', 'zhangren', 'guanxing', 'zhurong', 'xuhuang', J, J, J], tip: '潘璋的伏擊會反翻第一個攻擊它的敵人；張任的飛矢會搶先攻擊之後入場的敵軍。' },
    { deck: ['yanliang', 'wenchou', 'huangzhong', 'guanping', 'dingfeng', 'pangde', J, J], card: 'huangzhong', tip: '顏良的雙雄被翻時會換成文醜；關平的協同會跟著友軍一起進攻。' },
    { deck: ['luxun', 'jiangwei', 'zhoutai', 'zhaoyun', 'machao', 'gongsunzan', J, J] },
    { deck: ['panzhang', 'zhangren', 'huangzhong', 'yanliang', 'wenchou', 'xiahoudun', 'guanyu', J] },
    { deck: ['luxun', 'jiangwei', 'huangzhong', 'zhoutai', 'panzhang', 'zhangren', 'guanping', 'dongzhuo'], card: 'luxun' },
  ],
  // ── 第 4 章：狀態與技能失效 ──
  [
    { deck: ['zhangzhao', 'zhaoyun', 'madai', 'lingtong', J, J, J, J], tip: '張昭的幕僚有相鄰友軍時能擋一次翻面。' },
    { deck: ['caoren', 'huanggai', 'gaoshun', 'sunce', 'xuhuang', J, J, J], tip: '曹仁的據守抵抗翻面。' },
    { deck: ['caoren', 'zhangzhao', 'zhangfei', 'taishici', 'huaxiong', J, J, J], card: 'caoren' },
    { deck: ['zhouyu', 'pangtong', 'guanxing', 'xuchu', 'chengpu', J, J, J], tip: '周瑜的業炎讓敵人四邊扣點；龐統的連環把敵人連鎖起來。' },
    { deck: ['simayi', 'yujin', 'zhaoyun', 'dingfeng', 'pangde', J, J, J], tip: '司馬懿的定數、于禁的禁聲會讓技能失效。' },
    { deck: ['zhangjiao', 'caiwenji', 'zhouyu', 'caoren', 'machao', 'gaoshun', J, J], card: 'zhangzhao' },
    { deck: ['zhangzhao', 'caoren', 'yujin', 'simayi', 'guanyu', 'xiahoudun', J, J] },
    { deck: ['zhouyu', 'pangtong', 'zhangjiao', 'caiwenji', 'diaochan', 'zhangbao', 'huaxiong', J] },
    { deck: ['zhangzhao', 'caoren', 'zhouyu', 'pangtong', 'simayi', 'yujin', 'zhangjiao', 'dongzhuo'], card: 'zhouyu' },
  ],
  // ── 第 5 章：隨機、離場與抽牌（部分 Lv2）──
  [
    { deck: ['zuoci', 'zhaoyun', 'madai', 'sunce', 'lingtong', J, J, J], tip: '左慈的分身有一半機會在隨機位置召喚分身。' },
    { deck: ['huatuo', 'xiahoudun', 'gaoshun', 'chengpu', 'huanggai', J, J, J], tip: '華佗的傳世讓它被翻面時改為離場。' },
    { deck: ['caocao', 'zuoci', 'zhangfei', 'taishici', 'xuhuang', 'pangde', J, J], card: 'caocao', tip: '曹操的魏王在回合結束時，依相鄰魏將的數量從牌庫抽牌。' },
    { deck: ['zhugeliang', 'xushu', 'guanyu', 'machao', 'zhaoyun', 'madai', J, J], tip: '諸葛亮的占星讓電腦看見你的手牌。' },
    { deck: ['sunquan', 'yuanshu', 'jiaxu', 'ganning', 'dingfeng', 'huaxiong', J, J] },
    { deck: [...lv(2, 'huatuo', 'zuoci'), 'yuji', 'chengong', 'gongsunzan', 'dongzhuo', 'huaxiong', J], card: 'huatuo' },
    { deck: [...lv(2, 'caocao', 'zhugeliang'), 'fazheng', 'xushu', 'xuchu', 'dianwei', 'zhangbao', J] },
    { deck: [...lv(2, 'sunquan', 'yuanshu', 'zuoci'), 'liubei', 'yuji', 'zhouyu', 'luxun', 'caoren'] },
    { deck: lv(2, 'liubei', 'caocao', 'sunquan', 'zhugeliang', 'huatuo', 'zuoci', 'yuanshu', 'jiaxu'), card: 'liubei' },
  ],
  // ── 第 6 章：移動、工事與高等級（Lv2～Lv3）──
  [
    { deck: [...lv(2, 'zhanghe', 'zhaoyun', 'machao', 'guanyu'), J, J, J, J], tip: '張郃的巧變能移動場上的武將。' },
    { deck: [...lv(2, 'huangyueying', 'huanggai', 'gaoshun', 'xuhuang', 'dingfeng'), J, J, J], tip: '黃月英的善工會放下鐵蒺藜等工事。' },
    { deck: lv(2, 'huangyueying', 'zhanghe', 'lvmeng', 'dengai', 'zhangfei', 'taishici', 'xuchu', 'huaxiong'), card: 'huangyueying' },
    { deck: lv(2, 'lvbu', 'weiyan', 'menghuo', 'zhurong', 'yuanshao', 'masu', 'xunyou', 'dianwei') },
    { deck: [...lv(3, 'zhanghe', 'huangyueying'), ...lv(2, 'simayi', 'zhouyu', 'luxun', 'caoren', 'zhangzhao', 'jiangwei')] },
    { deck: [...lv(3, 'lvbu', 'zhanghe', 'caocao'), ...lv(2, 'dengai', 'lvmeng', 'xunyou', 'zhenji', 'caopi')], card: 'zhanghe' },
    { deck: [...lv(3, 'zhugeliang', 'liubei', 'huangyueying', 'pangtong'), ...lv(2, 'guanyu', 'zhangfei', 'zhaoyun', 'machao')] },
    { deck: lv(3, 'sunquan', 'zhouyu', 'luxun', 'lvmeng', 'zhoutai', 'panzhang', 'sunjian', 'daqiao') },
    { deck: lv(3, 'zhugeliang', 'simayi', 'zhouyu', 'zhanghe', 'huangyueying', 'lvbu', 'caocao', 'huatuo'), card: 'zhugeliang' },
  ],
];

/**
 * 各章補位用的 NPC 單位：RAW 裡的士兵（J）依序換成這些單位，越後面的章節越強。
 * 1-1、1-2 保留全士兵，先讓玩家熟悉比點。
 */
const FILLERS: string[][] = [
  [SOLDIER, 'archer', 'swordsman'],
  ['archer', 'swordsman', 'shieldman', 'muniu'],
  ['shieldman', 'muniu', 'catapult', 'archer'],
  ['shieldman', 'catapult', 'warship', 'muniu'],
  ['catapult', 'warship', 'shieldman'],
  ['warship', 'catapult'],
];
const fill = (deck: DeckEntry[], chapter: number, no: number): DeckEntry[] => {
  if (chapter === 1 && no <= 2) return deck;
  const pool = FILLERS[chapter - 1];
  return deck.map((e, k) => (e === SOLDIER ? pool[(no + k) % pool.length] : e));
};

export const STAGES: Stage[] = RAW.flatMap((stages, ci) => {
  const ch = CHAPTERS[ci];
  return stages.map((s, si) => ({
    ...s,
    deck: fill(s.deck, ch.no, si + 1),
    id: `${ch.no}-${si + 1}`,
    chapter: ch.no,
    no: si + 1,
    difficulty: ch.difficulty,
    gold: si === 8 ? ch.gold * 2 : ch.gold,
  }));
});

export const STAGE_MAP: Record<string, Stage> = Object.fromEntries(STAGES.map((s) => [s.id, s]));

export const isCleared = (p: PlayerProfile, id: string) => p.cleared.includes(id);

/** 依序解鎖：第一關一開始就能打，其餘要先破前一關 */
export function isUnlocked(p: PlayerProfile, id: string): boolean {
  const i = STAGES.findIndex((s) => s.id === id);
  return i === 0 || (i > 0 && isCleared(p, STAGES[i - 1].id));
}

/** 下一個該打的關卡：第一個還沒破且已解鎖的關卡；全破時回傳 null */
export const nextStage = (p: PlayerProfile): Stage | null => STAGES.find((s) => !isCleared(p, s.id) && isUnlocked(p, s.id)) ?? null;

export interface ClearResult {
  /** 是否第一次破這一關 */
  first: boolean;
  gold: number;
  /** 新加入收藏的武將 */
  card?: string;
  /** 送的武將已擁有，改送金幣 */
  duplicate?: string;
  /** 這次破關達成 54 關全破 */
  allCleared: boolean;
  /** 全破時新加入收藏的武將（Lv1） */
  unlockedCards: string[];
}

/**
 * 記錄獲勝並發放首次破關獎勵（直接修改 profile，由呼叫端存檔）。
 * 已破過的關卡再贏一次沒有獎勵。
 */
export function clearStage(p: PlayerProfile, id: string, now = new Date()): ClearResult {
  const stage = STAGE_MAP[id];
  const none: ClearResult = { first: false, gold: 0, allCleared: false, unlockedCards: [] };
  if (!stage || isCleared(p, id) || !isUnlocked(p, id)) return none;
  const at = now.toISOString();
  const result: ClearResult = { ...none, first: true, gold: stage.gold };
  p.cleared = [...p.cleared, id];
  if (stage.card) {
    if (p.collection[stage.card]) {
      result.duplicate = stage.card;
      result.gold += DUPLICATE_CARD_GOLD;
    } else {
      p.collection[stage.card] = { level: 1, tune: [0, 0, 0, 0], obtainedAt: at };
      result.card = stage.card;
    }
  }
  p.gold += result.gold;
  if (!p.unlocks.allCards && STAGES.every((s) => isCleared(p, s.id))) {
    result.allCleared = true;
    for (const c of CARDS) {
      if (c.npc || c.structure || p.collection[c.id]) continue;
      p.collection[c.id] = { level: 1, tune: [0, 0, 0, 0], obtainedAt: at };
      result.unlockedCards.push(c.id);
    }
    p.unlocks = { allCards: true, pvp: true };
  }
  return result;
}

/** 牌組條目的武將 id 與等級 */
export const entryOf = (e: DeckEntry) => (typeof e === 'string' ? { id: e, level: 1 } : { id: e.id, level: e.level ?? 1 });

/** 對手牌組的顯示文字，例如「關羽 Lv2、士兵 ×3」 */
export function deckLabel(deck: DeckEntry[]): string {
  const counts = new Map<string, number>();
  for (const e of deck) {
    const { id, level } = entryOf(e);
    const name = `${CARD_MAP[id]?.name ?? id}${level > 1 ? ` Lv${level}` : ''}`;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join('、');
}

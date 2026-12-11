import { CARD_MAP, CARDS } from './cards';
import { CARD_SKILL_SUPPLEMENTS, ORIGINAL_SKILLS, SKILL_RENAMES, SKILL_SUPPLEMENTS } from './level-skill-supplements';
import type { CatalogueSkill } from './skill-catalogue';
import { SKILL_CATALOGUE } from './skill-catalogue.data';
import { SKILL_TEXT } from './skill-text';
// 有不同造型的武將在 Lv2 換圖；更高等級沿用這張圖，直到另有設定。
import guojiaLv2Card from '../ui/assets/resource/king_ui/assets/card_m/301.png';
import zhangliaoLv2Card from '../ui/assets/resource/king_ui/assets/card_m/302.png';
import guanyuLv2Card from '../ui/assets/resource/king_ui/assets/card_m/304.png';
import zhugeliangLv2Card from '../ui/assets/resource/king_ui/assets/card_m/305.png';
import machaoLv2Card from '../ui/assets/resource/king_ui/assets/skin_m/SK02801.png';
import zhouyuLv2Card from '../ui/assets/resource/king_ui/assets/card_m/307.png';
import lvmengLv2Card from '../ui/assets/resource/king_ui/assets/skin_m/SK04401.png';
import ganningLv2Card from '../ui/assets/resource/king_ui/assets/card_m/308.png';
import lvbuLv2Card from '../ui/assets/resource/king_ui/assets/card_m/309.png';
import diaochanLv2Card from '../ui/assets/resource/king_ui/assets/card_m/310.png';
import yuanshaoLv2Card from '../ui/assets/resource/king_ui/assets/skin_m/SK07201.png';
import zuociLv2Card from '../ui/assets/resource/king_ui/assets/skin_m/SK07501.png';
import guojiaLv2Head from '../ui/assets/resource/king_ui/assets/avatar/101.png';
import zhangliaoLv2Head from '../ui/assets/resource/king_ui/assets/avatar/102.png';
import guanyuLv2Head from '../ui/assets/resource/king_ui/assets/avatar/105.png';
import zhugeliangLv2Head from '../ui/assets/resource/king_ui/assets/avatar/104.png';
import zhouyuLv2Head from '../ui/assets/resource/king_ui/assets/avatar/107.png';
import ganningLv2Head from '../ui/assets/resource/king_ui/assets/avatar/108.png';
import lvbuLv2Head from '../ui/assets/resource/king_ui/assets/avatar/109.png';
import machaoLv2Head from '../ui/assets/resource/king_ui/assets/avatar/28_1.png';
import lvmengLv2Head from '../ui/assets/resource/king_ui/assets/avatar/44_1.png';
import yuanshaoLv2Head from '../ui/assets/resource/king_ui/assets/avatar/72_1.png';
import zuociLv2Head from '../ui/assets/resource/king_ui/assets/avatar/75_1.png';
import type { Stats } from './types';

/**
 * 武將 Lv1–Lv5 的點數與技能，武將一覽與對戰共用。
 *
 * Lv1 點數取自 cards.ts，技能取自 docs/allskills.md（事先轉成 skill-catalogue.data.ts，見 npm run gen:catalogue）。對戰以技能的參考 ID（LevelSkill.id）
 * 到 skills/index.ts 的技能註冊表找效果；註冊表沒有的 ID 視為未實作。
 *
 * 填寫方式：在 LEVELS 裡找到武將 id，把對應等級的 null 換成一個物件：
 *
 *   caocao: [
 *     // Lv2
 *     {
 *       stats: [7, 6, 6, 3],                 // 上、右、下、左，1–10（10 顯示為 A）
 *       skills: [
 *         { name: '奸雄', desc: '……' },                     // 與上一級同名、未標 upgraded → 一般顯示
 *         { name: '某技能', desc: '……' },     // 上一級沒有的名稱 → 自動標「NEW」
 *       ],
 *     },
 *     // Lv3
 *     {
 *       stats: [7, 6, 7, 4],
 *       skills: [
 *         { name: '奸雄', desc: '……（強化後的說明）', upgraded: true },   // 標「強化」
 *         { name: '某技能', desc: '……' },
 *       ],
 *     },
 *     null, // Lv4 尚未設定 → 畫面顯示「尚未設定」
 *     null, // Lv5
 *   ],
 *
 * skills 要列出「該等級擁有的全部技能」，不是只列新增的。
 *
 * 等級專屬圖片（選填）：
 *   cardArt   —— 詳情面板大卡用的卡圖（全身圖）
 *   portrait  —— 頭像（沒有 cardArt 時，大卡改用頭像）
 *   兩者都沒填 → 沿用較低等級最近一次設定的圖；都沒有就用 Lv1 原本的圖。
 *   寫法：在檔案頂端 import 圖片，再填 cardArt: caocaoLv2Card，
 *   或放在 public/ 底下用路徑字串，例如 cardArt: '/portraits/caocao_lv2.png'。
 * 技能還沒想好可以寫 desc: '待設計'，或整個等級先保留 null。
 */

export const MAX_LEVEL = 5;

export interface LevelSkill {
  /** 參考技能 ID，例如魏王 1521；自訂技能可省略，對戰時視為未實作 */
  id?: string;
  name: string;
  desc: string;
  /** 相較上一級是強化版時設為 true，畫面會標「強化」 */
  upgraded?: boolean;
}

export interface LevelData {
  stats: Stats;
  skills: LevelSkill[];
  /** 該等級的卡圖（全身圖），選填 */
  cardArt?: string;
  /** 該等級的頭像，選填 */
  portrait?: string;
}

/** 每名武將 Lv2、Lv3、Lv4、Lv5 四格；null 表示尚未設定 */
type Upgrades = [LevelData | null, LevelData | null, LevelData | null, LevelData | null];

/** 參考表的技能轉成畫面用的技能：說明一律用 skill-text.ts；查不到說明的 ID 換成原創補案；改名的技能用 SKILL_RENAMES 的名稱 */
function toLevelSkill(k: CatalogueSkill): LevelSkill {
  if ('unknown' in k) {
    // 原創補案只在文件記錄，畫面上不標示 ID 與「原創補案」
    const supplement = SKILL_SUPPLEMENTS[k.id];
    return supplement ? { ...supplement, id: k.id } : { id: k.id, name: '未知技能', desc: '原版效果待確認。' };
  }
  return { id: k.id, name: (k.id && SKILL_RENAMES[k.id]) || k.name, desc: (k.id && SKILL_TEXT[k.id]) || '原版效果待確認。' };
}

function catalogueSkills(id: string, level: number): LevelSkill[] {
  const card = CARD_MAP[id];
  const skills = (SKILL_CATALOGUE[card.name]?.[level] ?? []).map(toLevelSkill);
  // 同一個未知 ID 在不同武將身上換成各自的補案（技能 ID 為「參考 ID-武將 id」）
  return skills.map((k) => {
    const own = k.id ? CARD_SKILL_SUPPLEMENTS[k.id]?.[id] : undefined;
    return own ? { ...own, id: `${k.id}-${id}` } : k;
  });
}

/**
 * 參考資料缺 Lv2～Lv5 技能的武將（原創補案，見 docs/character-skill-gaps.md）：
 * 沿用 Lv1 的技能，必要時借用參考表中其他武將的同名技能。
 */
const inherit = (id: string) => catalogueSkills(id, 1);
function borrow(from: string, level: number, skillId: string): LevelSkill {
  const skill = catalogueSkills(from, level).find((k) => k.id === skillId);
  if (!skill) throw new Error(`參考表中 ${from} Lv${level} 沒有技能 ${skillId}`);
  return skill;
}
/** 蔡文姬 Lv4～Lv5：紅顏1 升為紅顏2（借用大喬 Lv5 的紅顏2） */
const caiwenjiHigh = () => [...inherit('caiwenji').filter((k) => k.id !== '1411'), borrow('daqiao', 5, '1412')];
/** 張任 Lv4～Lv5：飛矢加上箭矢（借用黃忠 Lv1 的箭矢） */
const zhangrenHigh = () => [...inherit('zhangren'), borrow('huangzhong', 1, '1151')];
/**
 * 公孫瓚不在參考表中，技能全部借用其他武將（2026-12 定案）：
 * Lv1～Lv2 協同（關平 Lv1）；Lv3～Lv4 加陣勢1（張遼 Lv2）；Lv5 再加鐵騎（馬超 Lv4）。
 */
const gongsunzanSkills = (level: number) => [
  borrow('guanping', 1, '1115'),
  ...(level >= 3 ? [borrow('zhangliao', 2, '1131')] : []),
  ...(level >= 5 ? [borrow('machao', 4, '1143')] : []),
];
/** 本專案另行設計的原創技能（level-skill-supplements.ts 的 ORIGINAL_SKILLS） */
function original(id: string): LevelSkill {
  const k = ORIGINAL_SKILLS[id];
  if (!k) throw new Error(`沒有原創技能 ${id}`);
  return { id, ...k };
}
/**
 * 關興、張苞在參考表全部等級都沒有技能，2026-12-11 改用原創技能：
 * Lv1～Lv2 承志／承矛；Lv3～Lv4 加雪恥／爭鋒；Lv5 雪恥強化，再加奪刀、繼刃／破陣、繼矛。
 */
const guanxingSkills = (level: number) => [
  original('9001'),
  ...(level >= 5 ? [original('9003'), original('9004'), original('9005')] : level >= 3 ? [original('9002')] : []),
];
const zhangbaoSkills = (level: number) => [
  original('9011'),
  ...(level >= 3 ? [original('9012')] : []),
  ...(level >= 5 ? [original('9013'), original('9014')] : []),
];
/**
 * 大喬、小喬（2026-12-11）：拿掉傾城、傾國（被翻走後會在對手回合結束時替對手抽牌，1/1/1/1 也很難撐到己方回合結束）。
 * Lv1 起加上與夫君連動的助戰（孫策）／琴心（周瑜），Lv3 起加凋謝（將被進攻翻面時改為離場）。
 */
const qiaoSkills = (id: 'daqiao' | 'xiaoqiao', level: number) => {
  const [aura, ...rest] = catalogueSkills(id, level).filter((k) => k.id !== '1371' && k.id !== '1374');
  return [aura, original(id === 'daqiao' ? '9021' : '9022'), ...rest, ...(level >= 3 ? [original('9023')] : [])];
};
/** 參考表沒有 Lv1 技能、由專案另外指定的武將 */
const LV1_SKILLS: Readonly<Partial<Record<string, () => LevelSkill[]>>> = {
  gongsunzan: () => gongsunzanSkills(1),
  guanxing: () => guanxingSkills(1),
  zhangbao: () => zhangbaoSkills(1),
  daqiao: () => qiaoSkills('daqiao', 1),
  xiaoqiao: () => qiaoSkills('xiaoqiao', 1),
};

/**
 * 參考點數與技能顯示取自 docs/allskills.md，同名採最低卡牌 ID。
 * 原本缺少的 30 個等級已補點數，配置明細見 docs/character-skill-gaps.md。
 * 有自訂技能時可直接填完整清單，或以 [...catalogueSkills(id, level), { name, desc }] 擴充。
 * 未知技能只有已記錄的原創補案會換成自訂名稱。
 */
export const LEVELS: Record<string, Upgrades> = {
  // ── 魏 ──
  caocao: [
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caocao', 2) },
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caocao', 3) },
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caocao', 4) },
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caocao', 5) },
  ],
  simayi: [
    { stats: [4, 4, 4, 4], skills: catalogueSkills('simayi', 2) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('simayi', 3) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('simayi', 4) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('simayi', 5) },
  ],
  dianwei: [
    { stats: [2, 4, 7, 7], skills: catalogueSkills('dianwei', 2) },
    { stats: [2, 4, 8, 8], skills: catalogueSkills('dianwei', 3) },
    { stats: [2, 4, 8, 8], skills: catalogueSkills('dianwei', 4) },
    { stats: [2, 4, 8, 8], skills: catalogueSkills('dianwei', 5) },
  ],
  xiahoudun: [
    { stats: [7, 7, 3, 4], skills: catalogueSkills('xiahoudun', 2) },
    { stats: [8, 8, 4, 5], skills: catalogueSkills('xiahoudun', 3) },
    { stats: [8, 8, 4, 5], skills: catalogueSkills('xiahoudun', 4) },
    { stats: [8, 8, 5, 5], skills: catalogueSkills('xiahoudun', 5) },
  ],
  guojia: [
    { stats: [2, 2, 2, 2], skills: catalogueSkills('guojia', 2), cardArt: guojiaLv2Card, portrait: guojiaLv2Head },
    { stats: [2, 2, 2, 2], skills: catalogueSkills('guojia', 3) },
    { stats: [2, 2, 2, 2], skills: catalogueSkills('guojia', 4) },
    { stats: [2, 2, 2, 2], skills: catalogueSkills('guojia', 5) },
  ],
  zhangliao: [
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhangliao', 2), cardArt: zhangliaoLv2Card, portrait: zhangliaoLv2Head },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhangliao', 3) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhangliao', 4) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhangliao', 5) },
  ],
  xuchu: [
    { stats: [7, 4, 3, 7], skills: catalogueSkills('xuchu', 2) },
    { stats: [8, 4, 3, 8], skills: catalogueSkills('xuchu', 3) },
    { stats: [8, 4, 3, 8], skills: catalogueSkills('xuchu', 4) },
    { stats: [8, 4, 3, 8], skills: catalogueSkills('xuchu', 5) },
  ],
  xunyu: [
    { stats: [4, 4, 4, 4], skills: catalogueSkills('xunyu', 2) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('xunyu', 3) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('xunyu', 4) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('xunyu', 5) },
  ],
  xiahouyuan: [
    { stats: [3, 7, 7, 3], skills: catalogueSkills('xiahouyuan', 2) },
    { stats: [3, 7, 7, 3], skills: catalogueSkills('xiahouyuan', 3) },
    { stats: [4, 8, 8, 4], skills: catalogueSkills('xiahouyuan', 4) },
    { stats: [4, 8, 8, 4], skills: catalogueSkills('xiahouyuan', 5) },
  ],
  jiaxu: [
    { stats: [4, 4, 4, 4], skills: catalogueSkills('jiaxu', 2) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('jiaxu', 3) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('jiaxu', 4) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('jiaxu', 5) },
  ],
  caoren: [
    { stats: [6, 6, 6, 6], skills: catalogueSkills('caoren', 2) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('caoren', 3) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('caoren', 4) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('caoren', 5) },
  ],
  yujin: [
    { stats: [5, 5, 5, 5], skills: catalogueSkills('yujin', 2) },
    { stats: [5, 5, 5, 5], skills: catalogueSkills('yujin', 3) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('yujin', 4) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('yujin', 5) },
  ],
  pangde: [
    { stats: [7, 7, 4, 2], skills: catalogueSkills('pangde', 2) },
    { stats: [7, 7, 5, 2], skills: catalogueSkills('pangde', 3) },
    { stats: [8, 8, 6, 2], skills: catalogueSkills('pangde', 4) },
    { stats: [8, 8, 6, 2], skills: catalogueSkills('pangde', 5) },
  ],
  dengai: [
    { stats: [5, 5, 5, 4], skills: catalogueSkills('dengai', 2) },
    { stats: [5, 5, 5, 4], skills: catalogueSkills('dengai', 3) },
    { stats: [5, 5, 5, 5], skills: catalogueSkills('dengai', 4) },
    { stats: [5, 5, 5, 5], skills: catalogueSkills('dengai', 5) },
  ],
  caopi: [
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caopi', 2) },
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caopi', 3) },
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caopi', 4) },
    { stats: [5, 4, 6, 4], skills: catalogueSkills('caopi', 5) },
  ],
  xuhuang: [
    { stats: [5, 4, 7, 8], skills: catalogueSkills('xuhuang', 2) },
    { stats: [5, 4, 8, 8], skills: catalogueSkills('xuhuang', 3) },
    { stats: [5, 4, 8, 8], skills: catalogueSkills('xuhuang', 4) },
    { stats: [5, 4, 8, 8], skills: catalogueSkills('xuhuang', 5) },
  ],
  zhanghe: [
    { stats: [5, 6, 5, 6], skills: catalogueSkills('zhanghe', 2) },
    { stats: [5, 6, 5, 6], skills: catalogueSkills('zhanghe', 3) },
    { stats: [5, 6, 5, 6], skills: catalogueSkills('zhanghe', 4) },
    { stats: [5, 6, 5, 6], skills: catalogueSkills('zhanghe', 5) },
  ],
  xunyou: [
    { stats: [4, 5, 4, 4], skills: catalogueSkills('xunyou', 2) },
    { stats: [4, 5, 4, 4], skills: catalogueSkills('xunyou', 3) },
    { stats: [4, 5, 4, 4], skills: catalogueSkills('xunyou', 4) },
    { stats: [4, 5, 4, 4], skills: catalogueSkills('xunyou', 5) },
  ],
  zhenji: [
    { stats: [1, 1, 1, 1], skills: catalogueSkills('zhenji', 2) },
    { stats: [1, 1, 1, 1], skills: catalogueSkills('zhenji', 3) },
    { stats: [1, 1, 1, 1], skills: catalogueSkills('zhenji', 4) },
    { stats: [1, 1, 1, 1], skills: catalogueSkills('zhenji', 5) },
  ],
  // ── 蜀 ──
  liubei: [
    { stats: [3, 6, 3, 6], skills: catalogueSkills('liubei', 2) },
    { stats: [3, 6, 3, 6], skills: catalogueSkills('liubei', 3) },
    { stats: [4, 6, 4, 6], skills: catalogueSkills('liubei', 4) },
    { stats: [4, 6, 4, 6], skills: catalogueSkills('liubei', 5) },
  ],
  guanyu: [
    { stats: [8, 3, 4, 7], skills: catalogueSkills('guanyu', 2), cardArt: guanyuLv2Card, portrait: guanyuLv2Head },
    { stats: [8, 3, 4, 8], skills: catalogueSkills('guanyu', 3) },
    { stats: [9, 3, 5, 8], skills: catalogueSkills('guanyu', 4) },
    { stats: [9, 3, 5, 8], skills: catalogueSkills('guanyu', 5) },
  ],
  zhangfei: [
    { stats: [8, 7, 4, 2], skills: catalogueSkills('zhangfei', 2) },
    { stats: [8, 8, 4, 2], skills: catalogueSkills('zhangfei', 3) },
    { stats: [9, 8, 5, 2], skills: catalogueSkills('zhangfei', 4) },
    { stats: [9, 8, 5, 2], skills: catalogueSkills('zhangfei', 5) },
  ],
  zhugeliang: [
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhugeliang', 2), cardArt: zhugeliangLv2Card, portrait: zhugeliangLv2Head },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhugeliang', 3) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhugeliang', 4) },
    { stats: [4, 4, 4, 4], skills: catalogueSkills('zhugeliang', 5) },
  ],
  zhaoyun: [
    { stats: [6, 6, 6, 6], skills: catalogueSkills('zhaoyun', 2) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('zhaoyun', 3) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('zhaoyun', 4) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('zhaoyun', 5) },
  ],
  huangzhong: [
    { stats: [3, 5, 7, 7], skills: catalogueSkills('huangzhong', 2) },
    { stats: [3, 5, 7, 7], skills: catalogueSkills('huangzhong', 3) },
    { stats: [3, 5, 7, 7], skills: catalogueSkills('huangzhong', 4) },
    { stats: [3, 5, 7, 7], skills: catalogueSkills('huangzhong', 5) },
  ],
  machao: [
    { stats: [3, 8, 3, 8], skills: catalogueSkills('machao', 2), cardArt: machaoLv2Card, portrait: machaoLv2Head },
    { stats: [3, 9, 3, 9], skills: catalogueSkills('machao', 3) },
    { stats: [3, 9, 3, 9], skills: catalogueSkills('machao', 4) },
    { stats: [3, 9, 3, 9], skills: catalogueSkills('machao', 5) },
  ],
  weiyan: [
    { stats: [6, 7, 7, 6], skills: catalogueSkills('weiyan', 2) },
    { stats: [6, 7, 7, 6], skills: catalogueSkills('weiyan', 3) },
    { stats: [7, 7, 7, 7], skills: catalogueSkills('weiyan', 4) },
    { stats: [7, 7, 7, 7], skills: catalogueSkills('weiyan', 5) },
  ],
  pangtong: [
    { stats: [5, 5, 5, 5], skills: catalogueSkills('pangtong', 2) },
    { stats: [5, 5, 5, 5], skills: catalogueSkills('pangtong', 3) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('pangtong', 4) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('pangtong', 5) },
  ],
  guanping: [
    { stats: [7, 3, 3, 7], skills: catalogueSkills('guanping', 2) },
    { stats: [7, 3, 4, 7], skills: catalogueSkills('guanping', 3) },
    { stats: [7, 3, 5, 7], skills: catalogueSkills('guanping', 4) },
    { stats: [8, 3, 5, 7], skills: catalogueSkills('guanping', 5) },
  ],
  fazheng: [
    { stats: [4, 5, 4, 5], skills: catalogueSkills('fazheng', 2) },
    { stats: [4, 5, 4, 5], skills: catalogueSkills('fazheng', 3) },
    { stats: [4, 5, 4, 5], skills: catalogueSkills('fazheng', 4) },
    { stats: [4, 5, 4, 5], skills: catalogueSkills('fazheng', 5) },
  ],
  masu: [
    { stats: [6, 5, 6, 5], skills: catalogueSkills('masu', 2) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('masu', 3) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('masu', 4) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('masu', 5) },
  ],
  jiangwei: [
    { stats: [5, 5, 5, 5], skills: catalogueSkills('jiangwei', 2) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('jiangwei', 3) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('jiangwei', 4) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('jiangwei', 5) },
  ],
  xushu: [
    { stats: [4, 3, 4, 3], skills: catalogueSkills('xushu', 2) },
    { stats: [4, 3, 4, 3], skills: catalogueSkills('xushu', 3) },
    { stats: [4, 3, 4, 3], skills: catalogueSkills('xushu', 4) },
    { stats: [4, 3, 4, 3], skills: catalogueSkills('xushu', 5) },
  ],
  guanxing: [
    { stats: [7, 4, 4, 8], skills: guanxingSkills(2) },
    { stats: [7, 4, 4, 8], skills: guanxingSkills(3) },
    { stats: [7, 4, 4, 8], skills: guanxingSkills(4) },
    { stats: [7, 4, 4, 8], skills: guanxingSkills(5) },
  ],
  zhangbao: [
    { stats: [8, 7, 4, 4], skills: zhangbaoSkills(2) },
    { stats: [8, 7, 4, 4], skills: zhangbaoSkills(3) },
    { stats: [8, 7, 4, 4], skills: zhangbaoSkills(4) },
    { stats: [8, 7, 4, 4], skills: zhangbaoSkills(5) },
  ],
  liushan: [
    { stats: [2, 2, 2, 3], skills: catalogueSkills('liushan', 2) },
    { stats: [2, 2, 2, 3], skills: catalogueSkills('liushan', 3) },
    { stats: [2, 2, 2, 3], skills: catalogueSkills('liushan', 4) },
    { stats: [2, 2, 2, 3], skills: catalogueSkills('liushan', 5) },
  ],
  madai: [
    { stats: [3, 7, 7, 3], skills: catalogueSkills('madai', 2) },
    { stats: [3, 7, 7, 4], skills: catalogueSkills('madai', 3) },
    { stats: [3, 8, 7, 4], skills: catalogueSkills('madai', 4) },
    { stats: [3, 8, 7, 4], skills: catalogueSkills('madai', 5) },
  ],
  liaohua: [
    { stats: [3, 4, 6, 7], skills: catalogueSkills('liaohua', 2) },
    { stats: [3, 4, 7, 7], skills: catalogueSkills('liaohua', 3) },
    { stats: [3, 4, 7, 7], skills: catalogueSkills('liaohua', 4) },
    { stats: [3, 4, 7, 7], skills: catalogueSkills('liaohua', 5) },
  ],
  zhurong: [
    { stats: [7, 3, 7, 2], skills: catalogueSkills('zhurong', 2) },
    { stats: [7, 3, 7, 2], skills: catalogueSkills('zhurong', 3) },
    { stats: [7, 3, 7, 2], skills: catalogueSkills('zhurong', 4) },
    { stats: [7, 3, 7, 2], skills: catalogueSkills('zhurong', 5) },
  ],
  huangyueying: [
    { stats: [1, 2, 1, 2], skills: catalogueSkills('huangyueying', 2) },
    { stats: [1, 2, 1, 2], skills: catalogueSkills('huangyueying', 3) },
    { stats: [1, 2, 1, 2], skills: catalogueSkills('huangyueying', 4) },
    { stats: [1, 2, 1, 2], skills: catalogueSkills('huangyueying', 5) },
  ],
  // ── 吳 ──
  sunquan: [
    { stats: [5, 5, 5, 5], skills: catalogueSkills('sunquan', 2) },
    { stats: [5, 5, 5, 5], skills: catalogueSkills('sunquan', 3) },
    { stats: [5, 5, 5, 5], skills: catalogueSkills('sunquan', 4) },
    { stats: [5, 5, 5, 5], skills: catalogueSkills('sunquan', 5) },
  ],
  zhouyu: [
    { stats: [5, 5, 7, 7], skills: catalogueSkills('zhouyu', 2), cardArt: zhouyuLv2Card, portrait: zhouyuLv2Head },
    { stats: [5, 5, 7, 7], skills: catalogueSkills('zhouyu', 3) },
    { stats: [5, 5, 7, 7], skills: catalogueSkills('zhouyu', 4) },
    { stats: [5, 5, 7, 7], skills: catalogueSkills('zhouyu', 5) },
  ],
  lvmeng: [
    { stats: [5, 6, 5, 6], skills: catalogueSkills('lvmeng', 2), cardArt: lvmengLv2Card, portrait: lvmengLv2Head },
    { stats: [5, 6, 5, 6], skills: catalogueSkills('lvmeng', 3) },
    { stats: [6, 6, 5, 6], skills: catalogueSkills('lvmeng', 4) },
    { stats: [6, 6, 5, 6], skills: catalogueSkills('lvmeng', 5) },
  ],
  ganning: [
    { stats: [7, 3, 7, 3], skills: catalogueSkills('ganning', 2), cardArt: ganningLv2Card, portrait: ganningLv2Head },
    { stats: [7, 3, 7, 3], skills: catalogueSkills('ganning', 3) },
    { stats: [7, 4, 7, 4], skills: catalogueSkills('ganning', 4) },
    { stats: [8, 4, 8, 4], skills: catalogueSkills('ganning', 5) },
  ],
  luxun: [
    { stats: [6, 6, 6, 6], skills: catalogueSkills('luxun', 2) },
    { stats: [6, 6, 6, 6], skills: catalogueSkills('luxun', 3) },
    { stats: [6, 5, 6, 5], skills: catalogueSkills('luxun', 4) },
    { stats: [6, 5, 6, 5], skills: catalogueSkills('luxun', 5) },
  ],
  huanggai: [
    { stats: [5, 5, 6, 6], skills: catalogueSkills('huanggai', 2) },
    { stats: [5, 5, 7, 7], skills: catalogueSkills('huanggai', 3) },
    { stats: [5, 5, 7, 7], skills: catalogueSkills('huanggai', 4) },
    { stats: [5, 5, 7, 7], skills: catalogueSkills('huanggai', 5) },
  ],
  taishici: [
    { stats: [8, 7, 2, 5], skills: catalogueSkills('taishici', 2) },
    { stats: [8, 8, 2, 5], skills: catalogueSkills('taishici', 3) },
    { stats: [8, 8, 2, 6], skills: catalogueSkills('taishici', 4) },
    { stats: [8, 8, 2, 6], skills: catalogueSkills('taishici', 5) },
  ],
  sunshangxiang: [
    { stats: [4, 3, 4, 3], skills: catalogueSkills('sunshangxiang', 2) },
    { stats: [4, 3, 4, 3], skills: catalogueSkills('sunshangxiang', 3) },
    { stats: [4, 3, 4, 3], skills: catalogueSkills('sunshangxiang', 4) },
    { stats: [4, 3, 4, 3], skills: catalogueSkills('sunshangxiang', 5) },
  ],
  lusu: [
    { stats: [2, 2, 2, 2], skills: catalogueSkills('lusu', 2) },
    { stats: [2, 2, 2, 2], skills: catalogueSkills('lusu', 3) },
    { stats: [2, 2, 2, 2], skills: catalogueSkills('lusu', 4) },
    { stats: [2, 2, 2, 2], skills: catalogueSkills('lusu', 5) },
  ],
  sunce: [
    { stats: [2, 8, 7, 4], skills: catalogueSkills('sunce', 2) },
    { stats: [3, 8, 8, 4], skills: catalogueSkills('sunce', 3) },
    { stats: [4, 8, 8, 5], skills: catalogueSkills('sunce', 4) },
    { stats: [4, 8, 8, 5], skills: catalogueSkills('sunce', 5) },
  ],
  chengpu: [
    { stats: [5, 7, 5, 7], skills: catalogueSkills('chengpu', 2) },
    { stats: [5, 7, 5, 7], skills: catalogueSkills('chengpu', 3) },
    { stats: [5, 7, 5, 7], skills: catalogueSkills('chengpu', 4) },
    { stats: [5, 7, 5, 7], skills: catalogueSkills('chengpu', 5) },
  ],
  zhoutai: [
    { stats: [8, 8, 8, 8], skills: catalogueSkills('zhoutai', 2) },
    { stats: [8, 8, 8, 8], skills: catalogueSkills('zhoutai', 3) },
    { stats: [8, 8, 8, 8], skills: catalogueSkills('zhoutai', 4) },
    { stats: [8, 8, 8, 8], skills: catalogueSkills('zhoutai', 5) },
  ],
  panzhang: [
    { stats: [5, 4, 5, 5], skills: catalogueSkills('panzhang', 2) },
    { stats: [5, 4, 5, 5], skills: catalogueSkills('panzhang', 3) },
    { stats: [5, 4, 5, 5], skills: catalogueSkills('panzhang', 4) },
    { stats: [5, 4, 5, 5], skills: catalogueSkills('panzhang', 5) },
  ],
  daqiao: [
    { stats: [1, 1, 1, 1], skills: qiaoSkills('daqiao', 2) },
    { stats: [1, 1, 1, 1], skills: qiaoSkills('daqiao', 3) },
    { stats: [1, 1, 1, 1], skills: qiaoSkills('daqiao', 4) },
    { stats: [1, 1, 1, 1], skills: qiaoSkills('daqiao', 5) },
  ],
  xiaoqiao: [
    { stats: [1, 1, 1, 1], skills: qiaoSkills('xiaoqiao', 2) },
    { stats: [1, 1, 1, 1], skills: qiaoSkills('xiaoqiao', 3) },
    { stats: [1, 1, 1, 1], skills: qiaoSkills('xiaoqiao', 4) },
    { stats: [1, 1, 1, 1], skills: qiaoSkills('xiaoqiao', 5) },
  ],
  sunjian: [
    { stats: [7, 7, 7, 7], skills: catalogueSkills('sunjian', 2) },
    { stats: [7, 7, 7, 7], skills: catalogueSkills('sunjian', 3) },
    { stats: [7, 7, 7, 7], skills: catalogueSkills('sunjian', 4) },
    { stats: [7, 7, 7, 7], skills: catalogueSkills('sunjian', 5) },
  ],
  lingtong: [
    { stats: [3, 3, 7, 7], skills: catalogueSkills('lingtong', 2) },
    { stats: [3, 3, 8, 7], skills: catalogueSkills('lingtong', 3) },
    { stats: [3, 3, 8, 7], skills: catalogueSkills('lingtong', 4) },
    { stats: [3, 3, 8, 7], skills: catalogueSkills('lingtong', 5) },
  ],
  dingfeng: [
    { stats: [6, 7, 6, 7], skills: catalogueSkills('dingfeng', 2) },
    { stats: [6, 7, 6, 7], skills: catalogueSkills('dingfeng', 3) },
    { stats: [6, 7, 6, 7], skills: catalogueSkills('dingfeng', 4) },
    { stats: [6, 7, 6, 7], skills: catalogueSkills('dingfeng', 5) },
  ],
  zhangzhao: [
    { stats: [4, 4, 3, 4], skills: catalogueSkills('zhangzhao', 2) },
    { stats: [4, 4, 3, 4], skills: catalogueSkills('zhangzhao', 3) },
    { stats: [4, 4, 3, 4], skills: catalogueSkills('zhangzhao', 4) },
    { stats: [4, 4, 3, 4], skills: catalogueSkills('zhangzhao', 5) },
  ],
  // ── 群 ──
  lvbu: [
    { stats: [8, 8, 8, 2], skills: catalogueSkills('lvbu', 2), cardArt: lvbuLv2Card, portrait: lvbuLv2Head },
    { stats: [8, 8, 8, 2], skills: catalogueSkills('lvbu', 3) },
    { stats: [8, 8, 8, 2], skills: catalogueSkills('lvbu', 4) },
    { stats: [8, 8, 8, 2], skills: catalogueSkills('lvbu', 5) },
  ],
  diaochan: [
    { stats: [1, 1, 1, 1], skills: catalogueSkills('diaochan', 2), cardArt: diaochanLv2Card },
    { stats: [1, 1, 1, 1], skills: catalogueSkills('diaochan', 3) },
    { stats: [1, 1, 1, 1], skills: catalogueSkills('diaochan', 4) },
    { stats: [1, 1, 1, 1], skills: catalogueSkills('diaochan', 5) },
  ],
  huatuo: [
    { stats: [3, 3, 4, 3], skills: inherit('huatuo') },
    { stats: [4, 3, 4, 3], skills: inherit('huatuo') },
    { stats: [4, 4, 4, 3], skills: inherit('huatuo') },
    { stats: [4, 4, 4, 4], skills: inherit('huatuo') },
  ],
  dongzhuo: [
    { stats: [3, 7, 3, 7], skills: catalogueSkills('dongzhuo', 2) },
    { stats: [3, 8, 3, 8], skills: catalogueSkills('dongzhuo', 3) },
    { stats: [3, 8, 3, 8], skills: catalogueSkills('dongzhuo', 4) },
    { stats: [3, 8, 3, 8], skills: catalogueSkills('dongzhuo', 5) },
  ],
  yuanshao: [
    { stats: [6, 5, 6, 5], skills: catalogueSkills('yuanshao', 2), cardArt: yuanshaoLv2Card, portrait: yuanshaoLv2Head },
    { stats: [6, 4, 6, 4], skills: catalogueSkills('yuanshao', 3) },
    { stats: [5, 4, 5, 4], skills: catalogueSkills('yuanshao', 4) },
    { stats: [5, 3, 5, 3], skills: catalogueSkills('yuanshao', 5) },
  ],
  zhangjiao: [
    { stats: [8, 3, 8, 3], skills: catalogueSkills('zhangjiao', 2) },
    { stats: [8, 3, 8, 3], skills: catalogueSkills('zhangjiao', 3) },
    { stats: [8, 3, 8, 3], skills: catalogueSkills('zhangjiao', 4) },
    { stats: [8, 3, 8, 3], skills: catalogueSkills('zhangjiao', 5) },
  ],
  yuanshu: [
    { stats: [5, 7, 5, 6], skills: inherit('yuanshu') },
    { stats: [5, 7, 5, 7], skills: inherit('yuanshu') },
    { stats: [6, 7, 5, 7], skills: inherit('yuanshu') },
    { stats: [6, 8, 5, 7], skills: inherit('yuanshu') },
  ],
  gongsunzan: [
    { stats: [5, 6, 5, 4], skills: gongsunzanSkills(2) },
    { stats: [5, 6, 5, 5], skills: gongsunzanSkills(3) },
    { stats: [6, 6, 5, 5], skills: gongsunzanSkills(4) },
    { stats: [6, 7, 5, 5], skills: gongsunzanSkills(5) },
  ],
  menghuo: [
    { stats: [7, 7, 2, 3], skills: catalogueSkills('menghuo', 2) },
    { stats: [7, 7, 2, 3], skills: catalogueSkills('menghuo', 3) },
    { stats: [7, 7, 2, 3], skills: catalogueSkills('menghuo', 4) },
    { stats: [7, 7, 2, 3], skills: catalogueSkills('menghuo', 5) },
  ],
  huaxiong: [
    { stats: [5, 6, 6, 7], skills: catalogueSkills('huaxiong', 2) },
    { stats: [5, 6, 6, 7], skills: catalogueSkills('huaxiong', 3) },
    { stats: [5, 6, 6, 7], skills: catalogueSkills('huaxiong', 4) },
    { stats: [5, 6, 6, 7], skills: catalogueSkills('huaxiong', 5) },
  ],
  gaoshun: [
    { stats: [7, 3, 7, 5], skills: catalogueSkills('gaoshun', 2) },
    { stats: [7, 3, 7, 5], skills: catalogueSkills('gaoshun', 3) },
    { stats: [8, 3, 8, 5], skills: catalogueSkills('gaoshun', 4) },
    { stats: [8, 3, 8, 5], skills: catalogueSkills('gaoshun', 5) },
  ],
  chengong: [
    { stats: [5, 5, 4, 4], skills: catalogueSkills('chengong', 2) },
    { stats: [5, 5, 4, 4], skills: catalogueSkills('chengong', 3) },
    { stats: [5, 5, 4, 4], skills: catalogueSkills('chengong', 4) },
    { stats: [5, 5, 4, 4], skills: catalogueSkills('chengong', 5) },
  ],
  yanliang: [
    { stats: [3, 7, 8, 4], skills: catalogueSkills('yanliang', 2) },
    { stats: [3, 7, 8, 4], skills: catalogueSkills('yanliang', 3) },
    { stats: [3, 8, 8, 4], skills: catalogueSkills('yanliang', 4) },
    { stats: [3, 8, 8, 4], skills: catalogueSkills('yanliang', 5) },
  ],
  wenchou: [
    { stats: [8, 4, 3, 7], skills: catalogueSkills('wenchou', 2) },
    { stats: [8, 4, 3, 7], skills: catalogueSkills('wenchou', 3) },
    { stats: [8, 4, 3, 8], skills: catalogueSkills('wenchou', 4) },
    { stats: [8, 4, 3, 8], skills: catalogueSkills('wenchou', 5) },
  ],
  zuoci: [
    { stats: [3, 3, 3, 3], skills: catalogueSkills('zuoci', 2), cardArt: zuociLv2Card, portrait: zuociLv2Head },
    { stats: [3, 3, 3, 3], skills: catalogueSkills('zuoci', 3) },
    { stats: [3, 3, 3, 3], skills: catalogueSkills('zuoci', 4) },
    { stats: [3, 3, 3, 3], skills: catalogueSkills('zuoci', 5) },
  ],
  zhangren: [
    { stats: [7, 8, 5, 5], skills: inherit('zhangren') },
    { stats: [8, 8, 5, 5], skills: inherit('zhangren') },
    { stats: [8, 8, 6, 5], skills: zhangrenHigh() },
    { stats: [8, 8, 6, 6], skills: zhangrenHigh() },
  ],
  yuji: [
    { stats: [3, 4, 3, 3], skills: inherit('yuji') },
    { stats: [3, 4, 4, 3], skills: inherit('yuji') },
    { stats: [3, 5, 4, 3], skills: inherit('yuji') },
    { stats: [3, 5, 4, 4], skills: inherit('yuji') },
  ],
  caiwenji: [
    { stats: [1, 2, 1, 2], skills: inherit('caiwenji') },
    { stats: [2, 2, 2, 2], skills: inherit('caiwenji') },
    { stats: [2, 3, 2, 3], skills: caiwenjiHigh() },
    { stats: [3, 3, 3, 3], skills: caiwenjiHigh() },
  ],
};

/** 取得某武將某等級（1–5）的資料；未設定回傳 null */
export function levelOf(id: string, level: number): LevelData | null {
  if (level === 1) {
    const def = CARDS.find((c) => c.id === id);
    if (!def) return null;
    return { stats: def.stats, skills: LV1_SKILLS[id]?.() ?? catalogueSkills(id, 1) };
  }
  return LEVELS[id]?.[level - 2] ?? null;
}

/** 某等級要顯示的圖：往下找最近一個有設定圖片的等級（Lv2 以上）；都沒有回傳 null，代表用 Lv1 原圖 */
export function levelArtOf(id: string, level: number): { cardArt?: string; portrait?: string } | null {
  for (let l = level; l >= 2; l--) {
    const d = LEVELS[id]?.[l - 2];
    if (d && (d.cardArt || d.portrait)) return { cardArt: d.cardArt, portrait: d.portrait };
  }
  return null;
}

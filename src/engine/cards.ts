import type { CardDef, Faction, Stats } from './types';

/**
 * 武將基本資料：名稱、陣營與 Lv1 四邊點數。stats 依序為 [上, 右, 下, 左]，範圍 1–10。
 * Lv1 點數取自 docs/allskills.md 同名最低卡牌 ID 的 Lv1 基礎值（_l）。
 * 公孫瓚不在參考表中，沿用專案原值。
 * 技能不在這裡設定：對戰與武將一覽都從 levels.ts 的 levelOf(id, level) 取得技能。
 */
const STARTER_CARDS: CardDef[] = [
  // ── 魏 ──
  { id: 'caocao', name: '曹操', faction: 'wei', stats: [5, 4, 6, 4] },
  { id: 'simayi', name: '司馬懿', faction: 'wei', stats: [4, 4, 4, 4] },
  { id: 'dianwei', name: '典韋', faction: 'wei', stats: [2, 4, 7, 7] },
  { id: 'xiahoudun', name: '夏侯惇', faction: 'wei', stats: [7, 7, 3, 4] },
  { id: 'guojia', name: '郭嘉', faction: 'wei', stats: [2, 2, 2, 2] },
  { id: 'zhangliao', name: '張遼', faction: 'wei', stats: [3, 3, 3, 3] },
  { id: 'xuchu', name: '許褚', faction: 'wei', stats: [7, 4, 3, 7] },
  { id: 'xunyu', name: '荀彧', faction: 'wei', stats: [4, 4, 4, 4] },
  { id: 'xiahouyuan', name: '夏侯淵', faction: 'wei', stats: [3, 7, 7, 3] },
  // ── 蜀 ──
  { id: 'liubei', name: '劉備', faction: 'shu', stats: [3, 6, 3, 6] },
  { id: 'guanyu', name: '關羽', faction: 'shu', stats: [8, 3, 4, 7] },
  { id: 'zhangfei', name: '張飛', faction: 'shu', stats: [8, 7, 4, 2] },
  { id: 'zhugeliang', name: '諸葛亮', faction: 'shu', stats: [4, 4, 4, 4] },
  { id: 'zhaoyun', name: '趙雲', faction: 'shu', stats: [6, 6, 6, 6] },
  { id: 'huangzhong', name: '黃忠', faction: 'shu', stats: [3, 4, 7, 7] },
  { id: 'machao', name: '馬超', faction: 'shu', stats: [3, 8, 3, 8] },
  { id: 'weiyan', name: '魏延', faction: 'shu', stats: [6, 6, 6, 6] },
  { id: 'pangtong', name: '龐統', faction: 'shu', stats: [4, 4, 4, 4] },
  // ── 吳 ──
  { id: 'sunquan', name: '孫權', faction: 'wu', stats: [5, 5, 5, 5] },
  { id: 'zhouyu', name: '周瑜', faction: 'wu', stats: [5, 5, 7, 7] },
  { id: 'lvmeng', name: '呂蒙', faction: 'wu', stats: [5, 5, 4, 5] },
  { id: 'ganning', name: '甘寧', faction: 'wu', stats: [7, 3, 7, 3] },
  { id: 'luxun', name: '陸遜', faction: 'wu', stats: [6, 6, 6, 6] },
  { id: 'huanggai', name: '黃蓋', faction: 'wu', stats: [5, 5, 6, 6] },
  { id: 'taishici', name: '太史慈', faction: 'wu', stats: [7, 7, 2, 5] },
  { id: 'sunshangxiang', name: '孫尚香', faction: 'wu', female: true, stats: [4, 3, 4, 3] },
  { id: 'lusu', name: '魯肅', faction: 'wu', stats: [2, 2, 2, 2] },
  // ── 群 ──
  { id: 'lvbu', name: '呂布', faction: 'qun', stats: [8, 7, 8, 2] },
  { id: 'diaochan', name: '貂蟬', faction: 'qun', female: true, stats: [1, 1, 1, 1] },
  { id: 'huatuo', name: '華佗', faction: 'qun', stats: [3, 3, 3, 3] },
  { id: 'dongzhuo', name: '董卓', faction: 'qun', stats: [3, 7, 3, 7] },
  { id: 'yuanshao', name: '袁紹', faction: 'qun', stats: [6, 5, 6, 5] },
  { id: 'zhangjiao', name: '張角', faction: 'qun', stats: [7, 3, 7, 3] },
  { id: 'yuanshu', name: '袁術', faction: 'qun', stats: [5, 6, 5, 6] },
  { id: 'gongsunzan', name: '公孫瓚', faction: 'qun', stats: [5, 5, 5, 4] },
  { id: 'menghuo', name: '孟獲', faction: 'qun', stats: [7, 7, 2, 3] },
];

function card(id: string, name: string, faction: Faction, stats: Stats, female = false): CardDef {
  return female ? { id, name, faction, female, stats } : { id, name, faction, stats };
}

// 擴充武將採 APK 非演義配置的最低可查等級，使用四邊 _l 基礎值。
// 關興和張苞只找到等級 5 的非演義配置；其餘 39 位採等級 1。
const ADDITIONAL_CARDS: CardDef[] = [
  card('jiaxu', '賈詡', 'wei', [4, 4, 4, 4]),
  card('caoren', '曹仁', 'wei', [6, 6, 6, 6]),
  card('yujin', '于禁', 'wei', [5, 5, 5, 5]),
  card('pangde', '龐德', 'wei', [7, 7, 4, 2]),
  card('dengai', '鄧艾', 'wei', [4, 4, 4, 4]),
  card('caopi', '曹丕', 'wei', [5, 4, 6, 4]),
  card('xuhuang', '徐晃', 'wei', [4, 4, 7, 8]),
  card('zhanghe', '張郃', 'wei', [5, 6, 5, 6]),
  card('xunyou', '荀攸', 'wei', [4, 5, 4, 4]),
  card('zhenji', '甄姬', 'wei', [1, 1, 1, 1], true),
  card('guanping', '關平', 'shu', [7, 3, 3, 7]),
  card('fazheng', '法正', 'shu', [4, 5, 4, 5]),
  card('masu', '馬謖', 'shu', [6, 5, 6, 5]),
  card('jiangwei', '姜維', 'shu', [5, 5, 5, 5]),
  card('xushu', '徐庶', 'shu', [4, 3, 4, 3]),
  card('guanxing', '關興', 'shu', [7, 4, 4, 8]),
  card('zhangbao', '張苞', 'shu', [8, 7, 4, 4]),
  card('liushan', '劉禪', 'shu', [2, 2, 2, 3]),
  card('madai', '馬岱', 'shu', [3, 7, 7, 3]),
  card('liaohua', '廖化', 'shu', [3, 4, 6, 7]),
  card('zhurong', '祝融', 'shu', [7, 3, 7, 2], true),
  card('huangyueying', '黃月英', 'shu', [1, 2, 1, 2], true),
  card('sunce', '孫策', 'wu', [2, 7, 7, 4]),
  card('chengpu', '程普', 'wu', [5, 7, 5, 7]),
  card('zhoutai', '周泰', 'wu', [8, 8, 8, 8]),
  card('panzhang', '潘璋', 'wu', [5, 4, 5, 5]),
  card('daqiao', '大喬', 'wu', [1, 1, 1, 1], true),
  card('xiaoqiao', '小喬', 'wu', [1, 1, 1, 1], true),
  card('sunjian', '孫堅', 'wu', [7, 7, 7, 7]),
  card('lingtong', '凌統', 'wu', [3, 3, 7, 7]),
  card('dingfeng', '丁奉', 'wu', [6, 7, 6, 7]),
  card('zhangzhao', '張昭', 'wu', [4, 4, 3, 4]),
  card('huaxiong', '華雄', 'qun', [5, 6, 6, 7]),
  card('gaoshun', '高順', 'qun', [7, 3, 7, 5]),
  card('chengong', '陳宮', 'qun', [5, 5, 4, 4]),
  card('yanliang', '顏良', 'qun', [3, 7, 7, 4]),
  card('wenchou', '文醜', 'qun', [7, 4, 3, 7]),
  card('zuoci', '左慈', 'qun', [3, 3, 3, 3]),
  card('zhangren', '張任', 'qun', [7, 7, 5, 5]),
  card('yuji', '於吉', 'qun', [3, 3, 3, 3]),
  card('caiwenji', '蔡文姬', 'qun', [1, 1, 1, 1], true),
];

const allCards = [...STARTER_CARDS, ...ADDITIONAL_CARDS];
export const CARDS = (['wei', 'shu', 'wu', 'qun'] as const)
  .flatMap((faction) => allCards.filter((card) => card.faction === faction));

/** 工事：只能由技能放上棋盤，不在可選武將中。faction 只是佔位，畫面會改標「械」 */
export const STRUCTURES: CardDef[] = [
  // 鐵蒺藜（原創補案）：四邊 2；敵牌放到相鄰格時，那張牌朝向鐵蒺藜的邊 -1
  { id: 'tiejili', name: '鐵蒺藜', faction: 'qun', stats: [2, 2, 2, 2], structure: 'tiejili' },
  // 拒馬（原創補案）：四邊 4，沒有其他效果
  { id: 'juma', name: '拒馬', faction: 'qun', stats: [4, 4, 4, 4], structure: 'juma' },
  // 刀車（原創補案）：四邊 3；持有者回合結束時，對相鄰敵牌比點一次
  { id: 'daoche', name: '刀車', faction: 'qun', stats: [3, 3, 3, 3], structure: 'daoche' },
];

/** 士兵：牌組湊不滿 8 張時用來補位，可放多張（舊名「家奴」，舊存檔的 id 'jianu' 會轉成 'soldier'） */
export const SOLDIER = 'soldier';

/**
 * NPC 單位：沒有技能、不屬於任何陣營、可放多張。
 * 士兵所有人都能用；其餘只出現在關卡的電腦牌組，讓關卡不會全是士兵。四邊依序為上、右、下、左。
 */
export const NPC_CARDS: CardDef[] = [
  { id: SOLDIER, name: '士兵', faction: 'none', stats: [2, 2, 2, 2], npc: true },
  { id: 'archer', name: '弓兵', faction: 'none', stats: [1, 4, 1, 4], npc: true },
  { id: 'swordsman', name: '刀兵', faction: 'none', stats: [4, 1, 4, 1], npc: true },
  { id: 'shieldman', name: '盾兵', faction: 'none', stats: [3, 3, 3, 3], npc: true },
  { id: 'muniu', name: '木牛', faction: 'none', stats: [2, 4, 2, 4], npc: true },
  { id: 'catapult', name: '投石車', faction: 'none', stats: [6, 2, 1, 2], npc: true },
  { id: 'warship', name: '戰船', faction: 'none', stats: [5, 2, 5, 2], npc: true },
];
/** 玩家牌組能放的 NPC：只有士兵 */
export const PLAYER_NPCS = NPC_CARDS.filter((c) => c.id === SOLDIER);

export const CARD_MAP: Record<string, CardDef> = Object.fromEntries([...CARDS, ...STRUCTURES, ...NPC_CARDS].map((c) => [c.id, c]));

export const FACTION_NAME: Record<Faction, string> = { wei: '魏', shu: '蜀', wu: '吳', qun: '群', none: '中' };


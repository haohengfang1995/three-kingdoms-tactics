import type { CardDef, Faction, SkillId, Stats } from './types';

/**
 * 武將資料 v2（取代 v1）。stats 依序為 [上, 右, 下, 左]，範圍 1–10。
 * 技能使用本專案的玩法。擴充武將的基礎數值另見下方說明。
 */
const STARTER_CARDS: CardDef[] = [
  // ── 魏 ──
  { id: 'caocao', name: '曹操', faction: 'wei', stats: [7, 5, 6, 3], skill: 'jianxiong', skillType: '戰後', skillName: '奸雄', skillDesc: '登場後每翻轉一張敵卡，自身各邊 +1。' },
  { id: 'simayi', name: '司馬懿', faction: 'wei', stats: [4, 6, 3, 5], skill: 'shenmou', skillType: '被動', skillName: '深謀', skillDesc: '位於角落時，各邊 +2。' },
  { id: 'dianwei', name: '典韋', faction: 'wei', stats: [5, 7, 3, 5], skill: 'huwei', skillType: '防守', skillName: '護衛', skillDesc: '與典韋相鄰的己方卡不會被翻轉（典韋自身除外）。' },
  { id: 'xiahoudun', name: '夏侯惇', faction: 'wei', stats: [7, 4, 6, 4], skill: 'ganglie', skillType: '被翻轉', skillName: '剛烈', skillDesc: '被翻轉時，攻擊者用來攻擊的那一邊永久 -2。' },
  { id: 'guojia', name: '郭嘉', faction: 'wei', stats: [4, 5, 6, 3], skill: 'yiji', skillType: '登場', skillName: '遺計', skillDesc: '登場時，對手下一張打出的卡各邊 -1。' },
  { id: 'zhangliao', name: '張遼', faction: 'wei', stats: [6, 5, 4, 6], skill: 'weizhen', skillType: '戰後', skillName: '威震', skillDesc: '登場時一次翻轉 2 張以上，對手所有手牌各邊 -1。' },
  { id: 'xuchu', name: '許褚', faction: 'wei', stats: [6, 6, 3, 4], skill: 'luoyi', skillType: '登場', skillName: '裸衣', skillDesc: '登場時，朝向敵卡的邊 +2，朝向空格或棋盤邊緣的邊 -1。' },
  { id: 'xunyu', name: '荀彧', faction: 'wei', stats: [3, 5, 5, 4], skill: 'wangzuo', skillType: '回合結束', skillName: '王佐', skillDesc: '己方每回合結束時，相鄰己方卡中總點數最低的一張各邊 +1。' },
  { id: 'xiahouyuan', name: '夏侯淵', faction: 'wei', stats: [4, 6, 6, 3], skill: 'shensu', skillType: '攻擊', skillName: '神速', skillDesc: '登場當下比點時，各邊 +1。' },
  // ── 蜀 ──
  { id: 'liubei', name: '劉備', faction: 'shu', stats: [5, 5, 5, 5], skill: 'rende', skillType: '防守', skillName: '仁德', skillDesc: '相鄰的己方卡被攻擊時，防守點數 +1。' },
  { id: 'guanyu', name: '關羽', faction: 'shu', stats: [8, 3, 6, 4], skill: 'wusheng', skillType: '攻擊', skillName: '武聖', skillDesc: '攻擊時，點數相同也能翻轉。' },
  { id: 'zhangfei', name: '張飛', faction: 'shu', stats: [6, 7, 3, 5], skill: 'paoxiao', skillType: '攻擊', skillName: '咆哮', skillDesc: '被張飛翻轉的卡會立刻再攻擊相鄰敵卡（連鎖）。' },
  { id: 'zhugeliang', name: '諸葛亮', faction: 'shu', stats: [5, 4, 6, 4], skill: 'kongcheng', skillType: '防守', skillName: '空城', skillDesc: '登場後，直到你的下一回合前不會被翻轉。' },
  { id: 'zhaoyun', name: '趙雲', faction: 'shu', stats: [6, 6, 4, 5], skill: 'longdan', skillType: '攻擊', skillName: '龍膽', skillDesc: '也能攻擊斜角的敵卡（雙方各取朝向的兩邊中較小值比較）。' },
  { id: 'huangzhong', name: '黃忠', faction: 'shu', stats: [5, 6, 4, 5], skill: 'liegong', skillType: '攻擊', skillName: '烈弓', skillDesc: '也能攻擊同一直線、中間隔一個空格的敵卡。' },
  { id: 'machao', name: '馬超', faction: 'shu', stats: [5, 6, 4, 5], skill: 'tieqi', skillType: '被動', skillName: '鐵騎', skillDesc: '位於四邊中間格（非角落、非中央）時，各邊 +2。' },
  { id: 'weiyan', name: '魏延', faction: 'shu', stats: [7, 6, 5, 4], skill: 'fangu', skillType: '被翻轉', skillName: '反骨', skillDesc: '第一次被翻轉時，翻轉它的卡也會翻到魏延原本的陣營。' },
  { id: 'pangtong', name: '龐統', faction: 'shu', stats: [4, 5, 4, 6], skill: 'lianhuan', skillType: '登場', skillName: '連環', skillDesc: '登場時，若相鄰敵卡有 2 張以上，它們各邊 -1。' },
  // ── 吳 ──
  { id: 'sunquan', name: '孫權', faction: 'wu', stats: [5, 5, 4, 5], skill: 'zuoduan', skillType: '被動', skillName: '坐斷', skillDesc: '場上每有一張其他己方吳將，各邊 +1。' },
  { id: 'zhouyu', name: '周瑜', faction: 'wu', stats: [6, 5, 4, 6], skill: 'huogong', skillType: '登場', skillName: '火攻', skillDesc: '登場時，相鄰敵卡朝向周瑜的那一邊 -2。' },
  { id: 'lvmeng', name: '呂蒙', faction: 'wu', stats: [5, 6, 5, 4], skill: 'baiyi', skillType: '攻擊', skillName: '白衣', skillDesc: '攻擊時無視對方所有防禦類技能與加成。' },
  { id: 'ganning', name: '甘寧', faction: 'wu', stats: [7, 3, 5, 5], skill: 'jieying', skillType: '登場', skillName: '劫營', skillDesc: '登場時，對手手牌中總點數最高的卡各邊 -1。' },
  { id: 'luxun', name: '陸遜', faction: 'wu', stats: [4, 5, 6, 5], skill: 'lianying', skillType: '登場', skillName: '連營', skillDesc: '登場時，同一橫排與直排的敵卡各邊 -1。' },
  { id: 'huanggai', name: '黃蓋', faction: 'wu', stats: [6, 5, 5, 5], skill: 'kurou', skillType: '登場', skillName: '苦肉', skillDesc: '登場時自身各邊 -1，己方所有手牌各邊 +1。' },
  { id: 'taishici', name: '太史慈', faction: 'wu', stats: [5, 5, 5, 4], skill: 'hanzhan', skillType: '回合結束', skillName: '酣戰', skillDesc: '己方每回合結束時，若有相鄰敵卡，自身各邊 +1。' },
  { id: 'sunshangxiang', name: '孫尚香', faction: 'wu', stats: [4, 6, 4, 5], skill: 'jieyin', skillType: '被動', skillName: '結姻', skillDesc: '每有一張相鄰己方卡，各邊 +1（最多 +2）。' },
  { id: 'lusu', name: '魯肅', faction: 'wu', stats: [4, 5, 5, 4], skill: 'dimeng', skillType: '登場', skillName: '締盟', skillDesc: '登場時，相鄰的己方非吳將各邊 +1。' },
  // ── 群 ──
  { id: 'lvbu', name: '呂布', faction: 'qun', stats: [8, 6, 5, 4], skill: 'wushuang', skillType: '防守', skillName: '無雙', skillDesc: '防守時，對方點數需比呂布高 2 以上才能翻轉。' },
  { id: 'diaochan', name: '貂蟬', faction: 'qun', stats: [3, 6, 4, 5], skill: 'biyue', skillType: '攻擊', skillName: '閉月', skillDesc: '攻擊時，對方的防守點數 -2。' },
  { id: 'huatuo', name: '華佗', faction: 'qun', stats: [3, 4, 5, 5], skill: 'qingnang', skillType: '登場', skillName: '青囊', skillDesc: '登場時，相鄰己方卡各邊 +1。' },
  { id: 'dongzhuo', name: '董卓', faction: 'qun', stats: [6, 4, 5, 3], skill: 'baonue', skillType: '登場', skillName: '暴虐', skillDesc: '登場時，相鄰己方卡各邊 -1，自身各邊 +2。' },
  { id: 'yuanshao', name: '袁紹', faction: 'qun', stats: [5, 5, 4, 4], skill: 'sishi', skillType: '登場', skillName: '四世', skillDesc: '登場時，若己方場上卡數少於對手，自身各邊 +2。' },
  { id: 'zhangjiao', name: '張角', faction: 'qun', stats: [4, 4, 5, 5], skill: 'leigong', skillType: '回合結束', skillName: '雷公', skillDesc: '己方每回合結束時，場上總點數最高的敵卡各邊 -1。' },
  { id: 'yuanshu', name: '袁術', faction: 'qun', stats: [5, 5, 5, 5], skill: 'weidi', skillType: '登場', skillName: '偽帝', skillDesc: '登場時自身各邊 +2，但對手下一張打出的卡各邊 +1。' },
  { id: 'gongsunzan', name: '公孫瓚', faction: 'qun', stats: [5, 5, 5, 4], skill: 'baima', skillType: '被動', skillName: '白馬', skillDesc: '同一橫排每有一張其他己方卡，各邊 +1。' },
  { id: 'menghuo', name: '孟獲', faction: 'qun', stats: [6, 5, 6, 5], skill: 'qiqin', skillType: '被翻轉', skillName: '七擒', skillDesc: '每被翻轉一次，各邊 +1（最多 +3）。' },
];

const skills = new Map(STARTER_CARDS.map(({ skill, skillType, skillName, skillDesc }) => [
  skill, { skill, skillType, skillName, skillDesc },
] as const));

function recruit(id: string, name: string, faction: Faction, stats: Stats, skill: SkillId): CardDef {
  const profile = skills.get(skill);
  if (!profile) throw new Error(`Unknown skill: ${skill}`);
  return { id, name, faction, stats, ...profile };
}

// 擴充武將採 APK 非演義配置的最低可查等級，使用四邊 _l 基礎值。
// 關興和張苞只找到等級 5 的非演義配置；其餘 39 位採等級 1。
const ADDITIONAL_CARDS: CardDef[] = [
  recruit('jiaxu', '賈詡', 'wei', [4, 4, 4, 4], 'yiji'),
  recruit('caoren', '曹仁', 'wei', [6, 6, 6, 6], 'rende'),
  recruit('yujin', '于禁', 'wei', [5, 5, 5, 5], 'wushuang'),
  recruit('pangde', '龐德', 'wei', [7, 7, 4, 2], 'luoyi'),
  recruit('dengai', '鄧艾', 'wei', [4, 4, 4, 4], 'tieqi'),
  recruit('caopi', '曹丕', 'wei', [5, 4, 6, 4], 'sishi'),
  recruit('xuhuang', '徐晃', 'wei', [4, 4, 7, 8], 'baima'),
  recruit('zhanghe', '張郃', 'wei', [5, 6, 5, 6], 'shensu'),
  recruit('xunyou', '荀攸', 'wei', [4, 5, 4, 4], 'wangzuo'),
  recruit('zhenji', '甄姬', 'wei', [1, 1, 1, 1], 'jieyin'),
  recruit('guanping', '關平', 'shu', [7, 3, 3, 7], 'wusheng'),
  recruit('fazheng', '法正', 'shu', [4, 5, 4, 5], 'jieying'),
  recruit('masu', '馬謖', 'shu', [6, 5, 6, 5], 'shenmou'),
  recruit('jiangwei', '姜維', 'shu', [5, 5, 5, 5], 'baiyi'),
  recruit('xushu', '徐庶', 'shu', [4, 3, 4, 3], 'lianhuan'),
  recruit('guanxing', '關興', 'shu', [7, 4, 4, 8], 'shensu'),
  recruit('zhangbao', '張苞', 'shu', [8, 7, 4, 4], 'sishi'),
  recruit('liushan', '劉禪', 'shu', [2, 2, 2, 3], 'kongcheng'),
  recruit('madai', '馬岱', 'shu', [3, 7, 7, 3], 'tieqi'),
  recruit('liaohua', '廖化', 'shu', [3, 4, 6, 7], 'hanzhan'),
  recruit('zhurong', '祝融', 'shu', [7, 3, 7, 2], 'liegong'),
  recruit('huangyueying', '黃月英', 'shu', [1, 2, 1, 2], 'qingnang'),
  recruit('sunce', '孫策', 'wu', [2, 7, 7, 4], 'shensu'),
  recruit('chengpu', '程普', 'wu', [5, 7, 5, 7], 'rende'),
  recruit('zhoutai', '周泰', 'wu', [8, 8, 8, 8], 'qiqin'),
  recruit('panzhang', '潘璋', 'wu', [5, 4, 5, 5], 'jieying'),
  recruit('daqiao', '大喬', 'wu', [1, 1, 1, 1], 'wangzuo'),
  recruit('xiaoqiao', '小喬', 'wu', [1, 1, 1, 1], 'qingnang'),
  recruit('sunjian', '孫堅', 'wu', [7, 7, 7, 7], 'wusheng'),
  recruit('lingtong', '凌統', 'wu', [3, 3, 7, 7], 'longdan'),
  recruit('dingfeng', '丁奉', 'wu', [6, 7, 6, 7], 'liegong'),
  recruit('zhangzhao', '張昭', 'wu', [4, 4, 3, 4], 'dimeng'),
  recruit('huaxiong', '華雄', 'qun', [5, 6, 6, 7], 'baonue'),
  recruit('gaoshun', '高順', 'qun', [7, 3, 7, 5], 'baima'),
  recruit('chengong', '陳宮', 'qun', [5, 5, 4, 4], 'yiji'),
  recruit('yanliang', '顏良', 'qun', [3, 7, 7, 4], 'luoyi'),
  recruit('wenchou', '文醜', 'qun', [7, 4, 3, 7], 'ganglie'),
  recruit('zuoci', '左慈', 'qun', [3, 3, 3, 3], 'kongcheng'),
  recruit('zhangren', '張任', 'qun', [7, 7, 5, 5], 'liegong'),
  recruit('yuji', '於吉', 'qun', [3, 3, 3, 3], 'shenmou'),
  recruit('caiwenji', '蔡文姬', 'qun', [1, 1, 1, 1], 'qingnang'),
];

const allCards = [...STARTER_CARDS, ...ADDITIONAL_CARDS];
export const CARDS = (['wei', 'shu', 'wu', 'qun'] as const)
  .flatMap((faction) => allCards.filter((card) => card.faction === faction));

export const CARD_MAP: Record<string, CardDef> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export const FACTION_NAME: Record<Faction, string> = { wei: '魏', shu: '蜀', wu: '吳', qun: '群' };


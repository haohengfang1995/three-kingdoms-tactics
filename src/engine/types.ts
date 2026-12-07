/** 方向：0=上 1=右 2=下 3=左 */
export type Side = 0 | 1 | 2 | 3;
export type Player = 0 | 1;
export type Faction = 'wei' | 'shu' | 'wu' | 'qun';
export type Stats = [number, number, number, number];

export type SkillId =
  // ── 魏 ──
  | 'jianxiong' // 曹操
  | 'shenmou' // 司馬懿
  | 'huwei' // 典韋
  | 'ganglie' // 夏侯惇
  | 'yiji' // 郭嘉
  | 'weizhen' // 張遼
  | 'luoyi' // 許褚
  | 'wangzuo' // 荀彧
  | 'shensu' // 夏侯淵
  // ── 蜀 ──
  | 'rende' // 劉備
  | 'wusheng' // 關羽
  | 'paoxiao' // 張飛
  | 'kongcheng' // 諸葛亮
  | 'longdan' // 趙雲
  | 'liegong' // 黃忠
  | 'tieqi' // 馬超
  | 'fangu' // 魏延
  | 'lianhuan' // 龐統
  // ── 吳 ──
  | 'zuoduan' // 孫權
  | 'huogong' // 周瑜
  | 'baiyi' // 呂蒙
  | 'jieying' // 甘寧
  | 'lianying' // 陸遜
  | 'kurou' // 黃蓋
  | 'hanzhan' // 太史慈
  | 'jieyin' // 孫尚香
  | 'dimeng' // 魯肅
  // ── 群 ──
  | 'wushuang' // 呂布
  | 'biyue' // 貂蟬
  | 'qingnang' // 華佗
  | 'baonue' // 董卓
  | 'sishi' // 袁紹
  | 'leigong' // 張角
  | 'weidi' // 袁術
  | 'baima' // 公孫瓚
  | 'qiqin'; // 孟獲

/** 技能類型，用於畫面顯示與文件分類 */
export type SkillType = '登場' | '攻擊' | '防守' | '被動' | '戰後' | '回合結束' | '被翻轉';

export interface CardDef {
  id: string;
  name: string;
  faction: Faction;
  /** 上、右、下、左 */
  stats: Stats;
  skill: SkillId;
  skillType: SkillType;
  skillName: string;
  skillDesc: string;
}

export interface CardInstance {
  uid: number;
  defId: string;
  owner: Player;
  /** 技能造成的永久增減 */
  mods: Stats;
  /** 放上棋盤時的回合數（諸葛亮用） */
  placedAt: number;
  /** 被翻轉過的次數（魏延、孟獲用） */
  flipped: number;
}

export interface GameState {
  board: (CardInstance | null)[];
  hands: [CardInstance[], CardInstance[]];
  turn: Player;
  /** 已下的步數 */
  turnNo: number;
  /** 該玩家下一張出的卡各邊增減（郭嘉 -1、袁術 +1） */
  pendingMod: [number, number];
  finished: boolean;
}

export type GameEvent =
  | { type: 'place'; player: Player; cell: number; uid: number }
  | { type: 'flip'; cell: number; by: number; combo: boolean }
  | { type: 'skill'; uid: number; text: string }
  | { type: 'blocked'; cell: number; by: number; reason: string };

export interface Move {
  handIndex: number;
  cell: number;
}

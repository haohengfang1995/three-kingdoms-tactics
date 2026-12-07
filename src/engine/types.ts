/** 方向：0=上 1=右 2=下 3=左 */
export type Side = 0 | 1 | 2 | 3;
export type Player = 0 | 1;
export type Faction = 'wei' | 'shu' | 'wu' | 'qun';
export type Stats = [number, number, number, number];

/** 技能類型，用於畫面顯示與文件分類 */
export type SkillType = '登場' | '攻擊' | '防守' | '被動' | '戰後' | '回合結束' | '被翻轉';

export interface CardDef {
  id: string;
  name: string;
  faction: Faction;
  /** Lv1 的上、右、下、左；其他等級見 levels.ts */
  stats: Stats;
}

export interface CardInstance {
  uid: number;
  defId: string;
  /** 等級 1–5，決定點數與技能（levelOf） */
  level: number;
  owner: Player;
  /** 牌組原本的持有者 */
  origin: Player;
  /** 技能造成的永久增減 */
  mods: Stats;
  /** 放上棋盤時的步數；-1 表示還沒上場 */
  placedAt: number;
  /** 被翻轉過的次數 */
  flipped: number;
  /** 技能的個別紀錄，例如「每回合一次」是否已用、首次觸發是否已過 */
  marks: Record<string, number>;
}

/** 玩家層級的待生效效果 */
export interface PlayerEffects {
  /** 這名玩家下一張打出的牌會倒戈給對手（孫尚香【結姻】） */
  nextCardDefects: boolean;
}

export interface GameState {
  board: (CardInstance | null)[];
  hands: [CardInstance[], CardInstance[]];
  turn: Player;
  /** 已下的步數 */
  turnNo: number;
  /** 雙方的玩家層級效果 */
  effects: [PlayerEffects, PlayerEffects];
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

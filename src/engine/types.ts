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
  /** 身上的狀態（幕僚、業炎等） */
  statuses: Status[];
}

/**
 * 狀態種類：
 *   muliao  幕僚：有相鄰友軍時擋一次翻面
 *   mulian  幕簾：有相鄰友軍就能擋翻面
 *   jushou  據守：抵抗翻面直到到期
 *   hongyan 紅顏：抵抗 n 次翻面
 *   jinshui 浸水：技能失效，身上的抵抗翻面狀態不能發動（原創補案）
 *   yeyan   業炎：四邊 -n，持有者每個回合開始回復 1 點
 *   chain   連鎖：被翻面後嘗試進攻一次
 *   silence 技能失效（翻面後仍保留）
 *   noattack 不能攻擊
 */
export type StatusKind = 'muliao' | 'mulian' | 'jushou' | 'hongyan' | 'jinshui' | 'yeyan' | 'chain' | 'silence' | 'noattack';

export interface Status {
  kind: StatusKind;
  /** 層數或剩餘次數 */
  n: number;
  /** 到期時機：player 的下一個回合開始（start）或回合結束（end）；省略表示不會自然到期 */
  until?: { player: Player; phase: 'start' | 'end' };
}

/** 玩家層級的待生效效果 */
export interface PlayerEffects {
  /** 這名玩家下一張打出的牌會倒戈給對手（孫尚香【結姻】） */
  nextCardDefects: boolean;
  /** 這名玩家下一張打出的牌技能失效到回合結束；值為施放者 uid，0 表示沒有（于禁【禁聲】） */
  silenceNextBy: number;
  /** 這名玩家下一張牌若放在施放者旁邊，到回合結束不能攻擊；值為施放者 uid（魯肅【締約】） */
  noAttackNearBy: number;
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

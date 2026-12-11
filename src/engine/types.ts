/** 方向：0=上 1=右 2=下 3=左 */
export type Side = 0 | 1 | 2 | 3;
export type Player = 0 | 1;
/** none：不屬於任何陣營（士兵） */
export type Faction = 'wei' | 'shu' | 'wu' | 'qun' | 'none';
export type Stats = [number, number, number, number];

export interface CardDef {
  id: string;
  name: string;
  faction: Faction;
  /** 女性武將（離心等技能會判斷） */
  female?: boolean;
  /**
   * 工事（鐵蒺藜等器械）：由技能放上棋盤，佔格、有持有者、可被比點翻面換邊，
   * 但不是武將：不計分、不會主動比點，也不能編進牌組。值為工事自帶的效果 ID（見 skills/passive.ts）。
   */
  structure?: string;
  /** NPC 武將（士兵）：沒有技能、不能升級或突破，牌組可放多張，不在收藏中 */
  npc?: boolean;
  /** Lv1 的上、右、下、左；其他等級見 levels.ts */
  stats: Stats;
}

/** 牌組中的一張：只寫 id 時為 Lv1、沒有突破調整 */
export type DeckEntry = string | { id: string; level?: number; tune?: Stats };

export interface CardInstance {
  uid: number;
  defId: string;
  /** 等級 1–5，決定點數與技能（levelOf） */
  level: number;
  /** 突破的四邊調整量（上、右、下、左），加在等級基礎值上 */
  tune?: Stats;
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
  /** 召喚出來的分身：翻面前會消失 */
  token?: boolean;
  /** 看得到這張手牌或牌庫牌的玩家（占星、觀星）；持有者自己的手牌一律看得到 */
  seenBy?: Player[];
  /** 玩家視角中看不到內容的牌（對手手牌、牌庫）；defId 為空字串 */
  hidden?: boolean;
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
 *   fangshu 方術：抵消接下來 n 次扣點（原創補案）
 *   buff    暫時加點：四邊 +n，到期移除（整軍令、留衛）
 *   huwei   護衛：相鄰友軍遭翻轉時嘗試反攻把它翻回，僅一次
 *   hujia   護駕：相鄰友軍倒戈時嘗試攻回來，每回合最多一次
 */
export type StatusKind =
  | 'muliao' | 'mulian' | 'jushou' | 'hongyan' | 'jinshui' | 'yeyan' | 'chain' | 'silence' | 'noattack' | 'fangshu' | 'buff'
  | 'huwei' | 'hujia';

export interface Status {
  kind: StatusKind;
  /** 層數或剩餘次數 */
  n: number;
  /**
   * 到期時機：player 的回合開始（start）或回合結束（end）第 count 次出現時（預設 1）；
   * 省略表示不會自然到期
   */
  until?: { player: Player; phase: 'start' | 'end'; count?: number };
  /** 給予這個狀態的單位 uid；那張牌倒戈或離場時狀態解除（整帆系列） */
  source?: number;
}

/** 玩家層級的待生效效果 */
export interface PlayerEffects {
  /** 這名玩家下一張打出的牌會倒戈給對手（孫尚香【結姻】） */
  nextCardDefects: boolean;
  /** 這名玩家下一張打出的牌技能失效到回合結束；值為施放者 uid，0 表示沒有（于禁【禁聲】） */
  silenceNextBy: number;
  /** silenceNextBy 的技能失效是永久的（于禁【禁言】），否則到回合結束 */
  silenceNextForever: boolean;
  /** 這名玩家下一張牌若放在施放者旁邊，到回合結束不能攻擊；值為施放者 uid（魯肅【締約】） */
  noAttackNearBy: number;
  /** 這名玩家下一張打出的牌四邊各加這個值（蔡文姬離殤給的悲憤，原創補案） */
  nextCardBonus: number;
  /** 這名玩家上一張打出的牌（甄姬【洛水】）；0 表示還沒出過牌 */
  lastPlayedUid: number;
  /** 這名玩家最近一次有牌被翻走的步數 + 1（雪恨、安樂）；0 表示還沒有 */
  lostAt: number;
  /** 這名玩家下一張牌不論放哪，到回合結束都不能攻擊；值為施放者 uid（魯肅【締盟】） */
  noAttackNextBy: number;
  /** 這名玩家下一張牌必須盡量放在施放者旁邊；值為施放者 uid（張飛【嘲諷】） */
  tauntBy: number;
  /** 這名玩家這一步結束後再出一次牌（甄姬【洛神】） */
  extraTurn: boolean;
  /** 陣營加成已經發動過（每局一次，見 factions.ts） */
  bonusUsed: boolean;
}

/** 一次比點翻轉的實際內容，給戰報說明原因 */
export interface FlipCompare {
  atkSide: Side;
  defSide: Side;
  atk: number;
  def: number;
  /** 改變了這次比點的技能（點破、持平等）與效果說明 */
  skills: { name: string; desc: string }[];
  /** 不是「點數大者勝」的特殊勝負：lower 較低者勝（謙遜）、always 被攻擊必翻（抖M、詐降）、skillless 集智 */
  rule?: 'lower' | 'always' | 'skillless';
}

export interface GameState {
  board: (CardInstance | null)[];
  hands: [CardInstance[], CardInstance[]];
  /** 牌庫：開局發完手牌剩下的牌，順序不公開，只能靠技能抽 */
  piles: [CardInstance[], CardInstance[]];
  /** 雙方的牌組名單（公開） */
  decklists: [string[], string[]];
  turn: Player;
  /** 已下的步數 */
  turnNo: number;
  /** 雙方的玩家層級效果 */
  effects: [PlayerEffects, PlayerEffects];
  /** 亂數狀態（帶種子，讓對局可重播） */
  rng: number;
  finished: boolean;
}

export type GameEvent =
  /** 對局到了步數上限（engine.ts 的 MAX_TURNS），照當下盤面結束計分 */
  | { type: 'turnLimit'; limit: number }
  | { type: 'place'; player: Player; cell: number; uid: number }
  | {
      type: 'flip'; cell: number; by: number; combo: boolean; /** 翻給哪一方 */ to: Player;
      /** 比點造成的翻轉：實際比較的邊與點數（經過技能修正後），以及影響這次比點的技能名稱 */
      cmp?: FlipCompare;
      /** 翻面當下被翻的牌與進攻方的牌名（同一步之後可能離場或換成別的牌，戰報不能事後查） */
      name: string; byName?: string;
      /** 進攻的牌不屬於拿到牌的一方時（離間迫使敵軍打自己人），進攻那張牌的持有方 */
      byOwner?: Player;
    }
  | {
      type: 'skill'; uid: number; text: string;
      /** 事件發生當下這張牌屬於哪一方；同一步之後可能又被翻走，戰報要用這個值，不能事後查 */
      owner: Player;
      /** 陣營加成等玩家層級的效果：發動的玩家 */
      player?: Player;
    }
  | {
      type: 'blocked'; cell: number; by: number; reason: string;
      /** 擋下時這張牌的持有方與牌名（之後可能被翻走，或像犬子那樣換成別的牌） */
      owner: Player; name: string;
    }
  | {
      /**
       * 進攻比點沒贏，而且需要讓玩家看到結果：被迫進攻友軍（離間、離心），或護衛、護駕反攻失敗。
       * 記下雙方牌名、持有方與比點，讓戰報寫出「誰打誰、輸在哪」
       */
      type: 'miss'; cell: number; by: number;
      /** 進攻方的持有方；targetOwner 是被進攻那張牌的持有方，省略時與 owner 相同（被迫進攻自己的友軍） */
      owner: Player; targetOwner?: Player; name: string; byName: string;
      atkSide: Side; defSide: Side; atk: number; def: number;
      /** 點數較低者勝（謙遜） */
      lower?: boolean;
    }
  | { type: 'leave'; cell: number; uid: number; name: string; clone?: CloneVanish }
  | { type: 'summon'; cell: number; uid: number; name: string }
  | { type: 'draw'; player: Player; count: number }
  | { type: 'discard'; player: Player; count: number }
  | { type: 'move'; from: number; to: number; uid: number };

/** 分身將被翻面而消失：記下誰進攻、比點內容，讓戰報寫出原因 */
export interface CloneVanish {
  /** 分身的持有方 */
  owner: Player;
  byName?: string;
  byOwner?: Player;
  /** 比點翻面時才有 */
  cmp?: FlipCompare;
}

export interface Move {
  handIndex: number;
  cell: number;
}

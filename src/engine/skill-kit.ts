import { CARD_MAP } from './cards';
import { adjacentCells, other, SIDES } from './board';
import type { CardInstance, Faction, GameState, Player, Side, Stats, Status, StatusKind } from './types';

/* 技能共用的型別與小工具：skills/ 下的分類檔與 factories.ts 都從這裡取用。 */

/** 一次比點的資料 */
export interface Attack {
  from: number;
  target: number;
  /** 攻擊者用來比點的邊 */
  atkSide: Side;
  /** 防守者被比的邊 */
  defSide: Side;
  atk: number;
  def: number;
  /** 攻擊者是不是當步登場的牌 */
  entering: boolean;
  /** 目標與攻擊者相鄰（箭矢隔空攻擊時為 false） */
  adjacent: boolean;
}

/** 引擎提供給技能的操作 */
export interface SkillContext {
  readonly s: GameState;
  /** 場上某格某邊的實際點數 */
  stat(cell: number, side: Side): number;
  /** 場上某格四邊總和 */
  total(cell: number): number;
  /** 這張牌在目前等級、未經增減的四邊點數 */
  base(card: CardInstance): Stats;
  /** 手牌某張卡某邊的點數 */
  handSide(card: CardInstance, side: Side): number;
  /** 手牌某張卡的四邊總和 */
  handTotal(card: CardInstance): number;
  /** 調整點數（經過天香、國色等光環），sides 省略表示四邊 */
  adjust(card: CardInstance, delta: number, sides?: readonly Side[]): void;
  /** 把某格的牌翻給 to；attack 為 true 表示比點造成的翻面（會被抵抗翻面的狀態擋下）。回傳是否翻成功 */
  flip(cell: number, to: Player, by: number, opts?: { attack?: boolean }): boolean;
  /** 給予狀態；同種狀態取較大的層數。回傳是否成功（業炎可能被天香擋下） */
  addStatus(card: CardInstance, status: Status): boolean;
  hasStatus(card: CardInstance, kind: StatusKind): boolean;
  /** 某格的牌現在被比點翻面時，會不會被抵抗翻面的狀態（據守、幕簾、幕僚、紅顏）擋下；只檢查，不消耗次數 */
  shielded(cell: number): boolean;
  /** 帶種子的亂數：0～n-1 */
  random(n: number): number;
  /** 隨機挑一個；空陣列回傳 undefined */
  pick<T>(items: readonly T[]): T | undefined;
  /** 讓某格的牌離場（不回手牌、不計分） */
  leave(cell: number): void;
  /** 把某玩家的一張手牌移出遊戲 */
  discard(player: Player, card: CardInstance): void;
  /** 在空格召喚一張牌；token 為 true 時是分身 */
  summon(cell: number, defId: string, owner: Player, level: number, token: boolean): CardInstance | null;
  /** 把牌變成另一名武將（重設增減與狀態）；heir 為 true 表示由犬子換將，換完會發動新武將的 onHeir */
  transform(card: CardInstance, defId: string, level: number, opts?: { heir?: boolean }): void;
  /** 從牌庫抽牌，手牌滿了就停；filter 指定只抽符合的牌。回傳抽到的張數 */
  draw(player: Player, n: number, filter?: (card: CardInstance) => boolean): number;
  /** 同 draw，但回傳實際抽到的牌（抽牌會觸發其他技能，例如典論棄牌，所以不能用手牌最後一張去猜） */
  drawCards(player: Player, n: number, filter?: (card: CardInstance) => boolean): CardInstance[];
  /** player 現在抽不到牌的原因（禁宵等技能、手牌已滿、牌庫空了），給戰報用；抽得到時回傳 null */
  noDrawReason(player: Player): string | null;
  /** 把場上的牌移到空格並重新入場（登場技能與登場比點）；to 等於 from 時原地重新入場。回傳翻轉的格子 */
  reenter(from: number, to: number): number[];
  /** 把場上的牌移到空格；嚴整在場或目標有牌時失敗 */
  move(from: number, to: number): boolean;
  /** 目前能不能移動或換位（嚴整在場時不能） */
  canMove(): boolean;
  /** 兩張場上的牌互換位置；嚴整在場時失敗 */
  swap(a: number, b: number): boolean;
  /** 把場上的牌收回某玩家手中（重設增減與狀態） */
  returnToHand(cell: number, player: Player): void;
  /**
   * 讓某格的牌發動攻擊，only 指定時只攻擊那一格；forcedTo 指定時改為攻擊自己的友軍並把它們翻給 forcedTo；
   * reach 指定時改用這個攻擊範圍。回傳被翻轉的格子
   */
  /** reportMiss：比點沒贏時也寫進戰報（反攻類技能用，讓玩家看到失敗的原因） */
  attack(cell: number, opts?: { only?: number; forcedTo?: Player; reach?: 'arrow'; reportMiss?: boolean }): number[];
  /** 記錄技能發動訊息 */
  say(card: CardInstance, skillId: string, text: string): void;
}

export interface SkillHandler {
  /** 預設的技能名稱；畫面顯示仍以 levels.ts 的名稱為準 */
  name: string;
  /** 登場，比點之前。回傳 'skipAttack' 表示這張牌不進行登場比點 */
  onEnter?(ctx: SkillContext, cell: number): void | 'skipAttack';
  /** 其他牌放上棋盤後、該牌登場技能之前。回傳 true 表示攔截：該牌不發動登場技能也不比點 */
  onOtherEnter?(ctx: SkillContext, cell: number, entered: number): boolean | void;
  /** 對手的回合開始，對手出牌之前 */
  onOpponentTurnStart?(ctx: SkillContext, cell: number): void;
  /** 持有者的回合開始，出牌之前 */
  onTurnStart?(ctx: SkillContext, cell: number): void;
  /** 持有者的回合結束 */
  onTurnEnd?(ctx: SkillContext, cell: number): void;
  /** 改變比點：攻擊方 */
  modifyAttack?(ctx: SkillContext, a: Attack): void;
  /** 改變比點：防守方（每次被攻擊都會呼叫） */
  modifyDefense?(ctx: SkillContext, a: Attack): void;
  /** 比點時較低的一邊獲勝（攻防任一方有此技能即適用） */
  lowerWins?: boolean;
  /** 被攻擊時不論點數都會翻面 */
  alwaysFlipped?: boolean;
  /** 攻擊範圍：arrow 穿過空格打第一張牌（箭矢），line 打同一直線上任何牌（雷擊） */
  reach?: 'arrow' | 'arrowThrough' | 'line' | 'pierce';
  /** 集智：持有方在場時，沒有技能的敵牌可被己方任意攻擊翻面 */
  skilllessFall?: boolean;
  /** 在場時阻止某張牌取得某種狀態（禁酒、馭獸） */
  blocksStatus?(holder: CardInstance, target: CardInstance, kind: StatusKind): boolean;
  /** 對手的回合結束，對手的回合結束技能之後 */
  onOpponentTurnEnd?(ctx: SkillContext, cell: number): void;
  /** 從贏得了的目標中只隨機翻一張（雷擊） */
  pickOne?: boolean;
  /** 鎖定技：技能失效時仍會發動 */
  locked?: boolean;
  /** 由犬子換將成這名武將之後（繼刃、繼矛）。雙雄、妖惑等其他換將不會發動 */
  onHeir?(ctx: SkillContext, cell: number): void;
  /** 將被比點翻面時。回傳原因字串表示擋下（可在這裡讓自己離場或換將） */
  beforeFlipped?(ctx: SkillContext, cell: number, by: number): string | null;
  /** 被攻擊時、比點之前。回傳 true 表示改由防守方反翻攻擊者，這次比點取消 */
  interceptAttack?(ctx: SkillContext, cell: number, a: Attack): boolean;
  /** 這張牌主動比點之後（戰後）。flipped 為這次翻轉的格子，sides 為成功翻轉時用到的邊，targets 為這次比點的所有目標 */
  afterAttack?(ctx: SkillContext, cell: number, flipped: number[], sides: Side[], entering: boolean, targets: number[]): void;
  /** 自己被翻面之後。prevOwner 為翻面前的持有者，by 為造成翻面的格子 */
  onFlipped?(ctx: SkillContext, cell: number, prevOwner: Player, by: number): void;
  /** 被攻擊、比點後仍未被翻面時 */
  onAttacked?(ctx: SkillContext, cell: number, from: number): void;
  /** 被攻擊時不論點數都會翻面的條件版（詐降） */
  losesTo?(ctx: SkillContext, cell: number, a: Attack): boolean;
  /** 任何一名己方單位（不限相鄰）主動比點並翻轉其他牌之後 */
  onFriendlyFlips?(ctx: SkillContext, cell: number, allyCell: number): void;
  /** 有玩家從牌庫抽到牌之後（player 抽了 n 張） */
  onCardsDrawn?(ctx: SkillContext, cell: number, player: Player, n: number): void;
  /** 場上有任何單位離場之後 */
  onAnyLeave?(ctx: SkillContext, cell: number, left: CardInstance): void;
  /** 工事也能比點（刀車） */
  armed?: boolean;
  /** 比點原本能翻掉目標時，改成讓它離場（斬除） */
  removeInsteadOfFlip?: boolean;
  /** 被這張牌比點過的單位都會離場（斬襲） */
  removeAttacked?: boolean;
  /** 自己失去技能（技能失效、浸水）時；只有鎖定技會收到 */
  onSilenced?(ctx: SkillContext, cell: number): void;
  /** 場上任何一張牌被翻面之後 */
  onAnyFlipped?(ctx: SkillContext, cell: number, flipped: number, prevOwner: Player): void;
  /** 有牌不是從手牌打出、而是被召喚或重新入場時 */
  onNonHandEnter?(ctx: SkillContext, cell: number, entered: number): void;
  /** 在場時棋盤上的單位一律不能移位（嚴整） */
  blocksMove?: boolean;
  /** 自己移動之後（from 為原本的格子） */
  onMoved?(ctx: SkillContext, cell: number, from: number): void;
  /** 場上有其他單位移動之後（moved 為移動後的格子） */
  onUnitMoved?(ctx: SkillContext, cell: number, moved: number, from: number): void;
  /** 在場時阻止某玩家抽牌（禁宵、閉月） */
  blocksDraw?(ctx: SkillContext, holder: CardInstance, player: Player): boolean;
  /** 相鄰的友軍被翻面之後（友軍指翻面前與自己同一方） */
  onAllyFlipped?(ctx: SkillContext, cell: number, flippedCell: number, to: Player): void;
  /** 相鄰友軍主動比點並翻轉其他牌之後 */
  onAllyFlips?(ctx: SkillContext, cell: number, allyCell: number): void;
  /** 對局結束前 */
  onGameEnd?(ctx: SkillContext, cell: number): void;
  /** 光環：在場時改變任何一次點數調整 */
  adjustAura?(holder: CardInstance, target: CardInstance, delta: number): number;
}

// ───────── 共用小工具 ─────────

export const cardAt = (ctx: SkillContext, cell: number) => ctx.s.board[cell];
export const ownersAround = (ctx: SkillContext, cell: number, p: Player) =>
  adjacentCells(cell).filter((n) => cardAt(ctx, n)?.owner === p);
export const lowestTotal = (ctx: SkillContext, cells: number[]) =>
  cells.reduce((a, b) => (ctx.total(b) < ctx.total(a) ? b : a));
export const weakestSide = (ctx: SkillContext, cell: number, among: readonly Side[] = SIDES) =>
  among.reduce((a, b) => (ctx.stat(cell, b) < ctx.stat(cell, a) ? b : a));
/** 只觸發一次的紀錄；回傳 true 表示這次是第一次 */
export function once(card: CardInstance, key: string): boolean {
  if (card.marks[key]) return false;
  card.marks[key] = 1;
  return true;
}
/** 戰報用的帶號數字：+2、−1（減號用全形 −，和技能說明一致） */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/**
 * 讓多張牌取得狀態，回傳成功的張數。先記下是哪幾張牌與持有方再逐一處理：
 * 技能失效、浸水會觸發剛猛、剛烈等技能，途中可能有牌被翻走、移走或離場，
 * 只處理還在場上、而且持有方沒有改變的牌，不會拿到空格、別張牌或換邊的牌。
 */
export function statusEach(ctx: SkillContext, cells: readonly number[], make: () => Status): number {
  const targets = cells.flatMap((i) => {
    const c = cardAt(ctx, i);
    return c ? [{ c, owner: c.owner }] : [];
  });
  let n = 0;
  for (const { c, owner } of targets) if (ctx.s.board.includes(c) && c.owner === owner && ctx.addStatus(c, make())) n++;
  return n;
}

/** 每回合一次；回傳 true 表示本回合還沒用過 */
export function oncePerTurn(ctx: SkillContext, card: CardInstance, key: string): boolean {
  const mark = ctx.s.turnNo + 1;
  if (card.marks[key] === mark) return false;
  card.marks[key] = mark;
  return true;
}

/** 首次受攻擊時防守邊 +1 的共用寫法 */
export function firstDefense(id: string, name: string, cond: (ctx: SkillContext, a: Attack) => boolean): SkillHandler {
  return {
    name,
    modifyDefense(ctx, a) {
      const me = cardAt(ctx, a.target)!;
      if (!once(me, `${id}:first`)) return;
      if (!cond(ctx, a)) return;
      a.def += 1;
      ctx.say(me, id, '這次防守的邊 +1');
    },
  };
}

/** 登場時給自己狀態 */
export function selfStatus(id: string, name: string, make: (ctx: SkillContext, me: CardInstance) => Status, text: string): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.addStatus(me, make(ctx, me))) ctx.say(me, id, text);
    },
  };
}

/** 業炎N：登場時相鄰敵軍中業炎 */
export function yeyan(id: string, n: number): SkillHandler {
  return {
    name: `業炎${n}`,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hit = statusEach(ctx, ownersAround(ctx, cell, other(me.owner)), () => ({ kind: 'yeyan', n }));
      if (hit) ctx.say(me, id, `${hit} 名相鄰敵軍中業炎，四邊各 −${n}`);
    },
  };
}

/** 雙雄：若並非本回合入場，原本要翻面時改換成同級的另一人 */
export function twin(id: string, to: string, toName: string): SkillHandler {
  return {
    name: '雙雄',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.placedAt === ctx.s.turnNo) return null;
      ctx.say(me, id, `換成${toName}`);
      ctx.transform(me, to, me.level);
      return '雙雄';
    },
  };
}

/**
 * 抽 n 張並回傳戰報用的文字：「抽 n 張」，抽不足時寫出原因（受哪個技能影響、手牌已滿或牌庫空了），
 * 例如「沒有抽到牌（手牌已滿）」「只抽到 1 張（牌庫空了）」。
 * 只抽特定的牌時（filter）用 kind 寫出是哪種牌，例如持璽的「群雄牌」。
 */
export function drawNote(ctx: SkillContext, player: Player, n: number, filter?: (card: CardInstance) => boolean, kind = ''): { got: number; text: string } {
  const got = ctx.draw(player, n, filter);
  if (got >= n) return { got, text: `抽 ${got} 張${kind}` };
  const why = ctx.noDrawReason(player) ?? (filter ? `牌庫沒有${kind || '符合的牌'}` : '牌庫空了');
  return { got, text: got ? `只抽到 ${got} 張${kind}（${why}）` : `沒有抽到${kind || '牌'}（${why}）` };
}

/** 魏王、蜀王、吳王：己方回合結束時，每有一名相鄰的己方同陣營武將就抽一張牌 */
export function king(id: string, name: string, faction: Faction): SkillHandler {
  return {
    name,
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ownersAround(ctx, cell, me.owner).filter((a) => CARD_MAP[cardAt(ctx, a)!.defId].faction === faction).length;
      if (!n) return;
      ctx.say(me, id, `相鄰 ${n} 名同陣營友軍，${drawNote(ctx, me.owner, n).text}`);
    },
  };
}

export const isQun = (card: CardInstance) => CARD_MAP[card.defId].faction === 'qun';

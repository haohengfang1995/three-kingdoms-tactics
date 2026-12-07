import { adjacentCells, CORNERS, neighbor, other, SIDES, sideToward } from './board';
import type { CardInstance, GameState, Player, Side, Status, StatusKind } from './types';

/*
 * 技能註冊表：以參考技能 ID（docs/allskills.md、level-skill-supplements.ts）對應效果。
 * 武將某等級擁有哪些技能由 levels.ts 的 levelOf(id, level) 決定，引擎在各個時機呼叫這裡的處理函式。
 * 註冊表沒有的 ID 視為未實作，在對戰中不發動，畫面會標示「未實作」。
 *
 * 點數用語：「加 N 點／扣 N 點」指四邊各 ±N；只動某些邊時會寫明是哪幾邊。
 */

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
  /** 手牌某張卡的四邊總和 */
  handTotal(card: CardInstance): number;
  /** 調整點數（經過天香、國色等光環），sides 省略表示四邊 */
  adjust(card: CardInstance, delta: number, sides?: readonly Side[]): void;
  /** 把某格的牌翻給 to；attack 為 true 表示比點造成的翻面（會被抵抗翻面的狀態擋下）。回傳是否翻成功 */
  flip(cell: number, to: Player, by: number, opts?: { attack?: boolean }): boolean;
  /** 給予狀態；同種狀態取較大的層數。回傳是否成功（業炎可能被天香擋下） */
  addStatus(card: CardInstance, status: Status): boolean;
  hasStatus(card: CardInstance, kind: StatusKind): boolean;
  /** 讓某格的牌發動攻擊，only 指定時只攻擊那一格；回傳被翻轉的格子 */
  attack(cell: number, opts?: { only?: number }): number[];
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
  /** 被攻擊時、比點之前。回傳 true 表示改由防守方反翻攻擊者，這次比點取消 */
  interceptAttack?(ctx: SkillContext, cell: number, a: Attack): boolean;
  /** 這張牌主動比點之後（戰後）。flipped 為這次翻轉的格子，sides 為成功翻轉時用到的邊 */
  afterAttack?(ctx: SkillContext, cell: number, flipped: number[], sides: Side[], entering: boolean): void;
  /** 自己被翻面之後。prevOwner 為翻面前的持有者 */
  onFlipped?(ctx: SkillContext, cell: number, prevOwner: Player): void;
  /** 相鄰的友軍被翻面之後（友軍指翻面前與自己同一方） */
  onAllyFlipped?(ctx: SkillContext, cell: number, flippedCell: number, to: Player): void;
  /** 相鄰友軍主動比點並翻轉其他牌之後 */
  onAllyFlips?(ctx: SkillContext, cell: number, allyCell: number): void;
  /** 光環：在場時改變任何一次點數調整 */
  adjustAura?(holder: CardInstance, target: CardInstance, delta: number): number;
}

// ───────── 共用小工具 ─────────

const cardAt = (ctx: SkillContext, cell: number) => ctx.s.board[cell];
const ownersAround = (ctx: SkillContext, cell: number, p: Player) =>
  adjacentCells(cell).filter((n) => cardAt(ctx, n)?.owner === p);
const lowestTotal = (ctx: SkillContext, cells: number[]) =>
  cells.reduce((a, b) => (ctx.total(b) < ctx.total(a) ? b : a));
const weakestSide = (ctx: SkillContext, cell: number, among: readonly Side[] = SIDES) =>
  among.reduce((a, b) => (ctx.stat(cell, b) < ctx.stat(cell, a) ? b : a));
/** 只觸發一次的紀錄；回傳 true 表示這次是第一次 */
function once(card: CardInstance, key: string): boolean {
  if (card.marks[key]) return false;
  card.marks[key] = 1;
  return true;
}
/** 每回合一次；回傳 true 表示本回合還沒用過 */
function oncePerTurn(ctx: SkillContext, card: CardInstance, key: string): boolean {
  const mark = ctx.s.turnNo + 1;
  if (card.marks[key] === mark) return false;
  card.marks[key] = mark;
  return true;
}

/** 首次受攻擊時防守邊 +1 的共用寫法 */
function firstDefense(id: string, name: string, cond: (ctx: SkillContext, a: Attack) => boolean): SkillHandler {
  return {
    name,
    modifyDefense(ctx, a) {
      const me = cardAt(ctx, a.target)!;
      if (!once(me, `${id}:first`)) return;
      if (!cond(ctx, a)) return;
      a.def += 1;
      ctx.say(me, id, '本次防守邊 +1');
    },
  };
}

/** 登場時給自己狀態 */
function selfStatus(id: string, name: string, make: (ctx: SkillContext, me: CardInstance) => Status, text: string): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.addStatus(me, make(ctx, me))) ctx.say(me, id, text);
    },
  };
}

/** 業炎N：登場時相鄰敵軍中業炎 */
function yeyan(id: string, n: number): SkillHandler {
  return {
    name: `業炎${n}`,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let hit = 0;
      for (const f of ownersAround(ctx, cell, other(me.owner))) {
        if (ctx.addStatus(cardAt(ctx, f)!, { kind: 'yeyan', n })) hit++;
      }
      if (hit) ctx.say(me, id, `${hit} 名相鄰敵軍中業炎，各邊 -${n}`);
    },
  };
}

// ───────── 技能 ─────────

export const SKILLS: Record<string, SkillHandler> = {

  // 定數：登場會清掉相鄰敵軍的技能
  '1021': {
    name: '定數',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      for (const f of foes) ctx.addStatus(cardAt(ctx, f)!, { kind: 'silence', n: 1 });
      if (foes.length) ctx.say(me, '1021', `${foes.length} 名相鄰敵軍技能失效`);
    },
  },

  // 據守1：抵抗翻面，持續到己方下一次出牌前
  '1041': selfStatus('1041', '據守1', (_ctx, me) => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start' } }), '抵抗翻面到己方下次出牌前'),

  // 圍潰：登場時，讓四周沒有空格或友軍的敵人進入浸水
  '1176': {
    name: '圍潰',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let hit = 0;
      ctx.s.board.forEach((c, i) => {
        if (!c || c.owner === me.owner) return;
        const trapped = adjacentCells(i).every((n) => cardAt(ctx, n) && cardAt(ctx, n)!.owner !== c.owner);
        if (trapped && ctx.addStatus(c, { kind: 'jinshui', n: 1 })) hit++;
      });
      if (hit) ctx.say(me, '1176', `${hit} 名被包圍的敵軍浸水`);
    },
  },

  // 連環：登場賦予全場敵人連鎖，讓它們被翻面後嘗試進攻一次
  '1181': {
    name: '連環',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let hit = 0;
      for (const c of ctx.s.board) if (c && c.owner !== me.owner && ctx.addStatus(c, { kind: 'chain', n: 1 })) hit++;
      if (hit) ctx.say(me, '1181', `${hit} 名敵軍取得連鎖`);
    },
  },

  // 幕僚：有相鄰友軍時可擋一次翻面。自身翻面後解除
  '1191': selfStatus('1191', '幕僚', () => ({ kind: 'muliao', n: 1 }), '取得幕僚'),

  // 業炎1：業炎使敵軍扣 1 點，逐回合回復 1 點，翻面也會解除
  '1211': yeyan('1211', 1),

  // 締約：對手下一張牌若放在身旁則不能攻擊到回合結束。自身翻面後失效
  '1252': {
    name: '締約',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].noAttackNearBy = me.uid;
      ctx.say(me, '1252', '對手下一張牌若放在身旁，本回合不能攻擊');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.noAttackNearBy === cardAt(ctx, cell)!.uid) fx.noAttackNearBy = 0;
    },
  },

  // 潛襲：入場時暫時清空敵軍技能，持續到本回合結束
  '1261': {
    name: '潛襲',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let hit = 0;
      for (const c of ctx.s.board) {
        if (c && c.owner !== me.owner && ctx.addStatus(c, { kind: 'silence', n: 1, until: { player: me.owner, phase: 'end' } })) hit++;
      }
      if (hit) ctx.say(me, '1261', `${hit} 名敵軍技能失效到本回合結束`);
    },
  },

  // 心術：被自己翻過來的單位取得幕僚
  '1340': {
    name: '心術',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      for (const f of flipped) ctx.addStatus(cardAt(ctx, f)!, { kind: 'muliao', n: 1 });
      if (flipped.length) ctx.say(me, '1340', `${flipped.length} 張翻過來的牌取得幕僚`);
    },
  },

  // 禁聲：對方下一張出牌會失去技能，持續到回合結束。自身翻面後失效
  '1360': {
    name: '禁聲',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].silenceNextBy = me.uid;
      ctx.say(me, '1360', '對方下一張牌技能失效');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.silenceNextBy === cardAt(ctx, cell)!.uid) fx.silenceNextBy = 0;
    },
  },

  // 紅顏1：能抵抗 1 次翻面。自身翻面後失效
  '1411': selfStatus('1411', '紅顏1', () => ({ kind: 'hongyan', n: 1 }), '可抵抗 1 次翻面'),

  // 名士：入場把幕僚給予相鄰友軍
  '1552': {
    name: '名士',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      for (const a of allies) ctx.addStatus(cardAt(ctx, a)!, { kind: 'muliao', n: 1 });
      if (allies.length) ctx.say(me, '1552', `${allies.length} 名相鄰友軍取得幕僚`);
    },
  },
  // 先驅：入場時給自己這方的手牌加 1 點
  '1012': {
    name: '先驅',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[me.owner];
      if (!hand.length) return;
      for (const c of hand) ctx.adjust(c, 1);
      ctx.say(me, '1012', `己方 ${hand.length} 張手牌各邊 +1`);
    },
  },

  // 勇冠：登場時自己按手牌張數加點，往後己方回合開始時扣 1 點
  '1061': {
    name: '勇冠',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ctx.s.hands[me.owner].length;
      if (!n) return;
      ctx.adjust(me, n);
      ctx.say(me, '1061', `依手牌 ${n} 張，各邊 +${n}`);
    },
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, -1);
      ctx.say(me, '1061', '回合開始，各邊 -1');
    },
  },

  // 整鋒（原創補案）：登場後首次翻轉敵牌時，令自身未參與該次比點的邊各 +1
  '1062': {
    name: '整鋒',
    afterAttack(ctx, cell, flipped, sides) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !once(me, '1062:done')) return;
      const rest = SIDES.filter((sd) => !sides.includes(sd));
      if (!rest.length) return;
      ctx.adjust(me, 1, rest);
      ctx.say(me, '1062', `未參與比點的 ${rest.length} 邊各 +1`);
    },
  },

  // 鼓舞1：入場時場上友軍加 1 點
  '1072': {
    name: '鼓舞1',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let n = 0;
      ctx.s.board.forEach((c, i) => {
        if (c && i !== cell && c.owner === me.owner) { ctx.adjust(c, 1); n++; }
      });
      if (n) ctx.say(me, '1072', `場上 ${n} 張友軍各邊 +1`);
    },
  },

  // 點破：主動出擊時，改用敵人最低的邊值來比點
  '1081': {
    name: '點破',
    modifyAttack(ctx, a) {
      const low = weakestSide(ctx, a.target);
      a.defSide = low;
      a.def = ctx.stat(a.target, low);
    },
  },

  // 先登：自己登場按友軍數量扣點。其後每有一名友軍進場再扣 1 點
  '1104': {
    name: '先登',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ctx.s.board.filter((c, i) => c && i !== cell && c.owner === me.owner).length;
      if (!n) return;
      ctx.adjust(me, -n);
      ctx.say(me, '1104', `場上有 ${n} 名友軍，各邊 -${n}`);
    },
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner !== me.owner) return;
      ctx.adjust(me, -1);
      ctx.say(me, '1104', '友軍進場，各邊 -1');
    },
  },

  // 破浪（原創補案）：若自己是己方在棋盤上的第一張牌，自身右、下兩邊各 +1
  '1105': {
    name: '破浪',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.s.board.some((c, i) => c && i !== cell && c.owner === me.owner)) return;
      ctx.adjust(me, 1, [1, 2]);
      ctx.say(me, '1105', '己方第一張牌，右、下各 +1');
    },
  },

  // 協同：相鄰友軍令其他單位翻面後，自己跟著進攻。每回合一次
  '1115': {
    name: '協同',
    onAllyFlips(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1115:turn')) return;
      ctx.say(me, '1115', '跟著進攻');
      ctx.attack(cell);
    },
  },

  // 箭矢：能穿過空格攻擊較遠的敵人（由引擎的攻擊範圍處理）
  '1151': { name: '箭矢' },

  // 合幕（原創補案）：首次受攻擊時，若自己與另一張己方牌相鄰，本次比點的防守邊 +1
  '1192': firstDefense('1192', '合幕', (ctx, a) => ownersAround(ctx, a.target, cardAt(ctx, a.target)!.owner).length > 0),

  // 若愚：內建文字是玩笑提示，沒有效果
  '1208': { name: '若愚' },

  // 謙遜：和敵人比較邊值時，改由較低的一邊取勝
  '1241': { name: '謙遜', lowerWins: true },

  // 持平（原創補案）：首次受攻擊時，若本次防守邊低於自己其他三邊的點數，本次防守邊 +1
  '1243': firstDefense('1243', '持平', (ctx, a) =>
    SIDES.every((sd) => sd === a.defSide || ctx.stat(a.target, sd) > a.def)),

  // 據土（原創補案）：若己方控制的格數少於敵方（不含本牌），給自己朝向相鄰敵牌的邊各 +1
  '1260': {
    name: '據土',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const count = (p: Player) => ctx.s.board.filter((c, i) => c && i !== cell && c.owner === p).length;
      if (count(me.owner) >= count(other(me.owner))) return;
      const sides = SIDES.filter((sd) => {
        const n = neighbor(cell, sd);
        return n !== null && cardAt(ctx, n)?.owner === other(me.owner);
      });
      if (!sides.length) return;
      ctx.adjust(me, 1, sides);
      ctx.say(me, '1260', `劣勢時朝向敵牌的 ${sides.length} 邊各 +1`);
    },
  },

  // 叛亂：己方回合收尾時，若自己在場期間這回合沒翻過敵人，自己倒戈。自身翻面後失效
  '1265': {
    name: '叛亂',
    afterAttack(ctx, cell, flipped) {
      if (flipped.length) cardAt(ctx, cell)!.marks['1265:flippedAt'] = ctx.s.turnNo + 1;
    },
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.marks['1265:off'] || me.marks['1265:flippedAt'] === ctx.s.turnNo + 1) return;
      ctx.say(me, '1265', '這回合沒有翻轉敵人，倒戈');
      ctx.flip(cell, other(me.owner), cell);
    },
    onFlipped(ctx, cell) {
      cardAt(ctx, cell)!.marks['1265:off'] = 1;
    },
  },

  // 抖M：不論敵人的點數，攻擊都可讓自己翻面
  '1320': { name: '抖M', alwaysFlipped: true },

  // 負重（原創補案）：首次被翻面後，若原持有方仍有相鄰武將，給其中最弱的一張朝向自己的邊值 +1
  '1321': {
    name: '負重',
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, '1321:done')) return;
      const allies = ownersAround(ctx, cell, prevOwner);
      if (!allies.length) return;
      const low = lowestTotal(ctx, allies);
      ctx.adjust(cardAt(ctx, low)!, 1, [sideToward(low, cell)!]);
      ctx.say(me, '1321', '原陣營相鄰最弱的一張，朝向自己的邊 +1');
    },
  },

  // 藏鋒（原創補案）：若落在角落，且只與一名敵人相鄰，給自己朝向該敵人的那一邊 +1
  '1330': {
    name: '藏鋒',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!CORNERS.has(cell)) return;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length !== 1) return;
      ctx.adjust(me, 1, [sideToward(cell, foes[0])!]);
      ctx.say(me, '1330', '朝向唯一相鄰敵人的邊 +1');
    },
  },

  // 伏擊：初次受到相鄰敵攻擊時反翻攻擊者。自己主動攻擊會解除伏擊
  '1331': {
    name: '伏擊',
    interceptAttack(ctx, cell, a) {
      const me = cardAt(ctx, cell)!;
      if (!a.adjacent || !once(me, '1331:used')) return false;
      ctx.say(me, '1331', '反翻攻擊者');
      return true;
    },
    afterAttack(ctx, cell) {
      cardAt(ctx, cell)!.marks['1331:used'] = 1;
    },
  },

  // 收刃（原創補案）：登場當步正好翻面一張敵牌時，加強自己最弱的邊 +1
  '1332': {
    name: '收刃',
    afterAttack(ctx, cell, flipped, _sides, entering) {
      if (!entering || flipped.length !== 1) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
      ctx.say(me, '1332', '最弱的邊 +1');
    },
  },

  // 夾勢（原創補案）：登場當步攻擊時，若目標左右或上下夾有兩張己方牌，這次攻擊邊 +1
  '1333': {
    name: '夾勢',
    modifyAttack(ctx, a) {
      if (!a.entering || !a.adjacent) return;
      const me = cardAt(ctx, a.from)!;
      const mine = (n: number | null) => n !== null && cardAt(ctx, n)?.owner === me.owner;
      const t = a.target;
      if ((mine(neighbor(t, 0)) && mine(neighbor(t, 2))) || (mine(neighbor(t, 1)) && mine(neighbor(t, 3)))) {
        a.atk += 1;
        ctx.say(me, '1333', '夾擊，本次攻擊邊 +1');
      }
    },
  },

  // 守隘（原創補案）：登場回合結束時，若自己仍有相鄰空格，給朝向其中一個空格的最低邊值 +1
  '1335': {
    name: '守隘',
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.placedAt !== ctx.s.turnNo) return;
      const open = SIDES.filter((sd) => {
        const n = neighbor(cell, sd);
        return n !== null && !cardAt(ctx, n);
      });
      if (!open.length) return;
      ctx.adjust(me, 1, [weakestSide(ctx, cell, open)]);
      ctx.say(me, '1335', '朝向空格的最低邊 +1');
    },
  },

  // 反骨：相鄰友軍遭翻面時自己也倒戈。每回合最多一次
  '1351': {
    name: '反骨',
    onAllyFlipped(ctx, cell, _flippedCell, to) {
      const me = cardAt(ctx, cell)!;
      if (me.owner === to || !oncePerTurn(ctx, me, '1351:turn')) return;
      ctx.say(me, '1351', '友軍被翻，跟著倒戈');
      ctx.flip(cell, to, cell);
    },
  },

  // 天香：阻止敵方增點，也阻止己方掉點
  '1413': {
    name: '天香',
    adjustAura(holder, target, delta) {
      if (target.owner !== holder.owner && delta > 0) return 0;
      if (target.owner === holder.owner && delta < 0) return 0;
      return delta;
    },
  },

  // 國色：己方原本要加點時多加 1。敵方原本要扣點時多扣 1
  '1414': {
    name: '國色',
    adjustAura(holder, target, delta) {
      if (target.owner === holder.owner && delta > 0) return delta + 1;
      if (target.owner !== holder.owner && delta < 0) return delta - 1;
      return delta;
    },
  },

  // 結姻：自身登場即倒戈。對方下一張登場的手牌也會立刻倒戈
  '1008': {
    name: '結姻',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      ctx.s.effects[foe].nextCardDefects = true;
      ctx.say(me, '1008', '倒戈到對方，對方下一張牌也會倒戈');
      ctx.flip(cell, foe, cell);
      return 'skipAttack';
    },
  },

  // 飛矢：自己周圍無敵人時，搶先攻擊稍後才入場的敵軍
  '1976': {
    name: '飛矢',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner || sideToward(cell, entered) === null) return;
      const foes = ownersAround(ctx, cell, other(me.owner)).filter((n) => n !== entered);
      if (foes.length) return;
      ctx.say(me, '1976', '搶先攻擊');
      return ctx.attack(cell, { only: entered }).includes(entered);
    },
  },
};

/** 引擎已實作此技能 ID */
export const isImplemented = (id: string | undefined): boolean => !!id && id in SKILLS;

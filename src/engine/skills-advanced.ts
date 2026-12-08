import { CARD_MAP } from './cards';
import { adjacentCells, CORNERS, EDGE_MIDS, neighbor, opposite, other, SIDES, sideToward } from './board';
import {
  cardAt, firstDefense, lowestTotal, once, oncePerTurn, ownersAround, selfStatus, weakestSide, yeyan,
  type Attack, type SkillContext, type SkillHandler,
} from './skill-kit';
import type { CardInstance, Player, Side, Status, StatusKind } from './types';

/*
 * Lv2～Lv5 才出現的技能（第 6 批）。用語與詮釋同 skills.ts；ID 後標「補案」的是
 * level-skill-supplements.ts 的原創補案。
 */

// ───────── 小工具 ─────────

/** p 在場上的單位格子 */
const unitsOf = (ctx: SkillContext, p: Player, except?: number) =>
  ctx.s.board.flatMap((c, i) => (c && c.owner === p && i !== except ? [i] : []));
const emptySides = (ctx: SkillContext, cell: number) =>
  SIDES.filter((sd) => {
    const n = neighbor(cell, sd);
    return n !== null && !cardAt(ctx, n);
  });
const handWeakest = (ctx: SkillContext, card: CardInstance, count = 1): Side[] =>
  [...SIDES].sort((a, b) => ctx.handSide(card, a) - ctx.handSide(card, b)).slice(0, count);
const highestSide = (ctx: SkillContext, cell: number) =>
  SIDES.reduce((a, b) => (ctx.stat(cell, b) > ctx.stat(cell, a) ? b : a));
const factionAt = (ctx: SkillContext, cell: number) => CARD_MAP[cardAt(ctx, cell)!.defId].faction;
/** 進場那一回合免於翻面：據守到持有者下一次出牌前，涵蓋對手緊接著的回應（安營、陳營） */
const thisTurnGuard = (me: CardInstance): Status => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start' } });
/** 翻面次數達到 n 時回傳 true（第二次遭翻面等） */
const nthFlip = (card: CardInstance, n: number) => card.flipped === n;

/** 登場時：給自己 n 點 */
function enterBoost(id: string, name: string, amount: (ctx: SkillContext, cell: number) => number, text: string): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = amount(ctx, cell);
      if (!n) return;
      ctx.adjust(me, n);
      ctx.say(me, id, `${text}，四邊各 ${n > 0 ? '+' : ''}${n}`);
    },
  };
}

/** 有單位進場到相鄰格時，調整那張牌的點數（威嚇、陣勢） */
function greet(id: string, name: string, enemy: boolean, n: number): SkillHandler {
  return {
    name,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (sideToward(cell, entered) === null || (t.owner !== me.owner) !== enemy) return;
      ctx.adjust(t, n);
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 四邊各 ${n > 0 ? '+' : ''}${n}`);
    },
  };
}

/** 登場時讓指定的牌取得狀態；status 可依持有者產生（例如到持有者回合結束） */
function grant(id: string, name: string, status: StatusKind | ((me: CardInstance) => Status), targets: (ctx: SkillContext, cell: number) => number[], text: string): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const st = typeof status === 'string' ? { kind: status, n: 1 } : status(me);
      let n = 0;
      for (const t of targets(ctx, cell)) if (ctx.addStatus(cardAt(ctx, t)!, st)) n++;
      if (n) ctx.say(me, id, `${n} ${text}`);
    },
  };
}

/** 攬權N、篡權：隨機移除 n 個有幕僚或幕簾的敵人，成功才給自己幕僚 */
function seize(id: string, name: string, n: number, adjacentOnly: boolean): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool = (adjacentOnly ? adjacentCells(cell) : [...Array(9).keys()]).filter((i) => {
        const c = cardAt(ctx, i);
        return c && c.owner !== me.owner && (ctx.hasStatus(c, 'muliao') || ctx.hasStatus(c, 'mulian'));
      });
      let removed = 0;
      for (let k = 0; k < n && pool.length; k++) {
        const t = pool.splice(ctx.random(pool.length), 1)[0];
        ctx.leave(t);
        removed++;
      }
      if (!removed) return;
      ctx.addStatus(me, { kind: 'muliao', n: 1 });
      ctx.say(me, id, `移除 ${removed} 名有幕僚的敵軍，自己取得幕僚`);
    },
  };
}

/** 斬獲N：每當自己翻掉敵軍時，自身加 N 點 */
function spoils(id: string, n: number): SkillHandler {
  return {
    name: `斬獲${n}`,
    afterAttack(ctx, cell, flipped) {
      if (!flipped.length) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, n);
      ctx.say(me, id, `四邊各 +${n}`);
    },
  };
}

/** 失效系列：有敵人登場時清除技能（洞察、酒池、肉林）。自身翻面後失效 */
function silenceEntrant(id: string, name: string, cond: (ctx: SkillContext, cell: number, entered: number) => boolean, onlyFirst = false): SkillHandler {
  return {
    name,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (me.flipped || t.owner === me.owner || !cond(ctx, cell, entered)) return;
      if (onlyFirst && !once(me, `${id}:used`)) return;
      ctx.addStatus(t, { kind: 'silence', n: 1 });
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 技能失效`);
    },
  };
}

/** 連鎖系列：入場給指定的牌連鎖 */
const chainTo = (id: string, name: string, targets: (ctx: SkillContext, cell: number) => number[]) =>
  grant(id, name, 'chain', targets, '張牌取得連鎖');

/** 防守時第一次受攻擊 +1 的補案 */
const firstGuard = firstDefense;

/** 帶幕僚或幕簾 */
const hasAdvisor = (ctx: SkillContext, card: CardInstance) => ctx.hasStatus(card, 'muliao') || ctx.hasStatus(card, 'mulian');

/** 首次受攻擊時，防守邊加上 amount 回傳的點數（0 表示不加，但仍算用掉首次） */
function firstBoost(id: string, name: string, amount: (ctx: SkillContext, a: Attack) => number): SkillHandler {
  return {
    name,
    modifyDefense(ctx, a) {
      const me = cardAt(ctx, a.target)!;
      if (!once(me, `${id}:first`)) return;
      const n = amount(ctx, a);
      if (!n) return;
      a.def += n;
      ctx.say(me, id, `這次防守的邊 +${n}`);
    },
  };
}

/** 登場當步翻轉後（補案中「登場時若翻轉至少一張敵牌」） */
function onEntryFlip(_id: string, name: string, fn: (ctx: SkillContext, cell: number, flipped: number[], sides: Side[]) => void): SkillHandler {
  return {
    name,
    afterAttack(ctx, cell, flipped, sides, entering) {
      if (entering && flipped.length) fn(ctx, cell, flipped, sides);
    },
  };
}

/** 登場回合結束時（補案中「登場回合結束時」） */
function onEntryTurnEnd(_id: string, name: string, fn: (ctx: SkillContext, cell: number) => void): SkillHandler {
  return {
    name,
    onTurnEnd(ctx, cell) {
      if (cardAt(ctx, cell)!.placedAt === ctx.s.turnNo) fn(ctx, cell);
    },
  };
}

/** 江表N：己方開回合時，隨機讓 N 名敵人浸水到回合結束 */
function jiangbiao(id: string, n: number): SkillHandler {
  return {
    name: `江表${n}`,
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool = unitsOf(ctx, other(me.owner));
      let hit = 0;
      for (let k = 0; k < n && pool.length; k++) {
        const t = pool.splice(ctx.random(pool.length), 1)[0];
        if (ctx.addStatus(cardAt(ctx, t)!, { kind: 'jinshui', n: 1, until: { player: me.owner, phase: 'end' } })) hit++;
      }
      if (hit) ctx.say(me, id, `${hit} 名敵軍浸水到回合結束`);
    },
  };
}

/** 望江、憫江：第二次遭翻面後，讓相鄰敵軍浸水（敵軍指翻面前的敵方，也就是翻面者這一方） */
function riverWatch(id: string, name: string, all: boolean): SkillHandler {
  return {
    name,
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 2)) return;
      const foes = ownersAround(ctx, cell, other(prevOwner));
      const targets = all ? foes : foes.length ? [ctx.pick(foes)!] : [];
      for (const t of targets) ctx.addStatus(cardAt(ctx, t)!, { kind: 'jinshui', n: 1 });
      if (targets.length) ctx.say(me, id, `${targets.length} 名相鄰敵軍浸水`);
    },
  };
}

/** 挾令N：己方開回合時，從己方手牌和場上單位中隨機取 N 個加 1 點 */
function xieling(id: string, n: number): SkillHandler {
  return {
    name: `挾令${n}`,
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool: CardInstance[] = [...ctx.s.hands[me.owner], ...unitsOf(ctx, me.owner).map((i) => cardAt(ctx, i)!)];
      let hit = 0;
      for (let k = 0; k < n && pool.length; k++) {
        ctx.adjust(pool.splice(ctx.random(pool.length), 1)[0], 1);
        hit++;
      }
      if (hit) ctx.say(me, id, `隨機 ${hit} 張己方場上的牌或手牌四邊各 +1`);
    },
  };
}

// ───────── 技能 ─────────

export const ADVANCED_SKILLS: Record<string, SkillHandler> = {
  // ── 6a：原創補案（level-skill-supplements.ts） ──

  // 回袖：若己方上一次出牌的武將仍在場且尚屬己方，使那張牌最弱的一邊 +1
  '1001': {
    name: '回袖',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const at = ctx.s.board.findIndex((c, i) => i !== cell && c?.uid === ctx.s.effects[me.owner].lastPlayedUid && c.owner === me.owner);
      if (at < 0) return;
      ctx.adjust(cardAt(ctx, at)!, 1, [weakestSide(ctx, at)]);
      ctx.say(me, '1001', '上一張出的牌最弱的一邊 +1');
    },
  },

  // 留衛：首次被翻面後，給身邊仍屬原持有方、總點數最低的一張牌各邊 +1，直到該方下回合開始
  '1056': {
    name: '留衛',
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, '1056:done')) return;
      const allies = ownersAround(ctx, cell, prevOwner);
      if (!allies.length) return;
      const low = lowestTotal(ctx, allies);
      ctx.addStatus(cardAt(ctx, low)!, { kind: 'buff', n: 1, until: { player: prevOwner, phase: 'start' } });
      ctx.say(me, '1056', '原持有方相鄰最弱的牌四邊各 +1，到該方下回合開始');
    },
  },

  // 伏筆：若有兩名以上相鄰敵人，令其中總點數最低的一張朝向自己的邊值 −1
  '1086': {
    name: '伏筆',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length < 2) return;
      const low = lowestTotal(ctx, foes);
      ctx.adjust(cardAt(ctx, low)!, -1, [sideToward(low, cell)!]);
      ctx.say(me, '1086', '最弱的相鄰敵軍朝向自己的一邊 -1');
    },
  },

  // 破浪 1105 已在 Lv1；固壘：登場當步至少翻面一張敵牌時，使身邊沒有被翻面的己方牌中最弱的一張各邊 +1
  '1109': onEntryFlip('1109', '固壘', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
    if (!allies.length) return;
    ctx.adjust(cardAt(ctx, lowestTotal(ctx, allies))!, 1);
    ctx.say(me, '1109', '相鄰最弱的友軍四邊各 +1');
  }),

  // 見機：若自己面向至少一個空格，選擇對著空格的最低邊值，使該邊 +1
  '1110': {
    name: '見機',
    onEnter(ctx, cell) {
      const open = emptySides(ctx, cell);
      if (!open.length) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, [weakestSide(ctx, cell, open)]);
      ctx.say(me, '1110', '朝向空格的最低一邊 +1');
    },
  },

  // 窺陣：首次從相鄰敵牌受到攻擊時，若該敵牌只接觸這一張己方牌，本次防守邊 +1
  '1114': firstGuard('1114', '窺陣', (ctx, a) =>
    a.adjacent && ownersAround(ctx, a.from, cardAt(ctx, a.target)!.owner).length === 1),

  // 渡援：讓自己與一名相鄰友軍朝向彼此的兩邊各 +1；沒有友軍時不發動
  '1142': {
    name: '渡援',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.length) return;
      const a = lowestTotal(ctx, allies);
      ctx.adjust(me, 1, [sideToward(cell, a)!]);
      ctx.adjust(cardAt(ctx, a)!, 1, [sideToward(a, cell)!]);
      ctx.say(me, '1142', '與一名相鄰友軍朝向彼此的邊各 +1');
    },
  },

  // 接陣：登場回合結束時，若己方手牌剩一張，令該手牌最弱的兩邊各 +1
  '1145': onEntryTurnEnd('1145', '接陣', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const hand = ctx.s.hands[me.owner];
    if (hand.length !== 1) return;
    ctx.adjust(hand[0], 1, handWeakest(ctx, hand[0], 2));
    ctx.say(me, '1145', '最後一張手牌最弱的兩邊各 +1');
  }),

  // 拒隙：首次被攻擊時，若自己身邊仍有空格，這一次比點的防守邊 +1
  '1147': firstGuard('1147', '拒隙', (ctx, a) => emptySides(ctx, a.target).length > 0),

  // 輯眾：若自己與至少兩張同陣營的己方牌相鄰，給自己最高的邊值 +1
  '1158': {
    name: '輯眾',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mine = CARD_MAP[me.defId].faction;
      if (ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === mine).length < 2) return;
      ctx.adjust(me, 1, [highestSide(ctx, cell)]);
      ctx.say(me, '1158', '最高的邊 +1');
    },
  },

  // 借隙：若落在四邊中間格，對著中央的那一邊 +1；中央是敵方牌時，連同它朝向自己的邊值 −1
  '1187': {
    name: '借隙',
    onEnter(ctx, cell) {
      if (!EDGE_MIDS.has(cell)) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, [sideToward(cell, 4)!]);
      const center = cardAt(ctx, 4);
      if (center && center.owner !== me.owner) ctx.adjust(center, -1, [sideToward(4, cell)!]);
      ctx.say(me, '1187', center && center.owner !== me.owner ? '朝向中央的一邊 +1，中央敵軍朝向自己的一邊 -1' : '朝向中央的一邊 +1');
    },
  },

  // 退居：若落在角落，給自己對著棋盤內的兩邊各 +1
  '1204': {
    name: '退居',
    onEnter(ctx, cell) {
      if (!CORNERS.has(cell)) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, SIDES.filter((sd) => neighbor(cell, sd) !== null));
      ctx.say(me, '1204', '對著棋盤內的兩邊各 +1');
    },
  },

  // 焰引：若只有一張相鄰敵牌，令該牌朝向自己的邊值 −1
  '1228': {
    name: '焰引',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length !== 1) return;
      ctx.adjust(cardAt(ctx, foes[0])!, -1, [sideToward(foes[0], cell)!]);
      ctx.say(me, '1228', '唯一的相鄰敵軍朝向自己的一邊 -1');
    },
  },

  // 煙隙：登場當步，若攻擊的目標和自己以外的己方牌相鄰，本次攻擊邊 +1
  '1229': {
    name: '煙隙',
    modifyAttack(ctx, a) {
      const me = cardAt(ctx, a.from)!;
      if (!a.entering || !ownersAround(ctx, a.target, me.owner).some((n) => n !== a.from)) return;
      a.atk += 1;
      ctx.say(me, '1229', '這次進攻的邊 +1');
    },
  },

  // 餘燼：登場當步若翻轉一張敵牌，令其另一側相鄰且仍是敵方的一張牌最弱邊 −1
  '1230': onEntryFlip('1230', '餘燼', (ctx, cell, flipped, sides) => {
    if (flipped.length !== 1) return;
    const me = cardAt(ctx, cell)!;
    const beyond = neighbor(flipped[0], sides[0]);
    const t = beyond !== null ? cardAt(ctx, beyond) : null;
    if (!t || t.owner === me.owner) return;
    ctx.adjust(t, -1, [weakestSide(ctx, beyond!)]);
    ctx.say(me, '1230', '後方敵軍最弱的一邊 -1');
  }),

  // 薪傳：登場回合結束時，若身邊仍有敵牌，給一張相鄰友軍面向空格的最低邊值 +1
  '1232': onEntryTurnEnd('1232', '薪傳', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    if (!ownersAround(ctx, cell, other(me.owner)).length) return;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => emptySides(ctx, n).length);
    if (!allies.length) return;
    const a = lowestTotal(ctx, allies);
    ctx.adjust(cardAt(ctx, a)!, 1, [weakestSide(ctx, a, emptySides(ctx, a))]);
    ctx.say(me, '1232', '相鄰友軍朝向空格的最低一邊 +1');
  }),

  // 分座：若落在中央而且相鄰己方牌至少兩張，給自己最弱的兩邊各 +1
  '1238': {
    name: '分座',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (cell !== 4 || ownersAround(ctx, cell, me.owner).length < 2) return;
      ctx.adjust(me, 1, [...SIDES].sort((a, b) => ctx.stat(cell, a) - ctx.stat(cell, b)).slice(0, 2));
      ctx.say(me, '1238', '最弱的兩邊各 +1');
    },
  },

  // 交鄰：若相鄰己方牌中同時有同陣營與不同陣營，給其中總點數最低的一張最弱邊 +2
  '1250': {
    name: '交鄰',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mine = CARD_MAP[me.defId].faction;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.some((n) => factionAt(ctx, n) === mine) || !allies.some((n) => factionAt(ctx, n) !== mine)) return;
      const low = lowestTotal(ctx, allies);
      ctx.adjust(cardAt(ctx, low)!, 2, [weakestSide(ctx, low)]);
      ctx.say(me, '1250', '相鄰最弱的友軍最弱的一邊 +2');
    },
  },

  // 引隊：若身邊有己方牌，給自己與總點數最低的相鄰友軍面向彼此的邊各 +1
  '1269': {
    name: '引隊',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.length) return;
      const a = lowestTotal(ctx, allies);
      ctx.adjust(me, 1, [sideToward(cell, a)!]);
      ctx.adjust(cardAt(ctx, a)!, 1, [sideToward(a, cell)!]);
      ctx.say(me, '1269', '與最弱的相鄰友軍面向彼此的邊各 +1');
    },
  },

  // 尋隙：登場時若正好翻轉一張敵牌，給該牌面向空格的邊中最低的一邊 +1
  '1273': onEntryFlip('1273', '尋隙', (ctx, cell, flipped) => {
    if (flipped.length !== 1) return;
    const open = emptySides(ctx, flipped[0]);
    if (!open.length) return;
    ctx.adjust(cardAt(ctx, flipped[0])!, 1, [weakestSide(ctx, flipped[0], open)]);
    ctx.say(cardAt(ctx, cell)!, '1273', '翻過來的牌朝向空格的最低一邊 +1');
  }),

  // 肅伍：若同一橫排另有己方牌，給其中總點數最低的一張最弱邊 +1
  '1377': {
    name: '肅伍',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const row = Math.floor(cell / 3) * 3;
      const mates = [row, row + 1, row + 2].filter((i) => i !== cell && cardAt(ctx, i)?.owner === me.owner);
      if (!mates.length) return;
      const low = lowestTotal(ctx, mates);
      ctx.adjust(cardAt(ctx, low)!, 1, [weakestSide(ctx, low)]);
      ctx.say(me, '1377', '同排最弱的友軍最弱的一邊 +1');
    },
  },

  // 覆算：若己方手牌少於敵方，令己方最左手牌的最低邊值 +1
  '1422': {
    name: '覆算',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[me.owner];
      if (!hand.length || hand.length >= ctx.s.hands[other(me.owner)].length) return;
      ctx.adjust(hand[0], 1, handWeakest(ctx, hand[0]));
      ctx.say(me, '1422', '最左邊手牌的最低一邊 +1');
    },
  },

  // 迴護：首次遇到敵方攻擊，若自己背面有己方牌，該次比點的防守邊 +1
  '1425': firstGuard('1425', '迴護', (ctx, a) => {
    const back = neighbor(a.target, opposite(a.defSide));
    return back !== null && cardAt(ctx, back)?.owner === cardAt(ctx, a.target)!.owner;
  }),

  // 橫陣：給同一橫排總點數最低的一張其他己方牌，面向該排空格的一邊 +1
  '1435': {
    name: '橫陣',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const row = Math.floor(cell / 3) * 3;
      const mates = [row, row + 1, row + 2].filter((i) => i !== cell && cardAt(ctx, i)?.owner === me.owner);
      if (!mates.length) return;
      const low = lowestTotal(ctx, mates);
      const open = ([1, 3] as Side[]).filter((sd) => {
        const n = neighbor(low, sd);
        return n !== null && !cardAt(ctx, n);
      });
      if (!open.length) return;
      ctx.adjust(cardAt(ctx, low)!, 1, [weakestSide(ctx, low, open)]);
      ctx.say(me, '1435', '同排最弱的友軍朝向空格的邊 +1');
    },
  },

  // 開關：若身邊沒有友軍，給自己最弱的邊 +1
  '1476': {
    name: '開關',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ownersAround(ctx, cell, me.owner).length) return;
      ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
      ctx.say(me, '1476', '最弱的一邊 +1');
    },
  },

  // 壓道：登場當步攻擊時，若目標正後方是空格，本次攻擊邊 +1
  '1477': {
    name: '壓道',
    modifyAttack(ctx, a) {
      const back = neighbor(a.target, a.atkSide);
      if (!a.entering || back === null || cardAt(ctx, back)) return;
      a.atk += 1;
      ctx.say(cardAt(ctx, a.from)!, '1477', '目標後方是空格，這次進攻的邊 +1');
    },
  },

  // 岸垣：首次受攻擊時，若自己位在棋盤邊緣且身邊有友軍，本次防守邊 +1
  '1478': firstGuard('1478', '岸垣', (ctx, a) =>
    a.target !== 4 && ownersAround(ctx, a.target, cardAt(ctx, a.target)!.owner).length > 0),

  // 斷圍：登場時翻轉至少一張敵牌後，若身邊仍有敵將，給自己朝向其中最弱敵將的一邊 +1
  '1479': onEntryFlip('1479', '斷圍', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const foes = ownersAround(ctx, cell, other(me.owner));
    if (!foes.length) return;
    ctx.adjust(me, 1, [sideToward(cell, lowestTotal(ctx, foes))!]);
    ctx.say(me, '1479', '朝向最弱敵將的邊 +1');
  }),

  // 招援：若身邊有不同陣營的己方牌，令其中最弱的一張朝向自己的邊值 +1
  '1555': {
    name: '招援',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mine = CARD_MAP[me.defId].faction;
      const others = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) !== mine);
      if (!others.length) return;
      const low = lowestTotal(ctx, others);
      ctx.adjust(cardAt(ctx, low)!, 1, [sideToward(low, cell)!]);
      ctx.say(me, '1555', '不同陣營的相鄰友軍朝向自己的一邊 +1');
    },
  },

  // 列席：登場回合結束時，若身邊有兩種以上陣營的己方牌，自己最弱邊 +1
  '1556': onEntryTurnEnd('1556', '列席', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    if (new Set(ownersAround(ctx, cell, me.owner).map((n) => factionAt(ctx, n))).size < 2) return;
    ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
    ctx.say(me, '1556', '最弱的一邊 +1');
  }),

  // 振旗：登場時翻轉至少一張敵牌後，給未被本步翻轉且最弱的相鄰己方牌各邊 +1
  '1557': onEntryFlip('1557', '振旗', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
    if (!allies.length) return;
    ctx.adjust(cardAt(ctx, lowestTotal(ctx, allies))!, 1);
    ctx.say(me, '1557', '最弱的相鄰友軍四邊各 +1');
  }),

  // 遠照：登場當步若隔空格翻下一張敵牌，該牌朝向空格的邊值 +1
  '1811': onEntryFlip('1811', '遠照', (ctx, cell, flipped, sides) => {
    flipped.forEach((f, i) => {
      if (sideToward(cell, f) !== null) return;
      ctx.adjust(cardAt(ctx, f)!, 1, [opposite(sides[i])]);
      ctx.say(cardAt(ctx, cell)!, '1811', '隔空翻下的牌朝向空格的邊 +1');
    });
  }),

  // 伏盾：首次被翻面後，給同一橫排仍屬原持有方且最弱的一張牌最弱邊 +2
  '1834': {
    name: '伏盾',
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, '1834:done')) return;
      const row = Math.floor(cell / 3) * 3;
      const mates = [row, row + 1, row + 2].filter((i) => i !== cell && cardAt(ctx, i)?.owner === prevOwner);
      if (!mates.length) return;
      const low = lowestTotal(ctx, mates);
      ctx.adjust(cardAt(ctx, low)!, 2, [weakestSide(ctx, low)]);
      ctx.say(me, '1834', '原持有方同排最弱的牌，最弱的一邊 +2');
    },
  },

  // 應信：給相鄰的蜀方友軍中總點數最低的一張最弱邊 +2
  '1882': {
    name: '應信',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const shu = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === 'shu');
      if (!shu.length) return;
      const low = lowestTotal(ctx, shu);
      ctx.adjust(cardAt(ctx, low)!, 2, [weakestSide(ctx, low)]);
      ctx.say(me, '1882', '最弱的相鄰蜀將最弱的一邊 +2');
    },
  },

  // 接旗：登場回合結束時，若至少有一名相鄰己方蜀將，給自己面向其中最弱武將的一邊 +1
  '1885': onEntryTurnEnd('1885', '接旗', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const shu = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === 'shu');
    if (!shu.length) return;
    ctx.adjust(me, 1, [sideToward(cell, lowestTotal(ctx, shu))!]);
    ctx.say(me, '1885', '面向最弱蜀將的邊 +1');
  }),

  // 回文：首次被攻擊時，若自己只有一名相鄰敵人，本次防守邊 +1
  '1980': firstGuard('1980', '回文', (ctx, a) =>
    ownersAround(ctx, a.target, other(cardAt(ctx, a.target)!.owner)).length === 1),

  // ── 6a：同系列不同數值與既有機制 ──

  // 先知：入場時給手牌加 1 點，再抽一張
  '1014': {
    name: '先知',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, 1);
      const got = ctx.draw(me.owner, 1);
      ctx.say(me, '1014', `己方手牌四邊各 +1${got ? '，抽 1 張' : ''}`);
    },
  },

  // 定論：登場會清掉場上所有敵軍的技能
  '1022': grant('1022', '定論', 'silence', (ctx, cell) => unitsOf(ctx, other(cardAt(ctx, cell)!.owner)), '名敵軍技能失效'),

  // 據守2：抵抗翻面，持續到兩回合內（持有者第 2 次回合開始前）
  '1042': selfStatus('1042', '據守2', (_ctx, me) => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start', count: 2 } }), '取得據守，到己方第 2 次回合開始前不會被進攻翻面'),

  // 鼓舞2：入場時場上友軍加 2 點
  '1071': {
    name: '鼓舞2',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = unitsOf(ctx, me.owner, cell);
      for (const a of allies) ctx.adjust(cardAt(ctx, a)!, 2);
      if (allies.length) ctx.say(me, '1071', `場上 ${allies.length} 張友軍四邊各 +2`);
    },
  },

  // 舉薦1、舉薦2：登場即抽 N 張
  '1075': { name: '舉薦1', onEnter: (ctx, cell) => drawOnEnter(ctx, cell, '1075', 1) },
  '1076': { name: '舉薦2', onEnter: (ctx, cell) => drawOnEnter(ctx, cell, '1076', 2) },

  // 集智：沒有技能的敵人可被任意單位攻擊翻面
  '1089': { name: '集智', skilllessFall: true },

  // 威嚇1、威嚇2：敵人登場若選在身邊，就扣該敵 N 點
  '1101': greet('1101', '威嚇1', true, -1),
  '1102': greet('1102', '威嚇2', true, -2),

  // 破虜：使群雄單位失去技能（登場時，場上其他群雄單位技能失效）
  '1108': grant('1108', '破虜', 'silence', (ctx, cell) =>
    ctx.s.board.flatMap((c, i) => (c && i !== cell && CARD_MAP[c.defId].faction === 'qun' ? [i] : [])), '張群雄牌技能失效'),

  // 磨礪：自己每打完一次攻擊，加 1 點
  '1117': {
    name: '磨礪',
    afterAttack(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1);
      ctx.say(me, '1117', '進攻後四邊各 +1');
    },
  },

  // 突圍：入場按相鄰敵人數給自己加點
  '1121': enterBoost('1121', '突圍', (ctx, cell) => ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)).length, '依相鄰敵軍數'),

  // 突擊1、突擊2：登場時若有至少兩個相鄰敵軍，自身加 N 點
  '1122': enterBoost('1122', '突擊1', (ctx, cell) => (ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)).length >= 2 ? 1 : 0), '相鄰敵軍兩名以上'),
  '1123': enterBoost('1123', '突擊2', (ctx, cell) => (ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)).length >= 2 ? 2 : 0), '相鄰敵軍兩名以上'),

  // 陣勢1、陣勢2：友軍登場在自己身邊時，給它加 N 點
  '1131': greet('1131', '陣勢1', false, 1),
  '1132': greet('1132', '陣勢2', false, 2),

  // 鐵騎：自己的攻擊去除目標的據守與堅守
  '1143': {
    name: '鐵騎',
    modifyAttack(ctx, a) {
      const t = cardAt(ctx, a.target)!;
      const guarded = ctx.hasStatus(t, 'jushou');
      const steadfast = !t.marks['1979:broken'];
      t.marks['1979:broken'] = 1;
      if (!guarded) return;
      t.statuses = t.statuses.filter((st) => st.kind !== 'jushou');
      ctx.say(cardAt(ctx, a.from)!, '1143', `去除 ${CARD_MAP[t.defId].name} 的據守${steadfast ? '與堅守' : ''}`);
    },
  },

  // 禁酒：全場不能再取得幕僚或幕簾
  '1146': { name: '禁酒', blocksStatus: (_h, _t, kind) => kind === 'muliao' || kind === 'mulian' },

  // 貫矢：發動箭矢攻擊時可穿過己方單位
  '1152': { name: '貫矢', reach: 'arrowThrough' },

  // 攬權2、篡權
  '1155': seize('1155', '攬權2', 2, false),
  '1159': seize('1159', '篡權', 1, true),

  // 連索、連橫、連貫、連攜：入場給指定的牌連鎖
  '1163': chainTo('1163', '連索', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner)),
  '1164': chainTo('1164', '連橫', (ctx, cell) => [cell, ...ownersAround(ctx, cell, cardAt(ctx, cell)!.owner)]),
  '1165': chainTo('1165', '連貫', (_ctx, cell) => [cell]),
  '1170': chainTo('1170', '連攜', (ctx, cell) => {
    const ally = ctx.pick(ownersAround(ctx, cell, cardAt(ctx, cell)!.owner));
    return ally === undefined ? [cell] : [cell, ally];
  }),

  // 洞察1、洞察2：清除第一個／每個登場在身邊的敵軍技能。自己翻面後失效
  '1173': silenceEntrant('1173', '洞察1', (_ctx, cell, entered) => sideToward(cell, entered) !== null, true),
  '1174': silenceEntrant('1174', '洞察2', (_ctx, cell, entered) => sideToward(cell, entered) !== null),

  // 安營：本卡進場的那一回合，自己免於翻面
  '1178': grant('1178', '安營', thisTurnGuard, (_ctx, cell) => [cell], '張牌到己方下回合開始前不會被進攻翻面'),
  // 陳營：本卡進場的那一回合，自己及相鄰友軍免於翻面
  '1179': grant('1179', '陳營', thisTurnGuard, (ctx, cell) => [cell, ...ownersAround(ctx, cell, cardAt(ctx, cell)!.owner)], '張牌到己方下回合開始前不會被進攻翻面'),

  // 幕簾：有相鄰友軍就能擋翻面。自身翻面後解除
  '1194': selfStatus('1194', '幕簾', () => ({ kind: 'mulian', n: 1 }), '取得幕簾'),

  // 若愚（劉禪 Lv2 的另一個 ID）：沒有效果
  '1209': { name: '若愚' },

  // 業炎2、業炎3
  '1212': yeyan('1212', 2),
  '1213': yeyan('1213', 3),

  // 病退：首次翻轉敵人後，自己取得幕簾
  '1263': {
    name: '病退',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !once(me, '1263:done')) return;
      if (ctx.addStatus(me, { kind: 'mulian', n: 1 })) ctx.say(me, '1263', '取得幕簾');
    },
  },

  // 馭獸：禁止自己取得幕僚。鎖定
  '1272': { name: '馭獸', locked: true, blocksStatus: (h, t, kind) => h === t && kind === 'muliao' },

  // 賀親、賀宴：登場移除相鄰／場上所有持有紅顏的單位
  '1276': removeHongyan('1276', '賀親', true),
  '1277': removeHongyan('1277', '賀宴', false),

  // 望江、憫江
  '1282': riverWatch('1282', '望江', false),
  '1283': riverWatch('1283', '憫江', true),

  // 心戰：被自己翻過來的單位取得幕簾
  '1341': {
    name: '心戰',
    afterAttack(ctx, cell, flipped) {
      for (const f of flipped) ctx.addStatus(cardAt(ctx, f)!, { kind: 'mulian', n: 1 });
      if (flipped.length) ctx.say(cardAt(ctx, cell)!, '1341', `${flipped.length} 張翻過來的牌取得幕簾`);
    },
  },

  // 陷罪：第一次遭翻面後獲得連鎖
  '1352': {
    name: '陷罪',
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 1)) return;
      if (ctx.addStatus(me, { kind: 'chain', n: 1 })) ctx.say(me, '1352', '取得連鎖');
    },
  },

  // 禁言：對方下一張出牌會失去技能。自身翻面後失效
  '1361': {
    name: '禁言',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const fx = ctx.s.effects[other(me.owner)];
      fx.silenceNextBy = me.uid;
      fx.silenceNextForever = true;
      ctx.say(me, '1361', '對方下一張牌技能失效');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.silenceNextBy === cardAt(ctx, cell)!.uid) {
        fx.silenceNextBy = 0;
        fx.silenceNextForever = false;
      }
    },
  },

  // 無雙：一次打相鄰敵軍和同方向位於其後的敵軍
  '1381': { name: '無雙', reach: 'pierce' },

  // 酒池、肉林：持有幕僚或幕簾／紅顏的敵人登場時會失去技能。自身翻面後失效
  '1393': silenceEntrant('1393', '酒池', (ctx, _cell, entered) => {
    const t = cardAt(ctx, entered)!;
    return ctx.hasStatus(t, 'muliao') || ctx.hasStatus(t, 'mulian');
  }),
  '1394': silenceEntrant('1394', '肉林', (ctx, _cell, entered) => ctx.hasStatus(cardAt(ctx, entered)!, 'hongyan')),

  // 紅顏2
  '1412': selfStatus('1412', '紅顏2', () => ({ kind: 'hongyan', n: 2 }), '可抵抗 2 次翻面'),

  // 黃天：自己打到的敵人暫時失去技能，直到回合結束
  '1432': {
    name: '黃天',
    modifyAttack(ctx, a) {
      const t = cardAt(ctx, a.target)!;
      ctx.addStatus(t, { kind: 'silence', n: 1, until: { player: ctx.s.turn, phase: 'end' } });
    },
  },

  // 力竭1、力竭2：己方回合收尾，自身扣 N 點
  '1485': exhaust('1485', 1),
  '1486': exhaust('1486', 2),

  // 斬獲1～3
  '1501': spoils('1501', 1),
  '1502': spoils('1502', 2),
  '1503': spoils('1503', 3),

  // 名門：入場把幕僚給予所有其他友軍
  '1553': grant('1553', '名門', 'muliao', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner, cell), '名友軍取得幕僚'),

  // 陷誣：登場使相鄰敵人失去技能。鎖定
  '1632': { ...grant('1632', '陷誣', 'silence', (ctx, cell) => ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)), '名相鄰敵軍技能失效'), locked: true },

  // 狙擊：遠隔且比較弱的敵人被打到時，失去所有技能
  '1815': {
    name: '狙擊',
    modifyAttack(ctx, a) {
      if (a.adjacent || a.def >= a.atk) return;
      const t = cardAt(ctx, a.target)!;
      if (ctx.addStatus(t, { kind: 'silence', n: 1 })) ctx.say(cardAt(ctx, a.from)!, '1815', `${CARD_MAP[t.defId].name} 技能永久失效`);
    },
  },

  // 威懾：在身邊登場的敵人扣 2 點。敵方回合收尾時，身旁敵人再扣 1 點
  '1833': {
    ...greet('1833', '威懾', true, -2),
    onOpponentTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      for (const f of foes) ctx.adjust(cardAt(ctx, f)!, -1);
      if (foes.length) ctx.say(me, '1833', `${foes.length} 名相鄰敵軍四邊各 -1`);
    },
  },

  // 江表1、江表2
  '1852': jiangbiao('1852', 1),
  '1853': jiangbiao('1853', 2),

  // 挾令1、挾令2
  '1895': xieling('1895', 1),
  '1896': xieling('1896', 2),

  // 陣列：登場時，依場上友軍人數給自己加點；兵列：依相鄰友軍人數
  '1991': enterBoost('1991', '陣列', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner, cell).length, '依場上友軍人數'),
  '1996': enterBoost('1996', '兵列', (ctx, cell) => ownersAround(ctx, cell, cardAt(ctx, cell)!.owner).length, '依相鄰友軍人數'),

  // ── 6b：抽牌與手牌 ──

  // 遺志、遺計、遺策：第二次遭翻轉時，給翻面者的手牌（與場上友軍）加 1 點（並抽一張）
  '1011': legacy('1011', '遺志', false, false),
  '1013': legacy('1013', '遺計', true, false),
  '1015': legacy('1015', '遺策', true, true),

  // 突襲：翻掉敵軍後，對方隨機換掉一張手牌（與對方牌庫的隨機一張交換）
  '1063': {
    name: '突襲',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      const hand = ctx.s.hands[foe], pile = ctx.s.piles[foe];
      if (!flipped.length || !hand.length || !pile.length) return;
      const i = ctx.random(hand.length), j = ctx.random(pile.length);
      [hand[i], pile[j]] = [pile[j], hand[i]];
      hand[i].owner = foe;
      ctx.say(me, '1063', '對方一張手牌與牌庫交換');
    },
  },

  // 掠襲：依翻轉的敵軍數量隨機棄掉對方手牌，雙方再各抽相同張數
  '1070': {
    name: '掠襲',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      const n = flipped.length;
      if (!n) return;
      let gone = 0;
      for (let k = 0; k < n && ctx.s.hands[foe].length; k++) {
        ctx.discard(foe, ctx.pick(ctx.s.hands[foe])!);
        gone++;
      }
      ctx.draw(me.owner, n);
      ctx.draw(foe, n);
      ctx.say(me, '1070', `棄掉對方 ${gone} 張手牌，雙方各抽 ${n} 張`);
    },
  },

  // 趁勢：依被翻面的敵軍數抽牌。每回合限發動一次
  '1093': {
    name: '趁勢',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !oncePerTurn(ctx, me, '1093:turn')) return;
      const got = ctx.draw(me.owner, flipped.length);
      ctx.say(me, '1093', `抽 ${got} 張`);
    },
  },

  // 智遲：對方開回合時若手牌數超過剩餘格數，隨機棄掉其中一張
  '1097': {
    name: '智遲',
    onOpponentTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      const empty = ctx.s.board.filter((c) => !c).length;
      if (ctx.s.hands[foe].length <= empty) return;
      ctx.discard(foe, ctx.pick(ctx.s.hands[foe])!);
      ctx.say(me, '1097', '對方手牌多於空格，棄掉一張');
    },
  },

  // 國士：己方手牌變多時，自己加 1 點。每回合一次
  '1144': {
    name: '國士',
    onCardsDrawn(ctx, cell, player) {
      const me = cardAt(ctx, cell)!;
      if (player !== me.owner || !oncePerTurn(ctx, me, '1144:turn')) return;
      ctx.adjust(me, 1);
      ctx.say(me, '1144', '己方手牌增加，四邊各 +1');
    },
  },

  // 寡恩：任一單位被移除時，己方抽一張。每回合一次
  '1156': {
    name: '寡恩',
    onAnyLeave(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1156:turn')) return;
      if (ctx.draw(me.owner, 1)) ctx.say(me, '1156', '有牌離場，抽一張');
    },
  },

  // 典論：敵方手牌增加時，令對方隨機丟一張。每回合一次
  '1157': {
    name: '典論',
    onCardsDrawn(ctx, cell, player) {
      const me = cardAt(ctx, cell)!;
      if (player === me.owner || !ctx.s.hands[player].length || !oncePerTurn(ctx, me, '1157:turn')) return;
      ctx.discard(player, ctx.pick(ctx.s.hands[player])!);
      ctx.say(me, '1157', '對方手牌增加，隨機丟一張');
    },
  },

  // 觀星：入場時可看見對手手牌及雙方後續可抽到的牌
  '1172': {
    name: '觀星',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const see = (c: CardInstance) => { c.seenBy = [...new Set([...(c.seenBy ?? []), me.owner])]; };
      ctx.s.hands[other(me.owner)].forEach(see);
      ctx.s.piles.forEach((pile) => pile.forEach(see));
      ctx.say(me, '1172', '看見對手手牌與雙方牌庫');
    },
  },

  // 放權1、放權2：己方從手牌打出的單位登場後加 1 點（並抽一張牌）
  '1235': delegate('1235', '放權1', false),
  '1236': delegate('1236', '放權2', true),

  // 輔政：己方回合收尾時，每個仍有幕僚或幕簾的己方單位換一次抽牌
  '1258': {
    name: '輔政',
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = unitsOf(ctx, me.owner).filter((i) => ctx.hasStatus(cardAt(ctx, i)!, 'muliao') || ctx.hasStatus(cardAt(ctx, i)!, 'mulian')).length;
      if (!n) return;
      ctx.say(me, '1258', `抽 ${ctx.draw(me.owner, n)} 張`);
    },
  },

  // 奮揚、奮戰：成功翻掉敵軍時，己方手牌加 1 點（並抽一張）
  '1203': rally('1203', '奮揚', false),
  '1262': rally('1262', '奮戰', true),

  // 闊論：己方回合開始時，若身邊有持幕僚或幕簾的友軍就抽一張
  '1342': {
    name: '闊論',
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const ok = ownersAround(ctx, cell, me.owner).some((n) => ctx.hasStatus(cardAt(ctx, n)!, 'muliao') || ctx.hasStatus(cardAt(ctx, n)!, 'mulian'));
      if (ok && ctx.draw(me.owner, 1)) ctx.say(me, '1342', '抽一張');
    },
  },

  // 傾城、傾國：己方回合收尾時，若身邊／全場有多名友軍，抽一張牌
  '1371': charm('1371', '傾城', true),
  '1374': charm('1374', '傾國', false),

  // 禁宵：玩家手上還有牌時禁止抽牌
  '1376': { name: '禁宵', blocksDraw: (ctx, _holder, player) => ctx.s.hands[player].length > 0 },

  // 暴政1、暴政2：第一個翻轉自己的玩家，其手牌扣 N 點
  '1392': tyranny('1392', 1),
  '1391': tyranny('1391', 2),

  // 閉月：只有在對方手牌較少或已空手時，才放行其抽牌
  '1482': {
    name: '閉月',
    blocksDraw(ctx, holder, player) {
      if (player === holder.owner) return false;
      const theirs = ctx.s.hands[player].length;
      return !(theirs === 0 || theirs < ctx.s.hands[holder.owner].length);
    },
  },

  // ── 6b：攻擊連動 ──

  // 業報：受到攻擊後反攻四周的敵人。每回合一次
  '1058': {
    name: '業報',
    onAttacked(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1058:turn')) return;
      ctx.say(me, '1058', '反擊，進攻所有相鄰敵軍');
      ctx.attack(cell);
    },
  },

  // 奇謀、奇策：登場時令所有相鄰友軍／場上全部友軍立即進攻
  '1091': rouse('1091', '奇謀', true),
  '1092': rouse('1092', '奇策', false),

  // 警戒：敵人一放到身旁，自己搶先攻擊
  '1111': {
    name: '警戒',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner === me.owner || sideToward(cell, entered) === null) return;
      ctx.say(me, '1111', '搶先進攻');
      return ctx.attack(cell, { only: entered }).includes(entered);
    },
  },

  // 協戰：任一友軍令其他單位翻面後，自己跟著進攻。每回合一次
  '1116': {
    name: '協戰',
    onFriendlyFlips(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1116:turn')) return;
      ctx.say(me, '1116', '跟著進攻');
      ctx.attack(cell);
    },
  },

  // 陷陣：被自己翻過來的單位接著發動攻擊
  '1141': {
    name: '陷陣',
    afterAttack(ctx, cell, flipped) {
      if (!flipped.length) return;
      ctx.say(cardAt(ctx, cell)!, '1141', '翻過來的牌接著進攻');
      for (const f of flipped) ctx.attack(f);
    },
  },

  // 伏火1～3：第一名放在身邊的敵人立刻中業炎 N，並受到周圍己方單位攻擊
  '1188': ambushFire('1188', 1),
  '1189': ambushFire('1189', 2),
  '1190': ambushFire('1190', 3),

  // 激昂：身旁放下新友軍時，自己立刻出擊
  '1201': {
    name: '激昂',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner !== me.owner || sideToward(cell, entered) === null) return;
      ctx.say(me, '1201', '友軍登場在相鄰格，立刻進攻');
      ctx.attack(cell);
    },
  },

  // 連營：自己翻掉敵人後，引發身旁友軍進攻
  '1245': {
    name: '連營',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length) return;
      const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
      if (!allies.length) return;
      ctx.say(me, '1245', '相鄰友軍跟著進攻');
      for (const a of allies) ctx.attack(a);
    },
  },

  // 鬥狠：己方回合開始，自己與相鄰敵人依序互相攻擊
  '1402': {
    name: '鬥狠',
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (!foes.length) return;
      ctx.say(me, '1402', '與相鄰敵軍互相進攻');
      ctx.attack(cell);
      for (const f of foes) {
        if (cardAt(ctx, cell) !== me || cardAt(ctx, f)?.owner === me.owner) continue;
        ctx.attack(f, { only: cell });
      }
    },
  },

  // 虎痴：攻擊後追擊一次。每回合限發動一次
  '1722': {
    name: '虎痴',
    afterAttack(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1722:turn')) return;
      ctx.say(me, '1722', '追擊');
      ctx.attack(cell);
    },
  },

  // 狙殺：敵軍新放到隔格時，自己優先向它攻擊
  '1816': {
    name: '狙殺',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner === me.owner) return;
      const side = SIDES.find((sd) => {
        const mid = neighbor(cell, sd);
        return mid !== null && !cardAt(ctx, mid) && neighbor(mid, sd) === entered;
      });
      if (side === undefined) return;
      ctx.say(me, '1816', '搶先進攻隔一格的敵軍');
      return ctx.attack(cell, { only: entered, reach: 'arrow' }).includes(entered);
    },
  },

  // 雪恨1、雪恨2：敵方回合收尾時若本回合有友軍遭翻，隨機令 N 名己方單位出擊
  '1881': revenge('1881', 1),
  '1884': revenge('1884', 2),

  // ── 6b：翻面反應 ──

  // 緘默：遭翻轉就離場。鎖定
  '1033': {
    name: '緘默',
    locked: true,
    onFlipped(ctx, cell) {
      ctx.say(cardAt(ctx, cell)!, '1033', '被翻面，離場');
      ctx.leave(cell);
    },
  },

  // 辭薦1、辭薦2：遭翻轉後抽 N 張並離場。鎖定
  '1036': resign('1036', 1),
  '1037': resign('1037', 2),

  // 死節：將遭翻轉時標記自己於下回合開始離場。鎖定
  '1054': {
    name: '死節',
    locked: true,
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      me.marks['1054:leave'] = 1;
      ctx.say(me, '1054', '下回合開始時離場');
    },
    onTurnStart: (ctx, cell) => deathMark(ctx, cell),
    onOpponentTurnStart: (ctx, cell) => deathMark(ctx, cell),
  },

  // 犬子：將要翻面時，改由關興／張苞取代自己
  '1125': heir('1125', 'guanxing', '關興'),
  '1126': heir('1126', 'zhangbao', '張苞'),

  // 英烈、忠烈1、忠烈2：遭翻面時削弱敵軍 N 點，自己離場（並抽一張）。鎖定
  '1127': martyr('1127', '英烈', 1, false),
  '1128': martyr('1128', '忠烈1', 1, true),
  '1129': martyr('1129', '忠烈2', 2, true),

  // 應援、護援：下一名／每名相鄰友軍遭翻且並非本回合登場時，將它送回原擁有者手中。自己翻面後失效
  '1139': rescue('1139', '應援', true),
  '1140': rescue('1140', '護援', false),

  // 幽歌、悲歌：下一次／每次相鄰友軍遭翻面後，改為讓該友軍離場
  '1206': dirge('1206', '幽歌', true),
  '1207': dirge('1207', '悲歌', false),

  // 請降：初次遭翻面時暫時封住全體友軍的技能，然後自身翻面。鎖定
  '1210': {
    name: '請降',
    locked: true,
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, '1210:done')) return;
      for (const a of unitsOf(ctx, prevOwner)) ctx.addStatus(cardAt(ctx, a)!, { kind: 'silence', n: 1, until: { player: ctx.s.turn, phase: 'end' } });
      ctx.say(me, '1210', '原持有方全體友軍技能失效到本回合結束');
    },
  },

  // 安樂：同一回合內，只有別的友軍已被翻掉，自己才可能翻面。自身翻面後失效
  '1237': {
    name: '安樂',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.flipped || ctx.s.effects[me.owner].lostAt === ctx.s.turnNo + 1) return null;
      return '安樂';
    },
  },

  // 使節：令第一個翻轉自己的單位也跟著翻面
  '1251': {
    name: '使節',
    onFlipped(ctx, cell, prevOwner, by) {
      const me = cardAt(ctx, cell)!;
      if (by === cell || !once(me, '1251:done') || !cardAt(ctx, by)) return;
      ctx.say(me, '1251', '進攻它的牌也被翻面');
      ctx.flip(by, prevOwner, cell);
    },
  },

  // 詐降：剛入場便倒戈。首次遇到敵方攻擊時，無論點數都能被對方翻面
  '1301': {
    name: '詐降',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.say(me, '1301', '登場即倒戈');
      ctx.flip(cell, other(me.owner), cell);
      return 'skipAttack';
    },
    losesTo(ctx, cell) {
      return once(cardAt(ctx, cell)!, '1301:first');
    },
  },

  // 纏縛1、纏縛2：第一個從相鄰格翻轉自己的單位扣 N 點
  '1323': bind('1323', 1),
  '1322': bind('1322', 2),

  // 精妙：對方手牌數超過己方時，才可能讓自己翻面
  '1421': {
    name: '精妙',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      return ctx.s.hands[other(me.owner)].length > ctx.s.hands[me.owner].length ? null : '精妙';
    },
  },

  // 精巧：己方手牌數較多時，自己免於翻面
  '1424': {
    name: '精巧',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      return ctx.s.hands[me.owner].length > ctx.s.hands[other(me.owner)].length ? '精巧' : null;
    },
  },

  // 涅槃：第一次遭翻面會自動翻回來
  '1741': {
    name: '涅槃',
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 1)) return;
      ctx.say(me, '1741', '自動翻回來');
      ctx.flip(cell, prevOwner, cell);
    },
  },

  // 堅守：自身在成功翻轉其他單位前不會翻面（鐵騎可去除）
  '1979': {
    name: '堅守',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      return me.marks['1979:broken'] ? null : '堅守';
    },
    afterAttack(ctx, cell, flipped) {
      if (flipped.length) cardAt(ctx, cell)!.marks['1979:broken'] = 1;
    },
  },

  // ── 6c：移動與重新入場 ──

  // 機進：友軍登場在身旁時換位並出擊，每回合一次
  '1809': {
    name: '機進',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner !== me.owner || sideToward(cell, entered) === null || !oncePerTurn(ctx, me, '1809:turn')) return;
      if (!ctx.swap(cell, entered)) return;
      ctx.say(me, '1809', '與登場的友軍換位並進攻');
      ctx.attack(entered);
    },
  },

  // 機動：友軍登場在身旁時換位並出擊。敵軍放在身旁時改為後退一格再攻擊，每回合一次
  '1810': {
    name: '機動',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const side = sideToward(cell, entered);
      if (side === null || !oncePerTurn(ctx, me, '1810:turn')) return;
      if (cardAt(ctx, entered)!.owner === me.owner) {
        if (!ctx.swap(cell, entered)) return;
        ctx.say(me, '1810', '與登場的友軍換位並進攻');
        ctx.attack(entered);
        return;
      }
      const back = neighbor(cell, opposite(side));
      if (back === null || !ctx.move(cell, back)) return;
      ctx.say(me, '1810', '後退一格再進攻');
      ctx.attack(back);
    },
  },

  // 鈎鐮：入場拉近隔著空格的敵人
  '1401': {
    name: '鈎鐮',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let n = 0;
      for (const sd of SIDES) {
        const mid = neighbor(cell, sd);
        const far = mid === null ? null : neighbor(mid, sd);
        if (mid === null || far === null || cardAt(ctx, mid) || cardAt(ctx, far)?.owner !== other(me.owner)) continue;
        if (ctx.move(far, mid)) n++;
      }
      if (n) ctx.say(me, '1401', `拉近 ${n} 名敵軍`);
    },
  },

  // 奇襲：登場時若正好只有一個相鄰敵人，便與它互換位置
  '1971': {
    name: '奇襲',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length !== 1 || !ctx.swap(cell, foes[0])) return;
      ctx.say(me, '1971', '與唯一的相鄰敵軍互換位置');
    },
  },

  // 進諫：登場時若旁邊只有一名友軍，與該友軍換格
  '1094': {
    name: '進諫',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (allies.length !== 1 || !ctx.swap(cell, allies[0])) return;
      ctx.say(me, '1094', '與唯一的相鄰友軍換格');
    },
  },

  // 衝陣：登場時若正好有一個隔格敵人，就朝它移動
  '1148': {
    name: '衝陣',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mids = SIDES.flatMap((sd) => {
        const mid = neighbor(cell, sd);
        const far = mid === null ? null : neighbor(mid, sd);
        return mid !== null && far !== null && !cardAt(ctx, mid) && cardAt(ctx, far)?.owner === other(me.owner) ? [mid] : [];
      });
      if (mids.length !== 1 || !ctx.move(cell, mids[0])) return;
      ctx.say(me, '1148', '衝向隔一格的敵軍');
    },
  },

  // 武聖：若自己只攻到一個單位，將它向後推一格，或由自己後退一格
  '1871': {
    name: '武聖',
    afterAttack(ctx, cell, _flipped, _sides, _entering, targets) {
      if (targets.length !== 1 || !cardAt(ctx, targets[0])) return;
      const me = cardAt(ctx, cell)!;
      const t = targets[0];
      const dir = SIDES.find((sd) => {
        for (let n = neighbor(cell, sd); n !== null; n = neighbor(n, sd)) if (n === t) return true;
        return false;
      });
      if (dir === undefined) return;
      const behind = neighbor(t, dir);
      if (behind !== null && ctx.move(t, behind)) {
        ctx.say(me, '1871', '把目標向後推一格');
        return;
      }
      const back = neighbor(cell, opposite(dir));
      if (back !== null && ctx.move(cell, back)) ctx.say(me, '1871', '自己後退一格');
    },
  },

  // 蠻喝：攻擊之後將相鄰敵軍逼退一格
  '1264': {
    name: '蠻喝',
    afterAttack(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let n = 0;
      for (const sd of SIDES) {
        const t = neighbor(cell, sd);
        const behind = t === null ? null : neighbor(t, sd);
        if (t === null || behind === null || cardAt(ctx, t)?.owner !== other(me.owner)) continue;
        if (ctx.move(t, behind)) n++;
      }
      if (n) ctx.say(me, '1264', `逼退 ${n} 名相鄰敵軍`);
    },
  },

  // 雁鶴：翻轉敵人之後旋轉自身各邊的數值方向，再次入場（每回合一次）
  '1416': {
    name: '雁鶴',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !oncePerTurn(ctx, me, '1416:turn')) return;
      const base = ctx.base(me);
      const v = SIDES.map((sd) => base[sd] + me.mods[sd]);
      for (const sd of SIDES) me.mods[sd] = v[(sd + 3) % 4] - base[sd];
      ctx.say(me, '1416', '四邊點數順時針轉一格，重新登場');
      ctx.reenter(cell, cell);
    },
  },

  // 雲遊、仙遊：若並非本回合登場，有敵軍／任一單位放到旁邊時，自己轉往隨機空格重新入場
  '1388': wander('1388', '雲遊', true),
  '1389': wander('1389', '仙遊', false),

  // 義重、義誓：將被翻轉且非本回合登場時，改在友軍旁的隨機空位重新入場（義誓：否則移除自身）
  '1098': loyal('1098', '義重', false),
  '1099': loyal('1099', '義誓', true),

  // 激蕩：若自己非本回合才登場，身旁友軍進場時自己也觸發重新進場
  '1183': {
    name: '激蕩',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (me.placedAt === ctx.s.turnNo || cardAt(ctx, entered)!.owner !== me.owner || sideToward(cell, entered) === null) return;
      ctx.say(me, '1183', '友軍登場，自己重新登場');
      ctx.reenter(cell, cell);
    },
  },

  // 嚴整：棋盤上的單位一律不能移位。鎖定
  '1168': { name: '嚴整', locked: true, blocksMove: true },

  // 絆索：敵人移到自己旁邊時，把它翻面；飛索：敵人進行任何移動時，把它翻面
  '1274': snare('1274', '絆索', true),
  '1275': snare('1275', '飛索', false),

  // 奮迅：自己移動時加 1 點
  '1149': {
    name: '奮迅',
    onMoved(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1);
      ctx.say(me, '1149', '移動，四邊各 +1');
    },
  },

  // 奮勇：己方單位進行移動時，移動的單位加 1 點
  '1133': {
    name: '奮勇',
    onMoved(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1);
      ctx.say(me, '1133', '移動，四邊各 +1');
    },
    onUnitMoved(ctx, cell, moved) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, moved);
      if (!t || t.owner !== me.owner) return;
      ctx.adjust(t, 1);
      ctx.say(me, '1133', `${CARD_MAP[t.defId].name} 移動，四邊各 +1`);
    },
  },

  // 鈎索：觸發伏擊時，將新入場的敵人拖到身旁（隔一個空格進場的敵人會被拖到相鄰格，讓伏擊發動）
  '1334': {
    name: '鈎索',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner === me.owner || me.marks['1331:used']) return;
      const mid = SIDES.map((sd) => neighbor(cell, sd)).find((m) =>
        m !== null && !cardAt(ctx, m) && SIDES.some((sd) => neighbor(m, sd) === entered && neighbor(cell, sd) === m));
      if (mid === undefined || mid === null || !ctx.move(entered, mid)) return;
      ctx.say(me, '1334', '把新登場的敵軍拉到相鄰格');
    },
  },
  // ── 6d：新工事 ──

  // 拒馬（工事，原創補案）：沒有其他效果
  juma: { name: '拒馬' },

  // 刀車（工事，原創補案）：持有者回合結束時，對相鄰敵牌比點一次
  daoche: {
    name: '刀車',
    armed: true,
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!ownersAround(ctx, cell, other(me.owner)).length) return;
      ctx.say(me, 'daoche', '對相鄰敵軍比點');
      ctx.attack(cell);
    },
  },

  // 善器、善墨：己方回合收尾時若身旁無敵軍，於隨機空格放置拒馬／刀車
  '1006': builder('1006', '善器', 'juma', '拒馬'),
  '1088': builder('1088', '善墨', 'daoche', '刀車'),

  // 築壘：入場時給己方工事施加據守 1
  '1048': {
    name: '築壘',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const works = unitsOf(ctx, me.owner).filter((i) => CARD_MAP[cardAt(ctx, i)!.defId].structure);
      for (const w of works) ctx.addStatus(cardAt(ctx, w)!, { kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start' } });
      if (works.length) ctx.say(me, '1048', `${works.length} 個己方工事取得據守`);
    },
  },

  // 爭先：登場清掉敵方工事，另按己方工事數給點數加成
  '1240': {
    name: '爭先',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const isWork = (i: number) => !!CARD_MAP[cardAt(ctx, i)!.defId].structure;
      const theirs = unitsOf(ctx, other(me.owner)).filter(isWork);
      for (const t of theirs) ctx.leave(t);
      const mine = unitsOf(ctx, me.owner).filter(isWork).length;
      if (mine) ctx.adjust(me, mine);
      if (theirs.length || mine) ctx.say(me, '1240', `清除 ${theirs.length} 個敵方工事${mine ? `，依己方工事數四邊各 +${mine}` : ''}`);
    },
  },

  // 詐屍：若不是本回合新入場，自己遭翻面後回到原主手中，並留下敵方拒馬
  '1244': {
    name: '詐屍',
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.placedAt === ctx.s.turnNo) return;
      const taker = me.owner;
      ctx.say(me, '1244', '回到原主手中，留下敵方拒馬');
      ctx.returnToHand(cell, me.origin);
      ctx.summon(cell, 'juma', taker, 1, false);
    },
  },

  // ── 6d：護衛、護駕 ──

  // 護衛：身邊友軍遭翻轉時嘗試反攻把它翻回，僅一次。自身翻面便失效
  '1051': {
    name: '護衛',
    onAllyFlipped(ctx, cell, flippedCell) {
      const me = cardAt(ctx, cell)!;
      if (me.flipped || !once(me, '1051:used')) return;
      ctx.say(me, '1051', '反攻把友軍翻回');
      ctx.attack(cell, { only: flippedCell });
    },
  },

  // 護駕：身邊友軍倒戈時嘗試攻回來。每回合最多一次
  '1053': {
    name: '護駕',
    onAllyFlipped(ctx, cell, flippedCell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1053:turn')) return;
      ctx.say(me, '1053', '攻回倒戈的友軍');
      ctx.attack(cell, { only: flippedCell });
    },
  },

  // 礪堅、礪成：（首次）翻轉敵軍後，自己取得護駕
  '1119': temper('1119', '礪堅', true),
  '1118': temper('1118', '礪成', false),

  // 整帆、整編、整旗、整航：入場給予護衛／護駕，自身倒戈或離場即解除
  '1313': rally2('1313', '整帆', 'huwei', (ctx, cell) => [cell, ...ownersAround(ctx, cell, cardAt(ctx, cell)!.owner)], false),
  '1311': rally2('1311', '整編', 'huwei', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner), false),
  '1312': rally2('1312', '整旗', 'huwei', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner), true),
  '1314': rally2('1314', '整航', 'hujia', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner), true),

  // ── 6d：其他 ──

  // 洛神：入場時收回己方上一張出牌。若那張牌已倒向敵方，再獲一次出牌機會
  '1003': {
    name: '洛神',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const uid = ctx.s.effects[me.owner].lastPlayedUid;
      const at = ctx.s.board.findIndex((c, i) => c?.uid === uid && i !== cell);
      if (at < 0) return;
      const defected = cardAt(ctx, at)!.owner !== me.owner;
      ctx.returnToHand(at, me.owner);
      if (defected) ctx.s.effects[me.owner].extraTurn = true;
      ctx.say(me, '1003', defected ? '收回已倒戈到對手那邊的牌，再出一次牌' : '收回己方上一張出牌');
    },
  },

  // 震懾：自己翻轉一名敵軍，讓其他敵單位扣 1 點
  '1135': {
    name: '震懾',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length) return;
      const foes = unitsOf(ctx, other(me.owner));
      for (const f of foes) ctx.adjust(cardAt(ctx, f)!, -1);
      if (foes.length) ctx.say(me, '1135', `其他 ${foes.length} 名敵軍四邊各 -1`);
    },
  },

  // 剛猛、剛烈：自身失去技能時觸發自己／全體友軍的攻擊。鎖定
  '1137': {
    name: '剛猛',
    locked: true,
    onSilenced(ctx, cell) {
      ctx.say(cardAt(ctx, cell)!, '1137', '技能失效，進攻一次');
      ctx.attack(cell);
    },
  },
  '1138': {
    name: '剛烈',
    locked: true,
    onSilenced(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.say(me, '1138', '技能失效，全體己方牌進攻');
      for (const a of unitsOf(ctx, me.owner)) if (cardAt(ctx, a)?.owner === me.owner) ctx.attack(a);
    },
  },

  // 挑釁1、挑釁2：自己周圍尚有空格時，對方若把新單位放在非相鄰格，該敵扣 N 點
  '1106': provoke('1106', 1),
  '1107': provoke('1107', 2),

  // 聲威：自己攻擊並翻面敵人，使己方單位加 1 點。每回合一次
  '1166': {
    name: '聲威',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !oncePerTurn(ctx, me, '1166:turn')) return;
      const mine = unitsOf(ctx, me.owner);
      for (const a of mine) ctx.adjust(cardAt(ctx, a)!, 1);
      ctx.say(me, '1166', `己方 ${mine.length} 張牌四邊各 +1`);
    },
  },

  // 奮威：身旁敵人被翻面後，己方單位加 1 點。每回合一次
  '1167': {
    name: '奮威',
    onAnyFlipped(ctx, cell, flipped, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (prevOwner === me.owner || sideToward(cell, flipped) === null || !oncePerTurn(ctx, me, '1167:turn')) return;
      const mine = unitsOf(ctx, me.owner);
      for (const a of mine) ctx.adjust(cardAt(ctx, a)!, 1);
      ctx.say(me, '1167', `相鄰敵軍被翻面，己方 ${mine.length} 張牌四邊各 +1`);
    },
  },

  // 治軍：並非由手牌打出的敵軍進場後會被翻面
  '1169': {
    name: '治軍',
    onNonHandEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner) return;
      ctx.say(me, '1169', `${CARD_MAP[t.defId].name} 不是從手牌打出，把它翻面`);
      ctx.flip(entered, me.owner, cell);
    },
  },

  // 火神：業炎還在影響敵人時，會傳給後來入場的敵軍。自身翻面後失效
  '1231': {
    name: '火神',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (me.flipped || t.owner === me.owner) return;
      const n = Math.max(0, ...ctx.s.board.map((c) => (c && c !== t && c.owner === t.owner ? c.statuses.find((st) => st.kind === 'yeyan')?.n ?? 0 : 0)));
      if (n && ctx.addStatus(t, { kind: 'yeyan', n })) ctx.say(me, '1231', `業炎傳給 ${CARD_MAP[t.defId].name}`);
    },
  },

  // 斬除：若攻擊原本能翻掉目標，改成將它移出戰場
  '1234': { name: '斬除', removeInsteadOfFlip: true },

  // 斬襲：被這張牌攻擊的單位會離場
  '1239': { name: '斬襲', removeAttacked: true },

  // 主簿1、主簿2：敵軍離場時，隨機給 N 名友軍加 1 點。每回合最多一次
  '1247': clerk('1247', 1),
  '1248': clerk('1248', 2),

  // 締盟：對手下一張牌無論放哪都不能攻擊到回合結束。自身翻面後失效
  '1256': {
    name: '締盟',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].noAttackNextBy = me.uid;
      ctx.say(me, '1256', '對手下一張牌本回合不能進攻');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.noAttackNextBy === cardAt(ctx, cell)!.uid) fx.noAttackNextBy = 0;
    },
  },

  // 內助：登場時於隨機空格召喚同等級的祝融
  '1266': {
    name: '內助',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const at = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (at === undefined) return;
      ctx.say(me, '1266', '召喚祝融');
      const wife = ctx.summon(at, 'zhurong', me.owner, me.level, false);
      if (wife) wife.marks.summoner = me.uid;
    },
  },

  // 隨夫：只跟著召喚者翻面，召喚者離場便跟著離場。鎖定（只對被召喚出來的祝融有效）
  '1267': {
    name: '隨夫',
    locked: true,
    beforeFlipped(ctx, cell) {
      return cardAt(ctx, cell)!.marks.summoner ? '隨夫' : null;
    },
    onAnyFlipped(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      const husband = cardAt(ctx, flipped);
      if (!me.marks.summoner || husband?.uid !== me.marks.summoner || husband.owner === me.owner) return;
      ctx.say(me, '1267', '跟著召喚者翻面');
      ctx.flip(cell, husband.owner, flipped);
    },
    onAnyLeave(ctx, cell, left) {
      const me = cardAt(ctx, cell)!;
      if (!me.marks.summoner || left.uid !== me.marks.summoner) return;
      ctx.say(me, '1267', '召喚者離場，跟著離場');
      ctx.leave(cell);
    },
  },

  // 嘲諷：施壓迫使對方下一張出牌優先放到身旁。自身翻面後失效
  '1279': {
    name: '嘲諷',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].tauntBy = me.uid;
      ctx.say(me, '1279', '對方下一張牌必須打在相鄰格');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.tauntBy === cardAt(ctx, cell)!.uid) fx.tauntBy = 0;
    },
  },

  // 礪艱、礪戰：第二次遭翻面後去掉抖 M（並取得協戰）
  '1324': hardened('1324', '礪艱', false),
  '1325': hardened('1325', '礪戰', true),

  // 門生、門相：友軍新進場在自己／任一己方單位旁邊時，給它幕僚。自身翻面後失效
  '1197': patron('1197', '門生', false),
  '1198': patron('1198', '門相', true),

  // 化身：入場有一半機會在隨機位置召喚一個翻面前會消失的分身，這個分身另有鬼道
  '1384': {
    name: '化身',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.token || ctx.random(2)) return;
      const at = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (at === undefined) return;
      ctx.say(me, '1384', '召喚帶有鬼道的分身');
      const clone = ctx.summon(at, me.defId, me.owner, me.level, true);
      if (clone) clone.marks['gain:1433'] = 1;
    },
  },

  // 離間1、離間2：登場後迫使隨機 N 個相鄰非女性敵人攻擊它們的友軍
  '1488': sow('1488', 1),
  '1489': sow('1489', 2),

  // 戰嚎：隨這回合敵軍遭翻面加點、友軍遭翻面扣點，每名 1 點。每回合最多發動一次（持有者回合結束時結算）
  '1475': {
    name: '戰嚎',
    onAnyFlipped(ctx, cell, _flipped, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (me.marks['1475:t'] !== ctx.s.turnNo + 1) {
        me.marks['1475:t'] = ctx.s.turnNo + 1;
        me.marks['1475:net'] = 0;
      }
      me.marks['1475:net'] += prevOwner === me.owner ? -1 : 1;
    },
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const net = me.marks['1475:t'] === ctx.s.turnNo + 1 ? me.marks['1475:net'] : 0;
      if (!net) return;
      ctx.adjust(me, net);
      ctx.say(me, '1475', `本回合敵我翻面相抵，四邊各 ${net > 0 ? '+' : ''}${net}`);
    },
  },

  // 盟主：登場按相鄰友軍數提高己方手牌點數，每失去一名友軍則扣回 1
  '1554': {
    name: '盟主',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ownersAround(ctx, cell, me.owner).length;
      if (!n) return;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, n);
      me.marks['1554:left'] = n;
      ctx.say(me, '1554', `依相鄰友軍數，己方手牌四邊各 +${n}`);
    },
    onAnyFlipped(ctx, cell, flipped, prevOwner) {
      lose(ctx, cell, prevOwner === cardAt(ctx, cell)!.owner && flipped !== cell);
    },
    onAnyLeave(ctx, cell, left) {
      lose(ctx, cell, left.owner === cardAt(ctx, cell)!.owner);
    },
  },

  // ───────── 依武將分開的補案（技能 ID 為「參考 ID-武將 id」，見 level-skill-supplements.ts） ─────────

  // 魏屏（曹操）：首次受攻擊時，每有一名相鄰的己方魏將，本次防守邊 +1（最多 +2）
  '1192-caocao': firstBoost('1192-caocao', '魏屏', (ctx, a) => {
    const me = cardAt(ctx, a.target)!;
    return Math.min(2, ownersAround(ctx, a.target, me.owner).filter((n) => factionAt(ctx, n) === 'wei').length);
  }),

  // 留香（荀彧）：自己被翻面時，原本相鄰的己方牌各自最弱的一邊 +1
  '1192-xunyu': {
    name: '留香',
    onFlipped(ctx, cell, prevOwner) {
      const allies = ownersAround(ctx, cell, prevOwner);
      if (!allies.length) return;
      for (const a of allies) ctx.adjust(cardAt(ctx, a)!, 1, [weakestSide(ctx, a)]);
      ctx.say(cardAt(ctx, cell)!, '1192-xunyu', `${allies.length} 名相鄰友軍最弱的一邊 +1`);
    },
  },

  // 保身（賈詡）：首次受攻擊時，若攻擊邊比防守邊高 2 點以上，本次防守邊 +2
  '1192-jiaxu': firstBoost('1192-jiaxu', '保身', (_ctx, a) => (a.atk - a.def >= 2 ? 2 : 0)),

  // 民望（劉備）：登場時若己方手牌比對手少，抽 1 張
  '1192-liubei': {
    name: '民望',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.s.hands[me.owner].length >= ctx.s.hands[other(me.owner)].length) return;
      const got = ctx.draw(me.owner, 1);
      ctx.say(me, '1192-liubei', got ? '手牌比對手少，抽 1 張' : '手牌比對手少，但牌庫已空');
    },
  },

  // 八陣（諸葛亮）：首次受攻擊時，本次防守邊改用自己四邊中最高的點數
  '1192-zhugeliang': {
    name: '八陣',
    modifyDefense(ctx, a) {
      const me = cardAt(ctx, a.target)!;
      if (!once(me, '1192-zhugeliang:first')) return;
      const best = ctx.stat(a.target, highestSide(ctx, a.target));
      if (best <= a.def) return;
      a.def = best;
      ctx.say(me, '1192-zhugeliang', `這次防守的邊改為 ${best}`);
    },
  },

  // 據江（孫權）：首次受攻擊時，若自己在角落，本次防守邊 +2
  '1192-sunquan': firstBoost('1192-sunquan', '據江', (_ctx, a) => (CORNERS.has(a.target) ? 2 : 0)),

  // 直諫（張昭）：相鄰敵軍中總點數最高的一張，朝向自己的邊 −1
  '1192-zhangzhao': {
    name: '直諫',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (!foes.length) return;
      const top = foes.reduce((a, b) => (ctx.total(b) > ctx.total(a) ? b : a));
      ctx.adjust(cardAt(ctx, top)!, -1, [sideToward(top, cell)!]);
      ctx.say(me, '1192-zhangzhao', `${CARD_MAP[cardAt(ctx, top)!.defId].name} 朝向自己的一邊 -1`);
    },
  },

  // 四世（袁紹）：首次受攻擊時，每有一名相鄰且帶幕僚或幕簾的己方牌，本次防守邊 +1（最多 +2）
  '1192-yuanshao': firstBoost('1192-yuanshao', '四世', (ctx, a) => {
    const me = cardAt(ctx, a.target)!;
    return Math.min(2, ownersAround(ctx, a.target, me.owner).filter((n) => hasAdvisor(ctx, cardAt(ctx, n)!)).length);
  }),

  // 橫槊（曹操）：登場時若翻轉至少一張敵牌，相鄰的己方魏將各自最弱的一邊 +1
  '1195-caocao': onEntryFlip('1195-caocao', '橫槊', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const wei = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === 'wei');
    if (!wei.length) return;
    for (const n of wei) ctx.adjust(cardAt(ctx, n)!, 1, [weakestSide(ctx, n)]);
    ctx.say(me, '1195-caocao', `${wei.length} 名相鄰魏將最弱的一邊 +1`);
  }),

  // 王佐（荀彧）：己方總點數最低的一張手牌四邊各 +1
  '1195-xunyu': {
    name: '王佐',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[me.owner];
      if (!hand.length) return;
      const low = hand.reduce((a, b) => (ctx.handTotal(b) < ctx.handTotal(a) ? b : a));
      ctx.adjust(low, 1);
      ctx.say(me, '1195-xunyu', `手牌 ${CARD_MAP[low.defId].name} 四邊各 +1`);
    },
  },

  // 毒計（賈詡）：登場時若翻轉至少一張敵牌，對手隨機一張手牌四邊各 −1
  '1195-jiaxu': onEntryFlip('1195-jiaxu', '毒計', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const t = ctx.pick(ctx.s.hands[other(me.owner)]);
    if (!t) return;
    ctx.adjust(t, -1);
    ctx.say(me, '1195-jiaxu', '對手一張手牌四邊各 -1');
  }),

  // 託孤（劉備）：自己被翻面時，原持有方抽 1 張，抽到的牌四邊各 +1
  '1195-liubei': {
    name: '託孤',
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!ctx.draw(prevOwner, 1)) return;
      const hand = ctx.s.hands[prevOwner];
      ctx.adjust(hand[hand.length - 1], 1);
      ctx.say(me, '1195-liubei', '原持有方抽 1 張，抽到的牌四邊各 +1');
    },
  },

  // 空城（諸葛亮）：第一次將被比點翻面時，若翻它的牌是唯一和自己相鄰的牌，改為不翻面
  '1195-zhugeliang': {
    name: '空城',
    beforeFlipped(ctx, cell, by) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, '1195-zhugeliang:first')) return null;
      const around = adjacentCells(cell).filter((n) => cardAt(ctx, n));
      if (around.length !== 1 || around[0] !== by) return null;
      ctx.say(me, '1195-zhugeliang', '只有進攻它的牌相鄰，不會被翻面');
      return '空城';
    },
  },

  // 坐鎮（孫權）：己方回合結束時，若場上有浸水的敵軍，自己最弱的一邊 +1（最多累計 +2）
  '1195-sunquan': {
    name: '坐鎮',
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const used = me.marks['1195-sunquan:n'] ?? 0;
      if (used >= 2) return;
      if (!unitsOf(ctx, other(me.owner)).some((n) => ctx.hasStatus(cardAt(ctx, n)!, 'jinshui'))) return;
      me.marks['1195-sunquan:n'] = used + 1;
      ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
      ctx.say(me, '1195-sunquan', '有敵軍浸水，最弱的一邊 +1');
    },
  },

  // 輔弼（張昭）：帶幕僚或幕簾的己方牌各自最弱的一邊 +1
  '1195-zhangzhao': {
    name: '輔弼',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const targets = [...unitsOf(ctx, me.owner, cell), cell].filter((n) => hasAdvisor(ctx, cardAt(ctx, n)!));
      if (!targets.length) return;
      for (const n of targets) ctx.adjust(cardAt(ctx, n)!, 1, [weakestSide(ctx, n)]);
      ctx.say(me, '1195-zhangzhao', `${targets.length} 名帶幕僚的己方牌最弱的一邊 +1`);
    },
  },

  // 怒喝（張飛）：登場時若翻轉至少一張敵牌，相鄰且沒被翻的敵軍朝向自己的邊 −1
  '1403-zhangfei': onEntryFlip('1403-zhangfei', '怒喝', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const foes = ownersAround(ctx, cell, other(me.owner)).filter((n) => !flipped.includes(n));
    if (!foes.length) return;
    for (const f of foes) ctx.adjust(cardAt(ctx, f)!, -1, [sideToward(f, cell)!]);
    ctx.say(me, '1403-zhangfei', `${foes.length} 名相鄰敵軍朝向自己的一邊 -1`);
  }),

  // 抬櫬（龐德）：自己被比點翻面時，翻它的那張牌朝向自己的邊 −2
  '1403-pangde': {
    name: '抬櫬',
    onFlipped(ctx, cell, _prev, by) {
      const t = by === cell ? null : cardAt(ctx, by);
      const side = sideToward(by, cell);
      if (!t || side === null) return;
      ctx.adjust(t, -2, [side]);
      ctx.say(cardAt(ctx, cell)!, '1403-pangde', `${CARD_MAP[t.defId].name} 朝向自己的一邊 -2`);
    },
  },
};

// ───────── 6b 的共用寫法 ─────────

function legacy(id: string, name: string, allies: boolean, drawOne: boolean): SkillHandler {
  return {
    name,
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 2)) return;
      const to = me.owner;
      for (const c of ctx.s.hands[to]) ctx.adjust(c, 1);
      if (allies) for (const a of unitsOf(ctx, to, cell)) ctx.adjust(cardAt(ctx, a)!, 1);
      if (drawOne) ctx.draw(to, 1);
      ctx.say(me, id, `翻面者的手牌${allies ? '與友軍' : ''}四邊各 +1${drawOne ? '，並抽一張' : ''}`);
    },
  };
}

function delegate(id: string, name: string, drawOne: boolean): SkillHandler {
  return {
    name,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner !== me.owner) return;
      ctx.adjust(t, 1);
      if (drawOne) ctx.draw(me.owner, 1);
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 四邊各 +1${drawOne ? '，抽一張' : ''}`);
    },
  };
}

function rally(id: string, name: string, drawOne: boolean): SkillHandler {
  return {
    name,
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length) return;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, 1);
      if (drawOne) ctx.draw(me.owner, 1);
      ctx.say(me, id, `己方手牌四邊各 +1${drawOne ? '，抽一張' : ''}`);
    },
  };
}

function charm(id: string, name: string, adjacentOnly: boolean): SkillHandler {
  return {
    name,
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = adjacentOnly ? ownersAround(ctx, cell, me.owner).length : unitsOf(ctx, me.owner, cell).length;
      if (n >= 2 && ctx.draw(me.owner, 1)) ctx.say(me, id, '抽一張');
    },
  };
}

function tyranny(id: string, n: number): SkillHandler {
  return {
    name: `暴政${n}`,
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, `${id}:done`)) return;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, -n);
      ctx.say(me, id, `翻面者的手牌四邊各 -${n}`);
    },
  };
}

function rouse(id: string, name: string, adjacentOnly: boolean): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = adjacentOnly ? ownersAround(ctx, cell, me.owner) : unitsOf(ctx, me.owner, cell);
      if (!allies.length) return;
      ctx.say(me, id, `${allies.length} 名友軍立即進攻`);
      for (const a of allies) if (cardAt(ctx, a)?.owner === me.owner) ctx.attack(a);
    },
  };
}

function ambushFire(id: string, n: number): SkillHandler {
  return {
    name: `伏火${n}`,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner || sideToward(cell, entered) === null || !once(me, `${id}:used`)) return;
      ctx.addStatus(t, { kind: 'yeyan', n });
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 中業炎 ${n}，並受到相鄰己方牌進攻`);
      for (const a of ownersAround(ctx, entered, me.owner)) {
        if (cardAt(ctx, entered)?.owner !== t.owner) break;
        ctx.attack(a, { only: entered });
      }
      return cardAt(ctx, entered)?.owner === me.owner;
    },
  };
}

function revenge(id: string, n: number): SkillHandler {
  return {
    name: `雪恨${n}`,
    onOpponentTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.s.effects[me.owner].lostAt !== ctx.s.turnNo + 1) return;
      const pool = unitsOf(ctx, me.owner);
      ctx.say(me, id, '有友軍被翻走，己方牌進攻');
      for (let k = 0; k < n && pool.length; k++) ctx.attack(pool.splice(ctx.random(pool.length), 1)[0]);
    },
  };
}

function resign(id: string, n: number): SkillHandler {
  return {
    name: `辭薦${n}`,
    locked: true,
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      const got = ctx.draw(prevOwner, n);
      ctx.say(me, id, `原持有方抽 ${got} 張，自己離場`);
      ctx.leave(cell);
    },
  };
}

function deathMark(ctx: SkillContext, cell: number) {
  const me = cardAt(ctx, cell)!;
  if (!me.marks['1054:leave']) return;
  ctx.say(me, '1054', '離場');
  ctx.leave(cell);
}

function heir(id: string, to: string, toName: string): SkillHandler {
  return {
    name: '犬子',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.say(me, id, `改由${toName}取代自己`);
      ctx.transform(me, to, me.level);
      return '犬子';
    },
  };
}

function martyr(id: string, name: string, n: number, drawOne: boolean): SkillHandler {
  return {
    name,
    locked: true,
    beforeFlipped(ctx, cell, by) {
      const me = cardAt(ctx, cell)!;
      const attacker = cardAt(ctx, by);
      if (attacker && by !== cell) ctx.adjust(attacker, -n);
      if (drawOne) ctx.draw(me.owner, 1);
      ctx.say(me, id, `進攻它的牌四邊各 -${n}，自己離場${drawOne ? '並抽一張' : ''}`);
      ctx.leave(cell);
      return name;
    },
  };
}

function rescue(id: string, name: string, onlyOnce: boolean): SkillHandler {
  return {
    name,
    onAllyFlipped(ctx, cell, flippedCell) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, flippedCell);
      if (me.flipped || !t || t.placedAt === ctx.s.turnNo || t.token || CARD_MAP[t.defId].structure) return;
      if (onlyOnce && !once(me, `${id}:used`)) return;
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 送回原持有者手牌`);
      ctx.returnToHand(flippedCell, t.origin);
    },
  };
}

function dirge(id: string, name: string, onlyOnce: boolean): SkillHandler {
  return {
    name,
    onAllyFlipped(ctx, cell, flippedCell) {
      const me = cardAt(ctx, cell)!;
      if (!cardAt(ctx, flippedCell)) return;
      if (onlyOnce && !once(me, `${id}:used`)) return;
      ctx.say(me, id, '被翻走的友軍改為離場');
      ctx.leave(flippedCell);
    },
  };
}

function bind(id: string, n: number): SkillHandler {
  return {
    name: `纏縛${n}`,
    onFlipped(ctx, cell, _prev, by) {
      const me = cardAt(ctx, cell)!;
      const attacker = cardAt(ctx, by);
      if (!attacker || sideToward(cell, by) === null || !once(me, `${id}:done`)) return;
      ctx.adjust(attacker, -n);
      ctx.say(me, id, `進攻它的 ${CARD_MAP[attacker.defId].name} 四邊各 -${n}`);
    },
  };
}

function drawOnEnter(ctx: SkillContext, cell: number, id: string, n: number) {
  const me = cardAt(ctx, cell)!;
  const got = ctx.draw(me.owner, n);
  ctx.say(me, id, got ? `抽 ${got} 張` : '手牌已滿或牌庫已空');
}

function exhaust(id: string, n: number): SkillHandler {
  return {
    name: `力竭${n}`,
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, -n);
      ctx.say(me, id, `四邊各 -${n}`);
    },
  };
}

function removeHongyan(id: string, name: string, adjacentOnly: boolean): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool = adjacentOnly ? adjacentCells(cell) : [...Array(9).keys()].filter((i) => i !== cell);
      const hit = pool.filter((i) => {
        const c = cardAt(ctx, i);
        return c && ctx.hasStatus(c, 'hongyan');
      });
      for (const t of hit) ctx.leave(t);
      if (hit.length) ctx.say(me, id, `移除 ${hit.length} 名帶紅顏的牌`);
    },
  };
}


// ───────── 6c 的共用寫法 ─────────

function wander(id: string, name: string, enemyOnly: boolean): SkillHandler {
  return {
    name,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (me.placedAt === ctx.s.turnNo || sideToward(cell, entered) === null) return;
      if (enemyOnly && cardAt(ctx, entered)!.owner === me.owner) return;
      const dest = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (dest === undefined) return;
      ctx.say(me, id, '轉往空格重新登場');
      ctx.reenter(cell, dest);
    },
  };
}

function loyal(id: string, name: string, removeIfNew: boolean): SkillHandler {
  return {
    name,
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.placedAt === ctx.s.turnNo) {
        if (!removeIfNew) return null;
        ctx.say(me, id, '本回合登場，改為移除自身');
        ctx.leave(cell);
        return name;
      }
      const spots = [...new Set(unitsOf(ctx, me.owner, cell).flatMap((a) => adjacentCells(a)))].filter((i) => i !== cell && !cardAt(ctx, i));
      const dest = ctx.pick(spots);
      if (dest === undefined) return null;
      ctx.say(me, id, '改在友軍相鄰的空格重新登場');
      ctx.reenter(cell, dest);
      return cardAt(ctx, cell) ? null : name;
    },
  };
}

function snare(id: string, name: string, adjacentOnly: boolean): SkillHandler {
  return {
    name,
    onUnitMoved(ctx, cell, moved) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, moved);
      if (!t || t.owner === me.owner || (adjacentOnly && sideToward(cell, moved) === null)) return;
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 移動，把它翻面`);
      ctx.flip(moved, me.owner, cell);
    },
  };
}

// ───────── 6d 的共用寫法 ─────────

function builder(id: string, name: string, defId: string, label: string): SkillHandler {
  return {
    name,
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ownersAround(ctx, cell, other(me.owner)).length) return;
      const at = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (at === undefined) return;
      ctx.say(me, id, `空格出現${label}`);
      ctx.summon(at, defId, me.owner, 1, false);
    },
  };
}

function temper(id: string, name: string, onlyFirst: boolean): SkillHandler {
  return {
    name,
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || (onlyFirst && !once(me, `${id}:done`))) return;
      if (ctx.addStatus(me, { kind: 'hujia', n: 1 })) ctx.say(me, id, '取得護駕');
    },
  };
}

function rally2(id: string, name: string, kind: 'huwei' | 'hujia', targets: (ctx: SkillContext, cell: number) => number[], withHand: boolean): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const cards = [...targets(ctx, cell).map((i) => cardAt(ctx, i)!), ...(withHand ? ctx.s.hands[me.owner] : [])];
      let n = 0;
      for (const c of cards) if (ctx.addStatus(c, { kind, n: 1, source: me.uid })) n++;
      if (n) ctx.say(me, id, `${n} 張己方牌${withHand ? '與手牌' : ''}取得${kind === 'huwei' ? '護衛' : '護駕'}`);
    },
  };
}

function provoke(id: string, n: number): SkillHandler {
  return {
    name: `挑釁${n}`,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner || sideToward(cell, entered) !== null || !emptySides(ctx, cell).length) return;
      ctx.adjust(t, -n);
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 沒有打在相鄰格，四邊各 -${n}`);
    },
  };
}

function clerk(id: string, n: number): SkillHandler {
  return {
    name: `主簿${n}`,
    onAnyLeave(ctx, cell, left) {
      const me = cardAt(ctx, cell)!;
      if (left.owner === me.owner || !oncePerTurn(ctx, me, `${id}:turn`)) return;
      const pool = unitsOf(ctx, me.owner);
      let hit = 0;
      for (let k = 0; k < n && pool.length; k++) {
        ctx.adjust(cardAt(ctx, pool.splice(ctx.random(pool.length), 1)[0])!, 1);
        hit++;
      }
      if (hit) ctx.say(me, id, `敵軍離場，${hit} 名友軍四邊各 +1`);
    },
  };
}

function hardened(id: string, name: string, gainCoop: boolean): SkillHandler {
  return {
    name,
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 2)) return;
      me.marks['off:1320'] = 1;
      if (gainCoop) me.marks['gain:1116'] = 1;
      ctx.say(me, id, gainCoop ? '去掉抖M，取得協戰' : '去掉抖M');
    },
  };
}

function patron(id: string, name: string, nearAnyAlly: boolean): SkillHandler {
  return {
    name,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (me.flipped || t.owner !== me.owner) return;
      const near = nearAnyAlly
        ? ownersAround(ctx, entered, me.owner).length > 0
        : sideToward(cell, entered) !== null;
      if (near && ctx.addStatus(t, { kind: 'muliao', n: 1 })) ctx.say(me, id, `${CARD_MAP[t.defId].name} 取得幕僚`);
    },
  };
}

function sow(id: string, n: number): SkillHandler {
  return {
    name: `離間${n}`,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool = ownersAround(ctx, cell, other(me.owner)).filter((f) => !CARD_MAP[cardAt(ctx, f)!.defId].female);
      let k = 0;
      for (; k < n && pool.length; k++) {
        const f = pool.splice(ctx.random(pool.length), 1)[0];
        if (cardAt(ctx, f)?.owner === other(me.owner)) ctx.attack(f, { forcedTo: me.owner });
      }
      if (k) ctx.say(me, id, `迫使 ${k} 名相鄰敵軍進攻它們的友軍`);
    },
  };
}

/** 盟主：失去一名友軍時，扣回一點先前給的手牌加成 */
function lose(ctx: SkillContext, cell: number, lost: boolean) {
  const me = cardAt(ctx, cell)!;
  if (!lost || !me.marks['1554:left']) return;
  me.marks['1554:left']--;
  for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, -1);
  ctx.say(me, '1554', '失去一名友軍，己方手牌四邊各 -1');
}

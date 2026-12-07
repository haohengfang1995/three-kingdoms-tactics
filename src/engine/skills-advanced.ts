import { CARD_MAP } from './cards';
import { adjacentCells, CORNERS, EDGE_MIDS, neighbor, opposite, other, SIDES, sideToward } from './board';
import {
  cardAt, firstDefense, lowestTotal, once, ownersAround, selfStatus, weakestSide, yeyan,
  type SkillContext, type SkillHandler,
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
      ctx.say(me, id, `${text}，各邊 ${n > 0 ? '+' : ''}${n}`);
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
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 各邊 ${n > 0 ? '+' : ''}${n}`);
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
      ctx.say(me, id, `移除 ${removed} 名有幕僚的敵人，自己取得幕僚`);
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
      ctx.say(me, id, `各邊 +${n}`);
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
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 失去技能`);
    },
  };
}

/** 連鎖系列：入場給指定的牌連鎖 */
const chainTo = (id: string, name: string, targets: (ctx: SkillContext, cell: number) => number[]) =>
  grant(id, name, 'chain', targets, '個單位取得連鎖');

/** 防守時第一次受攻擊 +1 的補案 */
const firstGuard = firstDefense;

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
      if (hit) ctx.say(me, id, `${hit} 名敵人浸水到回合結束`);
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
      if (hit) ctx.say(me, id, `隨機 ${hit} 個己方單位或手牌各邊 +1`);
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
      ctx.say(me, '1001', '上一張出的牌最弱的邊 +1');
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
      ctx.say(me, '1056', '原陣營相鄰最弱的一張各邊 +1，到該方下回合開始');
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
      ctx.say(me, '1086', '最弱的相鄰敵人朝向自己的邊 -1');
    },
  },

  // 破浪 1105 已在 Lv1；固壘：登場當步至少翻面一張敵牌時，使身邊沒有被翻面的己方牌中最弱的一張各邊 +1
  '1109': onEntryFlip('1109', '固壘', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
    if (!allies.length) return;
    ctx.adjust(cardAt(ctx, lowestTotal(ctx, allies))!, 1);
    ctx.say(me, '1109', '身邊最弱的友軍各邊 +1');
  }),

  // 見機：若自己面向至少一個空格，選擇對著空格的最低邊值，使該邊 +1
  '1110': {
    name: '見機',
    onEnter(ctx, cell) {
      const open = emptySides(ctx, cell);
      if (!open.length) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, [weakestSide(ctx, cell, open)]);
      ctx.say(me, '1110', '朝向空格的最低邊 +1');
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
      ctx.say(me, '1187', center && center.owner !== me.owner ? '朝向中央的邊 +1，中央敵牌朝向自己的邊 -1' : '朝向中央的邊 +1');
    },
  },

  // 整軍令：登場時若翻轉至少一張敵牌，己方總點數最低的一張手牌四邊各 +2，到己方接下來第 3 個回合開始時消失
  '1195': onEntryFlip('1195', '整軍令', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const hand = ctx.s.hands[me.owner];
    if (!hand.length) return;
    const low = hand.reduce((a, b) => (ctx.handTotal(b) < ctx.handTotal(a) ? b : a));
    ctx.addStatus(low, { kind: 'buff', n: 2, until: { player: me.owner, phase: 'start', count: 3 } });
    ctx.say(me, '1195', `手牌 ${CARD_MAP[low.defId].name} 各邊 +2（暫時）`);
  }),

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
      ctx.say(me, '1228', '唯一的相鄰敵牌朝向自己的邊 -1');
    },
  },

  // 煙隙：登場當步，若攻擊的目標和自己以外的己方牌相鄰，本次攻擊邊 +1
  '1229': {
    name: '煙隙',
    modifyAttack(ctx, a) {
      const me = cardAt(ctx, a.from)!;
      if (!a.entering || !ownersAround(ctx, a.target, me.owner).some((n) => n !== a.from)) return;
      a.atk += 1;
      ctx.say(me, '1229', '本次攻擊邊 +1');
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
    ctx.say(me, '1230', '後方敵牌最弱的邊 -1');
  }),

  // 薪傳：登場回合結束時，若身邊仍有敵牌，給一張相鄰友軍面向空格的最低邊值 +1
  '1232': onEntryTurnEnd('1232', '薪傳', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    if (!ownersAround(ctx, cell, other(me.owner)).length) return;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => emptySides(ctx, n).length);
    if (!allies.length) return;
    const a = lowestTotal(ctx, allies);
    ctx.adjust(cardAt(ctx, a)!, 1, [weakestSide(ctx, a, emptySides(ctx, a))]);
    ctx.say(me, '1232', '相鄰友軍朝向空格的最低邊 +1');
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
      ctx.say(me, '1250', '相鄰最弱的友軍最弱邊 +2');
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
    ctx.say(cardAt(ctx, cell)!, '1273', '翻過來的牌朝向空格的最低邊 +1');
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
      ctx.say(me, '1377', '同排最弱的友軍最弱邊 +1');
    },
  },

  // 撼陣：登場時若至少翻面一名敵人，給自己與一張相鄰、仍由己方控制且未被本步翻轉的牌各自最弱邊 +1
  '1403': onEntryFlip('1403', '撼陣', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
    if (allies.length) {
      const a = lowestTotal(ctx, allies);
      ctx.adjust(cardAt(ctx, a)!, 1, [weakestSide(ctx, a)]);
    }
    ctx.say(me, '1403', allies.length ? '自己與一名友軍最弱的邊各 +1' : '最弱的邊 +1');
  }),

  // 覆算：若己方手牌少於敵方，令己方最左手牌的最低邊值 +1
  '1422': {
    name: '覆算',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[me.owner];
      if (!hand.length || hand.length >= ctx.s.hands[other(me.owner)].length) return;
      ctx.adjust(hand[0], 1, handWeakest(ctx, hand[0]));
      ctx.say(me, '1422', '最左手牌的最低邊 +1');
    },
  },

  // 迴護：首次遇到敵方攻擊，若自己背面有己方牌，該次比點的防守邊 +1
  '1425': firstGuard('1425', '迴護', (ctx, a) => {
    const back = neighbor(a.target, opposite(a.defSide));
    return back !== null && cardAt(ctx, back)?.owner === cardAt(ctx, a.target)!.owner;
  }),

  // 列陣：給同一橫排總點數最低的一張其他己方牌，面向該排空格的一邊 +1
  '1435': {
    name: '列陣',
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
      ctx.say(me, '1476', '最弱的邊 +1');
    },
  },

  // 壓道：登場當步攻擊時，若目標正後方是空格，本次攻擊邊 +1
  '1477': {
    name: '壓道',
    modifyAttack(ctx, a) {
      const back = neighbor(a.target, a.atkSide);
      if (!a.entering || back === null || cardAt(ctx, back)) return;
      a.atk += 1;
      ctx.say(cardAt(ctx, a.from)!, '1477', '目標後方是空格，本次攻擊邊 +1');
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
      ctx.say(me, '1555', '不同陣營的相鄰友軍朝向自己的邊 +1');
    },
  },

  // 列席：登場回合結束時，若身邊有兩種以上陣營的己方牌，自己最弱邊 +1
  '1556': onEntryTurnEnd('1556', '列席', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    if (new Set(ownersAround(ctx, cell, me.owner).map((n) => factionAt(ctx, n))).size < 2) return;
    ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
    ctx.say(me, '1556', '最弱的邊 +1');
  }),

  // 振旗：登場時翻轉至少一張敵牌後，給未被本步翻轉且最弱的相鄰己方牌各邊 +1
  '1557': onEntryFlip('1557', '振旗', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
    if (!allies.length) return;
    ctx.adjust(cardAt(ctx, lowestTotal(ctx, allies))!, 1);
    ctx.say(me, '1557', '最弱的相鄰友軍各邊 +1');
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
      ctx.say(me, '1834', '原陣營同排最弱的一張最弱邊 +2');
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
      ctx.say(me, '1882', '最弱的相鄰蜀將最弱邊 +2');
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
      ctx.say(me, '1014', `己方手牌各邊 +1${got ? '，抽 1 張' : ''}`);
    },
  },

  // 定論：登場會清掉場上所有敵軍的技能
  '1022': grant('1022', '定論', 'silence', (ctx, cell) => unitsOf(ctx, other(cardAt(ctx, cell)!.owner)), '名敵軍技能失效'),

  // 據守2：抵抗翻面，持續到兩回合內（持有者第 2 次回合開始前）
  '1042': selfStatus('1042', '據守2', (_ctx, me) => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start', count: 2 } }), '抵抗翻面兩回合'),

  // 鼓舞2：入場時場上友軍加 2 點
  '1071': {
    name: '鼓舞2',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = unitsOf(ctx, me.owner, cell);
      for (const a of allies) ctx.adjust(cardAt(ctx, a)!, 2);
      if (allies.length) ctx.say(me, '1071', `場上 ${allies.length} 張友軍各邊 +2`);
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
    ctx.s.board.flatMap((c, i) => (c && i !== cell && CARD_MAP[c.defId].faction === 'qun' ? [i] : [])), '名群雄單位技能失效'),

  // 磨礪：自己每打完一次攻擊，加 1 點
  '1117': {
    name: '磨礪',
    afterAttack(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1);
      ctx.say(me, '1117', '攻擊後各邊 +1');
    },
  },

  // 突圍：入場按相鄰敵人數給自己加點
  '1121': enterBoost('1121', '突圍', (ctx, cell) => ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)).length, '依相鄰敵人數'),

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
      if (!ctx.hasStatus(t, 'jushou')) return;
      t.statuses = t.statuses.filter((st) => st.kind !== 'jushou');
      ctx.say(cardAt(ctx, a.from)!, '1143', `去除 ${CARD_MAP[t.defId].name} 的據守`);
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
  '1178': grant('1178', '安營', thisTurnGuard, (_ctx, cell) => [cell], '個單位本回合免於翻面'),
  // 陳營：本卡進場的那一回合，自己及相鄰友軍免於翻面
  '1179': grant('1179', '陳營', thisTurnGuard, (ctx, cell) => [cell, ...ownersAround(ctx, cell, cardAt(ctx, cell)!.owner)], '個單位本回合免於翻面'),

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
      ctx.say(me, '1361', '對方下一張牌失去技能');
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
  '1632': { ...grant('1632', '陷誣', 'silence', (ctx, cell) => ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)), '名相鄰敵人失去技能'), locked: true },

  // 狙擊：遠隔且比較弱的敵人被打到時，失去所有技能
  '1815': {
    name: '狙擊',
    modifyAttack(ctx, a) {
      if (a.adjacent || a.def >= a.atk) return;
      const t = cardAt(ctx, a.target)!;
      if (ctx.addStatus(t, { kind: 'silence', n: 1 })) ctx.say(cardAt(ctx, a.from)!, '1815', `${CARD_MAP[t.defId].name} 失去所有技能`);
    },
  },

  // 威懾：在身邊登場的敵人扣 2 點。敵方回合收尾時，身旁敵人再扣 1 點
  '1833': {
    ...greet('1833', '威懾', true, -2),
    onOpponentTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      for (const f of foes) ctx.adjust(cardAt(ctx, f)!, -1);
      if (foes.length) ctx.say(me, '1833', `${foes.length} 名身旁敵人各邊 -1`);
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
};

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
      ctx.say(me, id, `各邊 -${n}`);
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
      if (hit.length) ctx.say(me, id, `移除 ${hit.length} 名持有紅顏的單位`);
    },
  };
}


import { CARD_MAP } from '../cards';
import { adjacentCells, neighbor, other, SIDES, sideToward } from '../board';
import { cardAt, drawNote, firstDefense, once, oncePerTurn, ownersAround, signed, statusEach, type Attack, type SkillContext, type SkillHandler } from '../skill-kit';
import type { CardInstance, Player, Side, Status, StatusKind } from '../types';

/**
 * 技能共用的產生函式與小工具：同一系列、只差數值或範圍的技能（威嚇1／威嚇2、連索／連橫等）由這裡產生。
 * 各分類檔（enter.ts 等）從這裡取用。
 */

// ───────── 小工具 ─────────

/** p 在場上的單位格子 */
export const unitsOf = (ctx: SkillContext, p: Player, except?: number) =>
  ctx.s.board.flatMap((c, i) => (c && c.owner === p && i !== except ? [i] : []));
export const emptySides = (ctx: SkillContext, cell: number) =>
  SIDES.filter((sd) => {
    const n = neighbor(cell, sd);
    return n !== null && !cardAt(ctx, n);
  });
export const handWeakest = (ctx: SkillContext, card: CardInstance, count = 1): Side[] =>
  [...SIDES].sort((a, b) => ctx.handSide(card, a) - ctx.handSide(card, b)).slice(0, count);
export const highestSide = (ctx: SkillContext, cell: number) =>
  SIDES.reduce((a, b) => (ctx.stat(cell, b) > ctx.stat(cell, a) ? b : a));
export const factionAt = (ctx: SkillContext, cell: number) => CARD_MAP[cardAt(ctx, cell)!.defId].faction;
/** 進場那一回合免於翻面：據守到持有者下一次出牌前，涵蓋對手緊接著的回應（安營、陳營） */
export const thisTurnGuard = (me: CardInstance): Status => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start' } });
/** 翻面次數達到 n 時回傳 true（第二次遭翻面等） */
export const nthFlip = (card: CardInstance, n: number) => card.flipped === n;

/** 登場時：給自己 n 點 */
export function enterBoost(id: string, name: string, amount: (ctx: SkillContext, cell: number) => number, text: string): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = amount(ctx, cell);
      if (!n) return;
      ctx.adjust(me, n);
      ctx.say(me, id, `${text}，四邊各 ${signed(n)}`);
    },
  };
}

/** 有單位進場到相鄰格時，調整那張牌的點數（威嚇、陣勢） */
export function greet(id: string, name: string, enemy: boolean, n: number): SkillHandler {
  return {
    name,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (sideToward(cell, entered) === null || (t.owner !== me.owner) !== enemy) return;
      ctx.adjust(t, n);
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 四邊各 ${signed(n)}`);
    },
  };
}

/** 登場時讓指定的牌取得狀態；status 可依持有者產生（例如到持有者回合結束） */
export function grant(id: string, name: string, status: StatusKind | ((me: CardInstance) => Status), targets: (ctx: SkillContext, cell: number) => number[], text: string): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const st = typeof status === 'string' ? { kind: status, n: 1 } : status(me);
      const n = statusEach(ctx, targets(ctx, cell), () => ({ ...st }));
      if (n) ctx.say(me, id, `${n} ${text}`);
    },
  };
}

/** 攬權、篡權的戰報：被移除的牌和它身上的狀態，例如「曹操（幕簾）」 */
export function seizedName(ctx: SkillContext, cell: number): string {
  const c = cardAt(ctx, cell)!;
  const kinds = [ctx.hasStatus(c, 'muliao') && '幕僚', ctx.hasStatus(c, 'mulian') && '幕簾'].filter(Boolean);
  return `${CARD_MAP[c.defId].name}（${kinds.join('、')}）`;
}

/** 攬權N、篡權：隨機移除 n 個有幕僚或幕簾的敵人，成功才給自己幕僚 */
export function seize(id: string, name: string, n: number, adjacentOnly: boolean): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool = (adjacentOnly ? adjacentCells(cell) : [...Array(9).keys()]).filter((i) => {
        const c = cardAt(ctx, i);
        return c && c.owner !== me.owner && (ctx.hasStatus(c, 'muliao') || ctx.hasStatus(c, 'mulian'));
      });
      const removed: string[] = [];
      for (let k = 0; k < n && pool.length; k++) {
        const t = pool.splice(ctx.random(pool.length), 1)[0];
        removed.push(seizedName(ctx, t));
        ctx.leave(t);
      }
      if (!removed.length) return;
      ctx.say(me, id, `移除 ${removed.join('、')}，${ctx.addStatus(me, { kind: 'muliao', n: 1 }) ? '自己取得幕僚' : '但自己沒能取得幕僚'}`);
    },
  };
}

/** 斬獲N：每當自己翻掉敵軍時，自身加 N 點 */
export function spoils(id: string, n: number): SkillHandler {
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
export function silenceEntrant(id: string, name: string, cond: (ctx: SkillContext, cell: number, entered: number) => boolean, onlyFirst = false): SkillHandler {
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
export const chainTo = (id: string, name: string, targets: (ctx: SkillContext, cell: number) => number[]) =>
  grant(id, name, 'chain', targets, '張牌取得連鎖');

/** 防守時第一次受攻擊 +1 的補案 */
export const firstGuard = firstDefense;

/** 帶幕僚或幕簾 */
export const hasAdvisor = (ctx: SkillContext, card: CardInstance) => ctx.hasStatus(card, 'muliao') || ctx.hasStatus(card, 'mulian');

/** 首次受攻擊時，防守邊加上 amount 回傳的點數（0 表示不加，但仍算用掉首次） */
export function firstBoost(id: string, name: string, amount: (ctx: SkillContext, a: Attack) => number): SkillHandler {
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
export function onEntryFlip(_id: string, name: string, fn: (ctx: SkillContext, cell: number, flipped: number[], sides: Side[]) => void): SkillHandler {
  return {
    name,
    afterAttack(ctx, cell, flipped, sides, entering) {
      if (entering && flipped.length) fn(ctx, cell, flipped, sides);
    },
  };
}

/** 登場回合結束時（補案中「登場回合結束時」） */
export function onEntryTurnEnd(_id: string, name: string, fn: (ctx: SkillContext, cell: number) => void): SkillHandler {
  return {
    name,
    onTurnEnd(ctx, cell) {
      if (cardAt(ctx, cell)!.placedAt === ctx.s.turnNo) fn(ctx, cell);
    },
  };
}

/** 江表N：己方開回合時，隨機讓 N 名敵人浸水到回合結束 */
export function jiangbiao(id: string, n: number): SkillHandler {
  return {
    name: `江表${n}`,
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool = unitsOf(ctx, other(me.owner));
      const picked: number[] = [];
      for (let k = 0; k < n && pool.length; k++) picked.push(pool.splice(ctx.random(pool.length), 1)[0]);
      const hit = statusEach(ctx, picked, () => ({ kind: 'jinshui', n: 1, until: { player: me.owner, phase: 'end' } }));
      if (hit) ctx.say(me, id, `${hit} 名敵軍浸水到回合結束`);
    },
  };
}

/** 望江、憫江：第二次遭翻面後，讓相鄰敵軍浸水（敵軍指翻面前的敵方，也就是翻面者這一方） */
export function riverWatch(id: string, name: string, all: boolean): SkillHandler {
  return {
    name,
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 2)) return;
      const foes = ownersAround(ctx, cell, other(prevOwner));
      const targets = all ? foes : foes.length ? [ctx.pick(foes)!] : [];
      const n = statusEach(ctx, targets, () => ({ kind: 'jinshui', n: 1 }));
      if (n) ctx.say(me, id, `${n} 名相鄰敵軍浸水`);
    },
  };
}

/** 挾令N：己方開回合時，從己方手牌和場上單位中隨機取 N 個加 1 點 */
export function xieling(id: string, n: number): SkillHandler {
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



// ───────── 技能系列的產生函式 ─────────

export function legacy(id: string, name: string, allies: boolean, drawOne: boolean): SkillHandler {
  return {
    name,
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 2)) return;
      const to = me.owner;
      for (const c of ctx.s.hands[to]) ctx.adjust(c, 1);
      if (allies) for (const a of unitsOf(ctx, to, cell)) ctx.adjust(cardAt(ctx, a)!, 1);
      const drew = drawOne ? `，翻面者${drawNote(ctx, to, 1).text}` : '';
      ctx.say(me, id, `翻面者的手牌${allies ? '與友軍' : ''}四邊各 +1${drew}`);
    },
  };
}

export function delegate(id: string, name: string, drawOne: boolean): SkillHandler {
  return {
    name,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner !== me.owner) return;
      ctx.adjust(t, 1);
      const drew = drawOne ? `，${drawNote(ctx, me.owner, 1).text}` : '';
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 四邊各 +1${drew}`);
    },
  };
}

export function rally(id: string, name: string, drawOne: boolean): SkillHandler {
  return {
    name,
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length) return;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, 1);
      const drew = drawOne ? `，${drawNote(ctx, me.owner, 1).text}` : '';
      ctx.say(me, id, `己方手牌四邊各 +1${drew}`);
    },
  };
}

export function charm(id: string, name: string, adjacentOnly: boolean): SkillHandler {
  return {
    name,
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = adjacentOnly ? ownersAround(ctx, cell, me.owner).length : unitsOf(ctx, me.owner, cell).length;
      if (n >= 2) ctx.say(me, id, drawNote(ctx, me.owner, 1).text);
    },
  };
}

export function tyranny(id: string, n: number): SkillHandler {
  return {
    name: `暴政${n}`,
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, `${id}:done`)) return;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, -n);
      ctx.say(me, id, `翻面者的手牌四邊各 −${n}`);
    },
  };
}

export function rouse(id: string, name: string, adjacentOnly: boolean): SkillHandler {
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

export function ambushFire(id: string, n: number): SkillHandler {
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

export function revenge(id: string, n: number): SkillHandler {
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

export function resign(id: string, n: number): SkillHandler {
  return {
    name: `辭薦${n}`,
    locked: true,
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      ctx.say(me, id, `原持有方${drawNote(ctx, prevOwner, n).text}，自己離場`);
      ctx.leave(cell);
    },
  };
}

export function deathMark(ctx: SkillContext, cell: number) {
  const me = cardAt(ctx, cell)!;
  if (!me.marks['1054:leave']) return;
  ctx.say(me, '1054', '離場');
  ctx.leave(cell);
}

export function heir(id: string, to: string, toName: string): SkillHandler {
  return {
    name: '犬子',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.say(me, id, `改由${toName}取代自己`);
      ctx.transform(me, to, me.level, { heir: true });
      return '犬子';
    },
  };
}

export function martyr(id: string, name: string, n: number, drawOne: boolean): SkillHandler {
  return {
    name,
    locked: true,
    beforeFlipped(ctx, cell, by) {
      const me = cardAt(ctx, cell)!;
      const attacker = cardAt(ctx, by);
      if (attacker && by !== cell) ctx.adjust(attacker, -n);
      const drew = drawOne ? `，${drawNote(ctx, me.owner, 1).text}` : '';
      ctx.say(me, id, `進攻它的牌四邊各 −${n}，自己離場${drew}`);
      ctx.leave(cell);
      return name;
    },
  };
}

export function rescue(id: string, name: string, onlyOnce: boolean): SkillHandler {
  return {
    name,
    onAllyFlipped(ctx, cell, flippedCell) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, flippedCell);
      if (me.flipped || !t || t.placedAt === ctx.s.turnNo || t.token || CARD_MAP[t.defId].structure) return;
      if (onlyOnce && !once(me, `${id}:used`)) return;
      // 同一張牌只送回一次：避免兩張牌輪流被送回、再打出，對局永遠打不完（記在自己身上，送回手牌會清掉對方的標記）
      if (!once(me, `${id}:sent:${t.uid}`)) return;
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 送回原持有者手牌`);
      ctx.returnToHand(flippedCell, t.origin);
    },
  };
}

export function dirge(id: string, name: string, onlyOnce: boolean): SkillHandler {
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

export function bind(id: string, n: number): SkillHandler {
  return {
    name: `纏縛${n}`,
    onFlipped(ctx, cell, _prev, by) {
      const me = cardAt(ctx, cell)!;
      const attacker = cardAt(ctx, by);
      if (!attacker || sideToward(cell, by) === null || !once(me, `${id}:done`)) return;
      ctx.adjust(attacker, -n);
      ctx.say(me, id, `進攻它的 ${CARD_MAP[attacker.defId].name} 四邊各 −${n}`);
    },
  };
}

export function drawOnEnter(ctx: SkillContext, cell: number, id: string, n: number) {
  const me = cardAt(ctx, cell)!;
  ctx.say(me, id, drawNote(ctx, me.owner, n).text);
}

export function exhaust(id: string, n: number): SkillHandler {
  return {
    name: `力竭${n}`,
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, -n);
      ctx.say(me, id, `四邊各 −${n}`);
    },
  };
}

export function removeHongyan(id: string, name: string, adjacentOnly: boolean): SkillHandler {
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



export function wander(id: string, name: string, enemyOnly: boolean): SkillHandler {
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

export function loyal(id: string, name: string, removeIfNew: boolean): SkillHandler {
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

export function snare(id: string, name: string, adjacentOnly: boolean): SkillHandler {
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


export function builder(id: string, name: string, defId: string, label: string): SkillHandler {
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

export function temper(id: string, name: string, onlyFirst: boolean): SkillHandler {
  return {
    name,
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || (onlyFirst && !once(me, `${id}:done`))) return;
      if (ctx.addStatus(me, { kind: 'hujia', n: 1 })) ctx.say(me, id, '取得護駕');
    },
  };
}

export function rally2(id: string, name: string, kind: 'huwei' | 'hujia', targets: (ctx: SkillContext, cell: number) => number[], withHand: boolean): SkillHandler {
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

export function provoke(id: string, n: number): SkillHandler {
  return {
    name: `挑釁${n}`,
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner || sideToward(cell, entered) !== null || !emptySides(ctx, cell).length) return;
      ctx.adjust(t, -n);
      ctx.say(me, id, `${CARD_MAP[t.defId].name} 沒有打在相鄰格，四邊各 −${n}`);
    },
  };
}

export function clerk(id: string, n: number): SkillHandler {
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

export function hardened(id: string, name: string, gainCoop: boolean): SkillHandler {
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

export function patron(id: string, name: string, nearAnyAlly: boolean): SkillHandler {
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

export function sow(id: string, n: number): SkillHandler {
  return {
    name: `離間${n}`,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const pool = ownersAround(ctx, cell, other(me.owner)).filter((f) => !CARD_MAP[cardAt(ctx, f)!.defId].female);
      for (let k = 0; k < n && pool.length; k++) {
        const f = pool.splice(ctx.random(pool.length), 1)[0];
        if (cardAt(ctx, f)?.owner === other(me.owner)) forceAttack(ctx, me, id, f);
      }
    },
  };
}

/**
 * 離間、離心：迫使 f 上的敵軍進攻它自己的友軍，翻到的牌歸 me 這一方。
 * 戰報先寫「迫使誰進攻哪些友軍」，比點結果由引擎的翻面／沒翻面事件接著寫出。
 */
export function forceAttack(ctx: SkillContext, me: CardInstance, id: string, f: number) {
  const name = CARD_MAP[cardAt(ctx, f)!.defId].name;
  const friends = ownersAround(ctx, f, cardAt(ctx, f)!.owner).map((n) => CARD_MAP[cardAt(ctx, n)!.defId].name);
  if (!friends.length) return ctx.say(me, id, `迫使 ${name} 進攻它的友軍，但它旁邊沒有友軍`);
  ctx.say(me, id, `迫使 ${name} 進攻它旁邊的友軍 ${friends.join('、')}`);
  ctx.attack(f, { forcedTo: me.owner });
}

/** 盟主：失去一名友軍時，扣回一點先前給的手牌加成 */
export function lose(ctx: SkillContext, cell: number, lost: boolean) {
  const me = cardAt(ctx, cell)!;
  if (!lost || !me.marks['1554:left']) return;
  me.marks['1554:left']--;
  for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, -1);
  ctx.say(me, '1554', '失去一名友軍，己方手牌四邊各 −1');
}

/** 承志、承矛：登場時若相鄰有指定的己方武將（kin 為武將 id），自己最弱的兩邊各 +1 */
export function kinBond(id: string, name: string, kin: readonly string[]): SkillHandler {
  return {
    name,
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const by = ownersAround(ctx, cell, me.owner).find((n) => kin.includes(cardAt(ctx, n)!.defId));
      if (by === undefined) return;
      ctx.adjust(me, 1, [...SIDES].sort((a, b) => ctx.stat(cell, a) - ctx.stat(cell, b)).slice(0, 2));
      ctx.say(me, id, `相鄰有${CARD_MAP[cardAt(ctx, by)!.defId].name}，最弱的兩邊各 +1`);
    },
  };
}

/** 雪恥：相鄰友軍被翻面後，自己立刻進攻相鄰敵軍（含剛被翻走的那張）。perTurn 為 false 時只發動一次 */
export function avenge(id: string, perTurn: boolean): SkillHandler {
  return {
    name: '雪恥',
    onAllyFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (perTurn ? !oncePerTurn(ctx, me, `${id}:turn`) : !once(me, `${id}:used`)) return;
      ctx.say(me, id, '友軍被翻面，立刻進攻相鄰敵軍');
      ctx.attack(cell, { reportMiss: true });
    },
  };
}

/** 繼刃、繼矛：父親發動犬子換成自己時，四邊各 +1。從手牌打出或其他換將不發動 */
export function heirBonus(id: string, name: string, father: string): SkillHandler {
  return {
    name,
    onHeir(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1);
      ctx.say(me, id, `接下${father}的位置，四邊各 +1`);
    },
  };
}

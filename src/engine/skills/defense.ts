import { adjacentCells, CORNERS, neighbor, opposite, other, SIDES } from '../board';
import { cardAt, firstDefense, once, oncePerTurn, ownersAround, twin, type SkillHandler } from '../skill-kit';
import { emptySides, factionAt, firstBoost, firstGuard, hasAdvisor, heir, heirBonus, highestSide, loyal, martyr, unitsOf } from './factories';

/**
 * 技能分類「防守：自己被進攻、快被翻面，或技能被封鎖時發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const DEFENSE_SKILLS: Record<string, SkillHandler> = {
  // 雙雄：顏良換成文醜、文醜換成顏良
  '1082': twin('1082', 'wenchou', '文醜'),

  '1084': twin('1084', 'yanliang', '顏良'),

  // 鬼道：自身將被翻面時，有一半機會抵消
  '1433': {
    name: '鬼道',
    beforeFlipped(ctx) {
      return ctx.random(2) ? null : '鬼道';
    },
  },

  // 傳世：將要翻面時改為離場，並隨機給一名相鄰友軍方術 1。鎖定
  '1952': {
    name: '傳世',
    locked: true,
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const ally = ctx.pick(ownersAround(ctx, cell, me.owner));
      ctx.say(me, '1952', ally === undefined ? '改為離場' : '改為離場，相鄰友軍取得方術 1');
      if (ally !== undefined) ctx.addStatus(cardAt(ctx, ally)!, { kind: 'fangshu', n: 1 });
      ctx.leave(cell);
      return '傳世';
    },
  },

  // 持平（原創補案）：首次受攻擊時，若本次防守邊低於自己其他三邊的點數，本次防守邊 +1
  '1243': firstDefense('1243', '持平', (ctx, a) =>
    SIDES.every((sd) => sd === a.defSide || ctx.stat(a.target, sd) > a.def)),

  // 抖M：不論敵人的點數，攻擊都可讓自己翻面
  '1320': { name: '抖M', alwaysFlipped: true },

  // 窺陣：首次從相鄰敵牌受到攻擊時，若該敵牌只接觸這一張己方牌，本次防守邊 +1
  '1114': firstGuard('1114', '窺陣', (ctx, a) =>
    a.adjacent && ownersAround(ctx, a.from, cardAt(ctx, a.target)!.owner).length === 1),

  // 拒隙：首次被攻擊時，若自己身邊仍有空格，這一次比點的防守邊 +1
  '1147': firstGuard('1147', '拒隙', (ctx, a) => emptySides(ctx, a.target).length > 0),

  // 迴護：首次遇到敵方攻擊，若自己背面有己方牌，該次比點的防守邊 +1
  '1425': firstGuard('1425', '迴護', (ctx, a) => {
    const back = neighbor(a.target, opposite(a.defSide));
    return back !== null && cardAt(ctx, back)?.owner === cardAt(ctx, a.target)!.owner;
  }),

  // 岸垣：首次受攻擊時，若自己位在棋盤邊緣且身邊有友軍，本次防守邊 +1
  '1478': firstGuard('1478', '岸垣', (ctx, a) =>
    a.target !== 4 && ownersAround(ctx, a.target, cardAt(ctx, a.target)!.owner).length > 0),

  // 回文：首次被攻擊時，若自己只有一名相鄰敵人，本次防守邊 +1
  '1980': firstGuard('1980', '回文', (ctx, a) =>
    ownersAround(ctx, a.target, other(cardAt(ctx, a.target)!.owner)).length === 1),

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

  // 犬子：將要翻面時，改由關興／張苞取代自己
  '1125': heir('1125', 'guanxing', '關興'),

  '1126': heir('1126', 'zhangbao', '張苞'),

  // 凋謝（原創，大喬、小喬）：將被進攻翻面時，若沒有據守、紅顏等狀態擋下，改為離場
  '9023': {
    name: '凋謝',
    beforeFlipped(ctx, cell) {
      if (ctx.shielded(cell)) return null;
      ctx.say(cardAt(ctx, cell)!, '9023', '改為離場，不會被翻面');
      ctx.leave(cell);
      return '凋謝';
    },
  },

  // 繼刃（原創）：關羽發動犬子換成關興時，自己四邊各 +1
  '9005': heirBonus('9005', '繼刃', '關羽'),

  // 繼矛（原創）：張飛發動犬子換成張苞時，自己四邊各 +1
  '9014': heirBonus('9014', '繼矛', '張飛'),

  // 英烈、忠烈1、忠烈2：遭翻面時削弱敵軍 N 點，自己離場（並抽一張）。鎖定
  '1127': martyr('1127', '英烈', 1, false),

  '1128': martyr('1128', '忠烈1', 1, true),

  '1129': martyr('1129', '忠烈2', 2, true),

  // 安樂：同一回合內，只有別的友軍已被翻掉，自己才可能翻面。自身翻面後失效
  '1237': {
    name: '安樂',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.flipped || ctx.s.effects[me.owner].lostAt === ctx.s.turnNo + 1) return null;
      return '安樂';
    },
  },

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

  // 義重、義誓：將被翻轉且非本回合登場時，改在友軍旁的隨機空位重新入場（義誓：否則移除自身）
  '1098': loyal('1098', '義重', false),

  '1099': loyal('1099', '義誓', true),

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

  // 斬除：若攻擊原本能翻掉目標，改成將它移出戰場
  '1234': { name: '斬除', removeInsteadOfFlip: true },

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

  // 魏屏（曹操）：首次受攻擊時，每有一名相鄰的己方魏將，本次防守邊 +1（最多 +2）
  '1192-caocao': firstBoost('1192-caocao', '魏屏', (ctx, a) => {
    const me = cardAt(ctx, a.target)!;
    return Math.min(2, ownersAround(ctx, a.target, me.owner).filter((n) => factionAt(ctx, n) === 'wei').length);
  }),

  // 保身（賈詡）：首次受攻擊時，若攻擊邊比防守邊高 2 點以上，本次防守邊 +2
  '1192-jiaxu': firstBoost('1192-jiaxu', '保身', (_ctx, a) => (a.atk - a.def >= 2 ? 2 : 0)),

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

  // 四世（袁紹）：首次受攻擊時，每有一名相鄰且帶幕僚或幕簾的己方牌，本次防守邊 +1（最多 +2）
  '1192-yuanshao': firstBoost('1192-yuanshao', '四世', (ctx, a) => {
    const me = cardAt(ctx, a.target)!;
    return Math.min(2, ownersAround(ctx, a.target, me.owner).filter((n) => hasAdvisor(ctx, cardAt(ctx, n)!)).length);
  }),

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
};

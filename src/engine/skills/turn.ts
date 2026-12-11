import { neighbor, other, SIDES, sideToward } from '../board';
import { cardAt, drawNote, isQun, king, lowestTotal, ownersAround, signed, weakestSide, type SkillHandler } from '../skill-kit';
import { builder, charm, emptySides, exhaust, factionAt, greet, handWeakest, jiangbiao, onEntryTurnEnd, revenge, unitsOf, xieling } from './factories';

/**
 * 技能分類「回合開始、回合結束：己方或對手的回合開始或結束時發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const TURN_SKILLS: Record<string, SkillHandler> = {
  // 善工：己方回合收尾時若周圍沒敵人，隨機空格出現鐵蒺藜
  '1087': {
    name: '善工',
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ownersAround(ctx, cell, other(me.owner)).length) return;
      const at = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (at === undefined) return;
      ctx.say(me, '1087', '空格出現鐵蒺藜');
      ctx.summon(at, 'tiejili', me.owner, 1, false);
    },
  },

  '1521': king('1521', '魏王', 'wei'),

  '1522': king('1522', '蜀王', 'shu'),

  '1523': king('1523', '吳王', 'wu'),

  // 持璽：己方回合收尾時，翻轉身邊友軍，依翻面數抽相同張數的群雄牌
  '1966': {
    name: '持璽',
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.length) return;
      let n = 0;
      for (const a of allies) if (ctx.flip(a, other(me.owner), cell)) n++;
      const drew = n ? `，${drawNote(ctx, me.owner, n, isQun, '群雄牌').text}` : '';
      ctx.say(me, '1966', `把 ${n} 名相鄰友軍翻給對手${drew}`);
    },
  },

  // 登殿：對局結束前持有五張群雄手牌時，全部敵軍換邊
  '1968': {
    name: '登殿',
    onGameEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.s.hands[me.owner].filter(isQun).length < 5) return;
      ctx.say(me, '1968', '手握五張群雄牌，全部敵軍換邊');
      ctx.s.board.forEach((c, i) => {
        if (c && c.owner !== me.owner) ctx.flip(i, me.owner, cell);
      });
    },
  },

  // 看破：敵回合起始時隨機封住一張敵方手牌的技能，僅影響該回合出牌
  '1034': {
    name: '看破',
    onOpponentTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      const target = ctx.pick(ctx.s.hands[foe]);
      if (!target) return;
      ctx.addStatus(target, { kind: 'silence', n: 1, until: { player: foe, phase: 'end' } });
      ctx.say(me, '1034', '對手一張手牌技能失效到本回合結束');
    },
  },

  // 離殤：己方開回合時自己離場，讓己方玩家獲得悲憤
  '1969': {
    name: '離殤',
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.say(me, '1969', '離場，己方獲得悲憤（下一張牌四邊各 +2）');
      ctx.s.effects[me.owner].nextCardBonus += 2;
      ctx.leave(cell);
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
      ctx.say(me, '1335', '朝向空格的最低一邊 +1');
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

  // 列席：登場回合結束時，若身邊有兩種以上陣營的己方牌，自己最弱邊 +1
  '1556': onEntryTurnEnd('1556', '列席', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    if (new Set(ownersAround(ctx, cell, me.owner).map((n) => factionAt(ctx, n))).size < 2) return;
    ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
    ctx.say(me, '1556', '最弱的一邊 +1');
  }),

  // 接旗：登場回合結束時，若至少有一名相鄰己方蜀將，給自己面向其中最弱武將的一邊 +1
  '1885': onEntryTurnEnd('1885', '接旗', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const shu = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === 'shu');
    if (!shu.length) return;
    ctx.adjust(me, 1, [sideToward(cell, lowestTotal(ctx, shu))!]);
    ctx.say(me, '1885', '面向最弱蜀將的邊 +1');
  }),

  // 力竭1、力竭2：己方回合收尾，自身扣 N 點
  '1485': exhaust('1485', 1),

  '1486': exhaust('1486', 2),

  // 威懾：在身邊登場的敵人扣 2 點。敵方回合收尾時，身旁敵人再扣 1 點
  '1833': {
    ...greet('1833', '威懾', true, -2),
    onOpponentTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      for (const f of foes) ctx.adjust(cardAt(ctx, f)!, -1);
      if (foes.length) ctx.say(me, '1833', `${foes.length} 名相鄰敵軍四邊各 −1`);
    },
  },

  // 江表1、江表2
  '1852': jiangbiao('1852', 1),

  '1853': jiangbiao('1853', 2),

  // 挾令1、挾令2
  '1895': xieling('1895', 1),

  '1896': xieling('1896', 2),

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

  // 輔政：己方回合收尾時，每個仍有幕僚或幕簾的己方單位換一次抽牌
  '1258': {
    name: '輔政',
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = unitsOf(ctx, me.owner).filter((i) => ctx.hasStatus(cardAt(ctx, i)!, 'muliao') || ctx.hasStatus(cardAt(ctx, i)!, 'mulian')).length;
      if (!n) return;
      ctx.say(me, '1258', drawNote(ctx, me.owner, n).text);
    },
  },

  // 闊論：己方回合開始時，若身邊有持幕僚或幕簾的友軍就抽一張
  '1342': {
    name: '闊論',
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const ok = ownersAround(ctx, cell, me.owner).some((n) => ctx.hasStatus(cardAt(ctx, n)!, 'muliao') || ctx.hasStatus(cardAt(ctx, n)!, 'mulian'));
      if (ok) ctx.say(me, '1342', drawNote(ctx, me.owner, 1).text);
    },
  },

  // 傾城、傾國：己方回合收尾時，若身邊／全場有多名友軍，抽一張牌
  '1371': charm('1371', '傾城', true),

  '1374': charm('1374', '傾國', false),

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

  // 雪恨1、雪恨2：敵方回合收尾時若本回合有友軍遭翻，隨機令 N 名己方單位出擊
  '1881': revenge('1881', 1),

  '1884': revenge('1884', 2),

  // 善器、善墨：己方回合收尾時若身旁無敵軍，於隨機空格放置拒馬／刀車
  '1006': builder('1006', '善器', 'juma', '拒馬'),

  '1088': builder('1088', '善墨', 'daoche', '刀車'),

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
      ctx.say(me, '1475', `本回合敵我翻面相抵，四邊各 ${signed(net)}`);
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
};

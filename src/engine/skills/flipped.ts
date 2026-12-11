import { CARD_MAP } from '../cards';
import { sideToward } from '../board';
import { cardAt, lowestTotal, once, ownersAround, statusEach, weakestSide, type SkillHandler } from '../skill-kit';
import { bind, deathMark, hardened, legacy, nthFlip, resign, riverWatch, tyranny, unitsOf } from './factories';

/**
 * 技能分類「被翻面：自己被翻面之後發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const FLIPPED_SKILLS: Record<string, SkillHandler> = {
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
      ctx.say(me, '1321', '原持有方相鄰最弱的一張，朝向自己的一邊 +1');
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

  // 望江、憫江
  '1282': riverWatch('1282', '望江', false),

  '1283': riverWatch('1283', '憫江', true),

  // 陷罪：第一次遭翻面後獲得連鎖
  '1352': {
    name: '陷罪',
    onFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!nthFlip(me, 1)) return;
      if (ctx.addStatus(me, { kind: 'chain', n: 1 })) ctx.say(me, '1352', '取得連鎖');
    },
  },

  // 遺志、遺計、遺策：第二次遭翻轉時，給翻面者的手牌（與場上友軍）加 1 點（並抽一張）
  '1011': legacy('1011', '遺志', false, false),

  '1013': legacy('1013', '遺計', true, false),

  '1015': legacy('1015', '遺策', true, true),

  // 暴政1、暴政2：第一個翻轉自己的玩家，其手牌扣 N 點
  '1392': tyranny('1392', 1),

  '1391': tyranny('1391', 2),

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

  // 請降：初次遭翻面時暫時封住全體友軍的技能，然後自身翻面。鎖定
  '1210': {
    name: '請降',
    locked: true,
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      if (!once(me, '1210:done')) return;
      statusEach(ctx, unitsOf(ctx, prevOwner), () => ({ kind: 'silence', n: 1, until: { player: ctx.s.turn, phase: 'end' } }));
      ctx.say(me, '1210', '原持有方全體友軍技能失效到本回合結束');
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

  // 纏縛1、纏縛2：第一個從相鄰格翻轉自己的單位扣 N 點
  '1323': bind('1323', 1),

  '1322': bind('1322', 2),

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

  // 礪艱、礪戰：第二次遭翻面後去掉抖 M（並取得協戰）
  '1324': hardened('1324', '礪艱', false),

  '1325': hardened('1325', '礪戰', true),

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

  // 託孤（劉備）：自己被翻面時，原持有方抽 1 張，抽到的牌四邊各 +1
  '1195-liubei': {
    name: '託孤',
    onFlipped(ctx, cell, prevOwner) {
      const me = cardAt(ctx, cell)!;
      const [drawn] = ctx.drawCards(prevOwner, 1);
      if (!drawn) return ctx.say(me, '1195-liubei', `原持有方沒有抽到牌（${ctx.noDrawReason(prevOwner) ?? '牌庫空了'}）`);
      // 抽到的牌可能馬上被典論棄掉；還在手上才加點
      if (!ctx.s.hands[prevOwner].includes(drawn)) return ctx.say(me, '1195-liubei', '原持有方抽 1 張，但馬上被棄掉');
      ctx.adjust(drawn, 1);
      ctx.say(me, '1195-liubei', '原持有方抽 1 張，抽到的牌四邊各 +1');
    },
  },

  // 抬櫬（龐德）：自己被比點翻面時，翻它的那張牌朝向自己的邊 −2
  '1403-pangde': {
    name: '抬櫬',
    onFlipped(ctx, cell, _prev, by) {
      const t = by === cell ? null : cardAt(ctx, by);
      const side = sideToward(by, cell);
      if (!t || side === null) return;
      ctx.adjust(t, -2, [side]);
      ctx.say(cardAt(ctx, cell)!, '1403-pangde', `${CARD_MAP[t.defId].name} 朝向自己的一邊 −2`);
    },
  },
};

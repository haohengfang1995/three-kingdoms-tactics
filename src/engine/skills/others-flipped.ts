import { sideToward } from '../board';
import { cardAt, once, oncePerTurn, type SkillHandler } from '../skill-kit';
import { avenge, dirge, rescue, unitsOf } from './factories';

/**
 * 技能分類「他牌被翻面：隊友或其他牌被翻面時發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const OTHERS_FLIPPED_SKILLS: Record<string, SkillHandler> = {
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

  // 應援、護援：下一名／每名相鄰友軍遭翻且並非本回合登場時，將它送回原擁有者手中。自己翻面後失效
  '1139': rescue('1139', '應援', true),

  '1140': rescue('1140', '護援', false),

  // 幽歌、悲歌：下一次／每次相鄰友軍遭翻面後，改為讓該友軍離場
  '1206': dirge('1206', '幽歌', true),

  '1207': dirge('1207', '悲歌', false),

  // 護衛：身邊友軍遭翻轉時嘗試反攻把它翻回，僅一次。自身翻面便失效
  '1051': {
    name: '護衛',
    onAllyFlipped(ctx, cell, flippedCell) {
      const me = cardAt(ctx, cell)!;
      if (me.flipped || !once(me, '1051:used')) return;
      ctx.say(me, '1051', '反攻，嘗試把友軍翻回');
      ctx.attack(cell, { only: flippedCell, reportMiss: true });
    },
  },

  // 雪恥（原創）：第一次有相鄰友軍被翻面後，自己立刻進攻相鄰敵軍。只發動一次
  '9002': avenge('9002', false),

  // 雪恥（原創，強化）：相鄰友軍被翻面後，自己立刻進攻相鄰敵軍。每回合一次
  '9003': avenge('9003', true),

  // 護駕：身邊友軍倒戈時嘗試攻回來。每回合最多一次
  '1053': {
    name: '護駕',
    onAllyFlipped(ctx, cell, flippedCell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1053:turn')) return;
      ctx.say(me, '1053', '進攻倒戈的友軍，嘗試翻回');
      ctx.attack(cell, { only: flippedCell, reportMiss: true });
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
};

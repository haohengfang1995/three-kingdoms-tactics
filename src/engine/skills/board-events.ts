import { CARD_MAP } from '../cards';
import { cardAt, oncePerTurn, type SkillHandler } from '../skill-kit';
import { clerk, snare } from './factories';

/**
 * 技能分類「離場、移動、抽牌：有牌離場、在棋盤上移動，或有人抽牌時發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const BOARD_EVENTS_SKILLS: Record<string, SkillHandler> = {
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

  // 主簿1、主簿2：敵軍離場時，隨機給 N 名友軍加 1 點。每回合最多一次
  '1247': clerk('1247', 1),

  '1248': clerk('1248', 2),
};

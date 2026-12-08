import { CARD_MAP } from '../cards';
import { other, sideToward } from '../board';
import { cardAt, ownersAround, type SkillHandler } from '../skill-kit';

/**
 * 技能分類「常駐：只要在場就一直有效；也放沒有效果的技能與工事」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const PASSIVE_SKILLS: Record<string, SkillHandler> = {
  // 鐵蒺藜（工事，原創補案）：敵牌放到相鄰格時，那張牌朝向鐵蒺藜的邊 -1
  tiejili: {
    name: '鐵蒺藜',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      const side = sideToward(entered, cell);
      if (t.owner === me.owner || side === null) return;
      ctx.adjust(t, -1, [side]);
      ctx.say(me, 'tiejili', `${CARD_MAP[t.defId].name} 朝向它的一邊 −1`);
    },
  },

  // 若愚：內建文字是玩笑提示，沒有效果
  '1208': { name: '若愚' },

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

  // 禁酒：全場不能再取得幕僚或幕簾
  '1146': { name: '禁酒', blocksStatus: (_h, _t, kind) => kind === 'muliao' || kind === 'mulian' },

  // 若愚（劉禪 Lv2 的另一個 ID）：沒有效果
  '1209': { name: '若愚' },

  // 馭獸：禁止自己取得幕僚。鎖定
  '1272': { name: '馭獸', locked: true, blocksStatus: (h, t, kind) => h === t && kind === 'muliao' },

  // 禁宵：玩家手上還有牌時禁止抽牌
  '1376': { name: '禁宵', blocksDraw: (ctx, _holder, player) => ctx.s.hands[player].length > 0 },

  // 閉月：只有在對方手牌較少或已空手時，才放行其抽牌
  '1482': {
    name: '閉月',
    blocksDraw(ctx, holder, player) {
      if (player === holder.owner) return false;
      const theirs = ctx.s.hands[player].length;
      return !(theirs === 0 || theirs < ctx.s.hands[holder.owner].length);
    },
  },

  // 嚴整：棋盤上的單位一律不能移位。鎖定
  '1168': { name: '嚴整', locked: true, blocksMove: true },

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
};

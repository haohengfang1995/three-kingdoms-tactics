import { CARD_MAP } from '../cards';
import { adjacentCells, neighbor, opposite, other, SIDES, sideToward } from '../board';
import { cardAt, oncePerTurn, ownersAround, type SkillHandler } from '../skill-kit';
import type { Side } from '../types';
import { ambushFire, delegate, greet, patron, provoke, silenceEntrant, wander } from './factories';

/**
 * 技能分類「他牌登場：其他牌從手牌打出、登場時發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const OTHERS_ENTER_SKILLS: Record<string, SkillHandler> = {
  // 巧變：若非本回合剛入場，有其他單位登場到旁邊時，可移到它旁邊的空位重新入場。
  // 自動選擇：只在移過去至少能贏一場比點時移動，挑能贏最多的空位，平手選編號小的格子。
  '1180': {
    name: '巧變',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (me.placedAt === ctx.s.turnNo || sideToward(cell, entered) === null) return;
      let best = -1, bestWins = 0;
      for (const to of adjacentCells(entered)) {
        if (cardAt(ctx, to)) continue;
        const wins = SIDES.filter((sd) => {
          const n = neighbor(to, sd);
          if (n === null || n === cell) return false;
          const t = cardAt(ctx, n);
          return !!t && t.owner !== me.owner && ctx.stat(cell, sd) > ctx.stat(n, ((sd + 2) % 4) as Side);
        }).length;
        if (wins > bestWins) { best = to; bestWins = wins; }
      }
      if (best < 0) return;
      ctx.say(me, '1180', '移到新登場的牌相鄰的空格重新登場');
      return ctx.reenter(cell, best).includes(entered);
    },
  },

  // 妖惑：放到身邊的敵人有一半機會變成己方單位的複製品
  '1298': {
    name: '妖惑',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner || sideToward(cell, entered) === null || ctx.random(2)) return;
      const src = cardAt(ctx, ctx.pick(ctx.s.board.flatMap((c, i) => (c && c.owner === me.owner ? [i] : [])))!)!;
      ctx.say(me, '1298', '登場的敵軍變成己方牌的複製品');
      ctx.transform(t, src.defId, src.level);
      t.owner = me.owner;
      return true;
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
      ctx.say(me, '1976', `搶先進攻 ${CARD_MAP[t.defId].name}`);
      const hit = ctx.attack(cell, { only: entered }).includes(entered);
      if (!hit && cardAt(ctx, entered) === t) ctx.say(me, '1976', `沒能把 ${CARD_MAP[t.defId].name} 翻面`);
      return hit;
    },
  },

  // 威嚇1、威嚇2：敵人登場若選在身邊，就扣該敵 N 點
  '1101': greet('1101', '威嚇1', true, -1),

  '1102': greet('1102', '威嚇2', true, -2),

  // 陣勢1、陣勢2：友軍登場在自己身邊時，給它加 N 點
  '1131': greet('1131', '陣勢1', false, 1),

  '1132': greet('1132', '陣勢2', false, 2),

  // 洞察1、洞察2：清除第一個／每個登場在身邊的敵軍技能。自己翻面後失效
  '1173': silenceEntrant('1173', '洞察1', (_ctx, cell, entered) => sideToward(cell, entered) !== null, true),

  '1174': silenceEntrant('1174', '洞察2', (_ctx, cell, entered) => sideToward(cell, entered) !== null),

  // 酒池、肉林：持有幕僚或幕簾／紅顏的敵人登場時會失去技能。自身翻面後失效
  '1393': silenceEntrant('1393', '酒池', (ctx, _cell, entered) => {
    const t = cardAt(ctx, entered)!;
    return ctx.hasStatus(t, 'muliao') || ctx.hasStatus(t, 'mulian');
  }),

  '1394': silenceEntrant('1394', '肉林', (ctx, _cell, entered) => ctx.hasStatus(cardAt(ctx, entered)!, 'hongyan')),

  // 放權1、放權2：己方從手牌打出的單位登場後加 1 點（並抽一張牌）
  '1235': delegate('1235', '放權1', false),

  '1236': delegate('1236', '放權2', true),

  // 警戒：敵人一放到身旁，自己搶先攻擊
  '1111': {
    name: '警戒',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner || sideToward(cell, entered) === null) return;
      ctx.say(me, '1111', `搶先進攻 ${CARD_MAP[t.defId].name}`);
      const hit = ctx.attack(cell, { only: entered }).includes(entered);
      if (!hit && cardAt(ctx, entered) === t) ctx.say(me, '1111', `沒能把 ${CARD_MAP[t.defId].name} 翻面`);
      return hit;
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

  // 狙殺：敵軍新放到隔格時，自己優先向它攻擊
  '1816': {
    name: '狙殺',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      if (t.owner === me.owner) return;
      const side = SIDES.find((sd) => {
        const mid = neighbor(cell, sd);
        return mid !== null && !cardAt(ctx, mid) && neighbor(mid, sd) === entered;
      });
      if (side === undefined) return;
      ctx.say(me, '1816', `搶先進攻隔一格的敵軍 ${CARD_MAP[t.defId].name}`);
      const hit = ctx.attack(cell, { only: entered, reach: 'arrow' }).includes(entered);
      if (!hit && cardAt(ctx, entered) === t) ctx.say(me, '1816', `沒能把 ${CARD_MAP[t.defId].name} 翻面`);
      return hit;
    },
  },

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

  // 雲遊、仙遊：若並非本回合登場，有敵軍／任一單位放到旁邊時，自己轉往隨機空格重新入場
  '1388': wander('1388', '雲遊', true),

  '1389': wander('1389', '仙遊', false),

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

  // 挑釁1、挑釁2：自己周圍尚有空格時，對方若把新單位放在非相鄰格，該敵扣 N 點
  '1106': provoke('1106', 1),

  '1107': provoke('1107', 2),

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

  // 門生、門相：友軍新進場在自己／任一己方單位旁邊時，給它幕僚。自身翻面後失效
  '1197': patron('1197', '門生', false),

  '1198': patron('1198', '門相', true),
};

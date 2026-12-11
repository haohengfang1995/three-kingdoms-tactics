import { CARD_MAP } from '../cards';
import { neighbor } from '../board';
import { cardAt, ownersAround, weakestSide, type SkillHandler } from '../skill-kit';

/**
 * 技能分類「進攻：自己比點時，改變比較的方式、點數或進攻範圍」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const ATTACK_SKILLS: Record<string, SkillHandler> = {
  // 雷擊：進攻時按相對方位隨機挑一名點數更低的對手攻擊
  '1431': { name: '雷擊', reach: 'line', pickOne: true },

  // 點破：主動出擊時，改用敵人最低的邊值來比點
  '1081': {
    name: '點破',
    modifyAttack(ctx, a) {
      const low = weakestSide(ctx, a.target);
      const v = ctx.stat(a.target, low);
      if (low === a.defSide && v === a.def) return;
      a.defSide = low;
      a.def = v;
      const SIDE = ['上', '右', '下', '左'];
      ctx.say(cardAt(ctx, a.from)!, '1081', `不比 ${CARD_MAP[cardAt(ctx, a.target)!.defId].name} 朝向自己的一邊，改比它最低的${SIDE[low]}邊（${v}）`);
    },
  },

  // 箭矢：能穿過空格攻擊較遠的敵人
  '1151': { name: '箭矢', reach: 'arrow' },

  // 謙遜：和敵人比較邊值時，改由較低的一邊取勝
  '1241': { name: '謙遜', lowerWins: true },

  // 夾勢（原創補案）：登場當步攻擊時，若目標左右或上下夾有兩張己方牌，這次攻擊邊 +1
  '1333': {
    name: '夾勢',
    modifyAttack(ctx, a) {
      if (!a.entering || !a.adjacent) return;
      const me = cardAt(ctx, a.from)!;
      const mine = (n: number | null) => n !== null && cardAt(ctx, n)?.owner === me.owner;
      const t = a.target;
      if ((mine(neighbor(t, 0)) && mine(neighbor(t, 2))) || (mine(neighbor(t, 1)) && mine(neighbor(t, 3)))) {
        a.atk += 1;
        ctx.say(me, '1333', '夾擊，這次進攻的邊 +1');
      }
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

  // 集智：沒有技能的敵人可被任意單位攻擊翻面
  '1089': { name: '集智', skilllessFall: true },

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

  // 貫矢：發動箭矢攻擊時可穿過己方單位
  '1152': { name: '貫矢', reach: 'arrowThrough' },

  // 無雙：一次打相鄰敵軍和同方向位於其後的敵軍
  '1381': { name: '無雙', reach: 'pierce' },

  // 黃天：自己打到的敵人暫時失去技能，直到回合結束
  '1432': {
    name: '黃天',
    modifyAttack(ctx, a) {
      const t = cardAt(ctx, a.target)!;
      ctx.addStatus(t, { kind: 'silence', n: 1, until: { player: ctx.s.turn, phase: 'end' } });
    },
  },

  // 狙擊：遠隔且比較弱的敵人被打到時，失去所有技能
  '1815': {
    name: '狙擊',
    modifyAttack(ctx, a) {
      if (a.adjacent || a.def >= a.atk) return;
      // 失效可能引發連鎖（剛烈 → 自己被翻 → 悲歌離場），先記下自己
      const me = cardAt(ctx, a.from)!;
      const t = cardAt(ctx, a.target)!;
      if (ctx.addStatus(t, { kind: 'silence', n: 1 })) ctx.say(me, '1815', `${CARD_MAP[t.defId].name} 技能永久失效`);
    },
  },

  // 斬襲：被這張牌攻擊的單位會離場
  '1239': { name: '斬襲', removeAttacked: true },
};

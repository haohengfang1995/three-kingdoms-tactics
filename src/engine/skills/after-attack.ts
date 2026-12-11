import { neighbor, opposite, other, SIDES, sideToward } from '../board';
import { cardAt, drawNote, lowestTotal, once, oncePerTurn, ownersAround, statusEach, weakestSide, type SkillHandler } from '../skill-kit';
import { emptySides, factionAt, onEntryFlip, rally, spoils, temper, unitsOf } from './factories';

/**
 * 技能分類「戰後：自己比點結束後，依翻面的結果發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const AFTER_ATTACK_SKILLS: Record<string, SkillHandler> = {
  // 心術：被自己翻過來的單位取得幕僚
  '1340': {
    name: '心術',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      // 翻過來的牌可能已經離場（緘默）或翻回去（涅槃），只給仍屬己方的
      const n = statusEach(ctx, flipped.filter((f) => cardAt(ctx, f)?.owner === me.owner), () => ({ kind: 'muliao', n: 1 }));
      if (n) ctx.say(me, '1340', `${n} 張翻過來的牌取得幕僚`);
    },
  },

  // 整鋒（原創補案）：登場後首次翻轉敵牌時，令自身未參與該次比點的邊各 +1
  '1062': {
    name: '整鋒',
    afterAttack(ctx, cell, flipped, sides) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !once(me, '1062:done')) return;
      const rest = SIDES.filter((sd) => !sides.includes(sd));
      if (!rest.length) return;
      ctx.adjust(me, 1, rest);
      ctx.say(me, '1062', `未參與比點的 ${rest.length} 邊各 +1`);
    },
  },

  // 叛亂：己方回合收尾時，若自己在場期間這回合沒翻過敵人，自己倒戈。自身翻面後失效
  '1265': {
    name: '叛亂',
    afterAttack(ctx, cell, flipped) {
      if (flipped.length) cardAt(ctx, cell)!.marks['1265:flippedAt'] = ctx.s.turnNo + 1;
    },
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.marks['1265:off'] || me.marks['1265:flippedAt'] === ctx.s.turnNo + 1) return;
      ctx.say(me, '1265', '本回合沒有進攻翻面敵軍，倒戈');
      ctx.flip(cell, other(me.owner), cell);
    },
    onFlipped(ctx, cell) {
      cardAt(ctx, cell)!.marks['1265:off'] = 1;
    },
  },

  // 伏擊：初次受到相鄰敵攻擊時反翻攻擊者。自己主動攻擊會解除伏擊
  '1331': {
    name: '伏擊',
    interceptAttack(ctx, cell, a) {
      const me = cardAt(ctx, cell)!;
      if (!a.adjacent || !once(me, '1331:used')) return false;
      ctx.say(me, '1331', '把進攻的牌翻成己方');
      return true;
    },
    afterAttack(ctx, cell) {
      cardAt(ctx, cell)!.marks['1331:used'] = 1;
    },
  },

  // 收刃（原創補案）：登場當步正好翻面一張敵牌時，加強自己最弱的邊 +1
  '1332': {
    name: '收刃',
    afterAttack(ctx, cell, flipped, _sides, entering) {
      if (!entering || flipped.length !== 1) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
      ctx.say(me, '1332', '最弱的一邊 +1');
    },
  },

  // 奪刀（原創）：登場那一步每翻面一張敵軍，自己最弱的一邊 +1（每次重新找），最多兩次
  '9004': {
    name: '奪刀',
    afterAttack(ctx, cell, flipped, _sides, entering) {
      if (!entering || !flipped.length) return;
      const me = cardAt(ctx, cell)!;
      const n = Math.min(2, flipped.length);
      for (let i = 0; i < n; i++) ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
      ctx.say(me, '9004', n === 1 ? '最弱的一邊 +1' : '最弱的一邊 +1，共 2 次');
    },
  },

  // 破浪 1105 已在 Lv1；固壘：登場當步至少翻面一張敵牌時，使身邊沒有被翻面的己方牌中最弱的一張各邊 +1
  '1109': onEntryFlip('1109', '固壘', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
    if (!allies.length) return;
    ctx.adjust(cardAt(ctx, lowestTotal(ctx, allies))!, 1);
    ctx.say(me, '1109', '相鄰最弱的友軍四邊各 +1');
  }),

  // 餘燼：登場當步若翻轉一張敵牌，令其另一側相鄰且仍是敵方的一張牌最弱邊 −1
  '1230': onEntryFlip('1230', '餘燼', (ctx, cell, flipped, sides) => {
    if (flipped.length !== 1) return;
    const me = cardAt(ctx, cell)!;
    const beyond = neighbor(flipped[0], sides[0]);
    const t = beyond !== null ? cardAt(ctx, beyond) : null;
    if (!t || t.owner === me.owner) return;
    ctx.adjust(t, -1, [weakestSide(ctx, beyond!)]);
    ctx.say(me, '1230', '後方敵軍最弱的一邊 −1');
  }),

  // 尋隙：登場時若正好翻轉一張敵牌，給該牌面向空格的邊中最低的一邊 +1
  '1273': onEntryFlip('1273', '尋隙', (ctx, cell, flipped) => {
    if (flipped.length !== 1) return;
    const open = emptySides(ctx, flipped[0]);
    if (!open.length) return;
    ctx.adjust(cardAt(ctx, flipped[0])!, 1, [weakestSide(ctx, flipped[0], open)]);
    ctx.say(cardAt(ctx, cell)!, '1273', '翻過來的牌朝向空格的最低一邊 +1');
  }),

  // 斷圍：登場時翻轉至少一張敵牌後，若身邊仍有敵將，給自己朝向其中最弱敵將的一邊 +1
  '1479': onEntryFlip('1479', '斷圍', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const foes = ownersAround(ctx, cell, other(me.owner));
    if (!foes.length) return;
    ctx.adjust(me, 1, [sideToward(cell, lowestTotal(ctx, foes))!]);
    ctx.say(me, '1479', '朝向最弱敵將的邊 +1');
  }),

  // 振旗：登場時翻轉至少一張敵牌後，給未被本步翻轉且最弱的相鄰己方牌各邊 +1
  '1557': onEntryFlip('1557', '振旗', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
    if (!allies.length) return;
    ctx.adjust(cardAt(ctx, lowestTotal(ctx, allies))!, 1);
    ctx.say(me, '1557', '最弱的相鄰友軍四邊各 +1');
  }),

  // 遠照：登場當步若隔空格翻下一張敵牌，該牌朝向空格的邊值 +1
  '1811': onEntryFlip('1811', '遠照', (ctx, cell, flipped, sides) => {
    flipped.forEach((f, i) => {
      if (sideToward(cell, f) !== null) return;
      ctx.adjust(cardAt(ctx, f)!, 1, [opposite(sides[i])]);
      ctx.say(cardAt(ctx, cell)!, '1811', '隔空翻下的牌朝向空格的邊 +1');
    });
  }),

  // 磨礪：自己每打完一次攻擊，加 1 點
  '1117': {
    name: '磨礪',
    afterAttack(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1);
      ctx.say(me, '1117', '進攻後四邊各 +1');
    },
  },

  // 病退：首次翻轉敵人後，自己取得幕簾
  '1263': {
    name: '病退',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !once(me, '1263:done')) return;
      if (ctx.addStatus(me, { kind: 'mulian', n: 1 })) ctx.say(me, '1263', '取得幕簾');
    },
  },

  // 心戰：被自己翻過來的單位取得幕簾
  '1341': {
    name: '心戰',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      const n = statusEach(ctx, flipped.filter((f) => cardAt(ctx, f)?.owner === me.owner), () => ({ kind: 'mulian', n: 1 }));
      if (n) ctx.say(me, '1341', `${n} 張翻過來的牌取得幕簾`);
    },
  },

  // 斬獲1～3
  '1501': spoils('1501', 1),

  '1502': spoils('1502', 2),

  '1503': spoils('1503', 3),

  // 突襲：翻掉敵軍後，對方隨機換掉一張手牌（與對方牌庫的隨機一張交換）
  '1063': {
    name: '突襲',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      const hand = ctx.s.hands[foe], pile = ctx.s.piles[foe];
      if (!flipped.length || !hand.length || !pile.length) return;
      const i = ctx.random(hand.length), j = ctx.random(pile.length);
      [hand[i], pile[j]] = [pile[j], hand[i]];
      hand[i].owner = foe;
      ctx.say(me, '1063', '對方一張手牌與牌庫交換');
    },
  },

  // 掠襲：依翻轉的敵軍數量隨機棄掉對方手牌，雙方再各抽相同張數
  '1070': {
    name: '掠襲',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      const n = flipped.length;
      if (!n) return;
      let gone = 0;
      for (let k = 0; k < n && ctx.s.hands[foe].length; k++) {
        ctx.discard(foe, ctx.pick(ctx.s.hands[foe])!);
        gone++;
      }
      const mine = drawNote(ctx, me.owner, n);
      const theirs = drawNote(ctx, foe, n);
      const drew = mine.got === n && theirs.got === n ? `雙方各抽 ${n} 張` : `己方${mine.text}，對方${theirs.text}`;
      ctx.say(me, '1070', `棄掉對方 ${gone} 張手牌，${drew}`);
    },
  },

  // 趁勢：依被翻面的敵軍數抽牌。每回合限發動一次
  '1093': {
    name: '趁勢',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !oncePerTurn(ctx, me, '1093:turn')) return;
      ctx.say(me, '1093', drawNote(ctx, me.owner, flipped.length).text);
    },
  },

  // 奮揚、奮戰：成功翻掉敵軍時，己方手牌加 1 點（並抽一張）
  '1203': rally('1203', '奮揚', false),

  '1262': rally('1262', '奮戰', true),

  // 陷陣：被自己翻過來的單位接著發動攻擊
  '1141': {
    name: '陷陣',
    afterAttack(ctx, cell, flipped) {
      if (!flipped.length) return;
      ctx.say(cardAt(ctx, cell)!, '1141', '翻過來的牌接著進攻');
      for (const f of flipped) ctx.attack(f);
    },
  },

  // 連營：自己翻掉敵人後，引發身旁友軍進攻
  '1245': {
    name: '連營',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length) return;
      const allies = ownersAround(ctx, cell, me.owner).filter((n) => !flipped.includes(n));
      if (!allies.length) return;
      ctx.say(me, '1245', '相鄰友軍跟著進攻');
      for (const a of allies) ctx.attack(a);
    },
  },

  // 虎痴：攻擊後追擊一次。每回合限發動一次
  '1722': {
    name: '虎痴',
    afterAttack(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!oncePerTurn(ctx, me, '1722:turn')) return;
      ctx.say(me, '1722', '追擊');
      ctx.attack(cell);
    },
  },

  // 堅守：自身在成功翻轉其他單位前不會翻面（鐵騎可去除）
  '1979': {
    name: '堅守',
    beforeFlipped(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      return me.marks['1979:broken'] ? null : '堅守';
    },
    afterAttack(ctx, cell, flipped) {
      if (flipped.length) cardAt(ctx, cell)!.marks['1979:broken'] = 1;
    },
  },

  // 武聖：若自己只攻到一個單位，將它向後推一格，或由自己後退一格
  '1871': {
    name: '武聖',
    afterAttack(ctx, cell, _flipped, _sides, _entering, targets) {
      if (targets.length !== 1 || !cardAt(ctx, targets[0])) return;
      const me = cardAt(ctx, cell)!;
      const t = targets[0];
      const dir = SIDES.find((sd) => {
        for (let n = neighbor(cell, sd); n !== null; n = neighbor(n, sd)) if (n === t) return true;
        return false;
      });
      if (dir === undefined) return;
      const behind = neighbor(t, dir);
      if (behind !== null && ctx.move(t, behind)) {
        ctx.say(me, '1871', '把目標向後推一格');
        return;
      }
      const back = neighbor(cell, opposite(dir));
      if (back !== null && ctx.move(cell, back)) ctx.say(me, '1871', '自己後退一格');
    },
  },

  // 蠻喝：攻擊之後將相鄰敵軍逼退一格
  '1264': {
    name: '蠻喝',
    afterAttack(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let n = 0;
      for (const sd of SIDES) {
        const t = neighbor(cell, sd);
        const behind = t === null ? null : neighbor(t, sd);
        if (t === null || behind === null || cardAt(ctx, t)?.owner !== other(me.owner)) continue;
        if (ctx.move(t, behind)) n++;
      }
      if (n) ctx.say(me, '1264', `逼退 ${n} 名相鄰敵軍`);
    },
  },

  // 雁鶴：翻轉敵人之後旋轉自身各邊的數值方向，再次入場（每回合一次）
  '1416': {
    name: '雁鶴',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !oncePerTurn(ctx, me, '1416:turn')) return;
      const base = ctx.base(me);
      const v = SIDES.map((sd) => base[sd] + me.mods[sd]);
      for (const sd of SIDES) me.mods[sd] = v[(sd + 3) % 4] - base[sd];
      ctx.say(me, '1416', '四邊點數順時針轉一格，重新登場');
      ctx.reenter(cell, cell);
    },
  },

  // 礪堅、礪成：（首次）翻轉敵軍後，自己取得護駕
  '1119': temper('1119', '礪堅', true),

  '1118': temper('1118', '礪成', false),

  // 震懾：自己翻轉一名敵軍，讓其他敵單位扣 1 點
  '1135': {
    name: '震懾',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length) return;
      const foes = unitsOf(ctx, other(me.owner));
      for (const f of foes) ctx.adjust(cardAt(ctx, f)!, -1);
      if (foes.length) ctx.say(me, '1135', `其他 ${foes.length} 名敵軍四邊各 −1`);
    },
  },

  // 聲威：自己攻擊並翻面敵人，使己方單位加 1 點。每回合一次
  '1166': {
    name: '聲威',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      if (!flipped.length || !oncePerTurn(ctx, me, '1166:turn')) return;
      const mine = unitsOf(ctx, me.owner);
      for (const a of mine) ctx.adjust(cardAt(ctx, a)!, 1);
      ctx.say(me, '1166', `己方 ${mine.length} 張牌四邊各 +1`);
    },
  },

  // 橫槊（曹操）：登場時若翻轉至少一張敵牌，相鄰的己方魏將各自最弱的一邊 +1
  '1195-caocao': onEntryFlip('1195-caocao', '橫槊', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const wei = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === 'wei');
    if (!wei.length) return;
    for (const n of wei) ctx.adjust(cardAt(ctx, n)!, 1, [weakestSide(ctx, n)]);
    ctx.say(me, '1195-caocao', `${wei.length} 名相鄰魏將最弱的一邊 +1`);
  }),

  // 毒計（賈詡）：登場時若翻轉至少一張敵牌，對手隨機一張手牌四邊各 −1
  '1195-jiaxu': onEntryFlip('1195-jiaxu', '毒計', (ctx, cell) => {
    const me = cardAt(ctx, cell)!;
    const t = ctx.pick(ctx.s.hands[other(me.owner)]);
    if (!t) return;
    ctx.adjust(t, -1);
    ctx.say(me, '1195-jiaxu', '對手一張手牌四邊各 −1');
  }),

  // 怒喝（張飛）：登場時若翻轉至少一張敵牌，相鄰且沒被翻的敵軍朝向自己的邊 −1
  '1403-zhangfei': onEntryFlip('1403-zhangfei', '怒喝', (ctx, cell, flipped) => {
    const me = cardAt(ctx, cell)!;
    const foes = ownersAround(ctx, cell, other(me.owner)).filter((n) => !flipped.includes(n));
    if (!foes.length) return;
    for (const f of foes) ctx.adjust(cardAt(ctx, f)!, -1, [sideToward(f, cell)!]);
    ctx.say(me, '1403-zhangfei', `${foes.length} 名相鄰敵軍朝向自己的一邊 −1`);
  }),
};

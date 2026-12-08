import { CARD_MAP } from './cards';
import { adjacentCells, CORNERS, neighbor, other, SIDES, sideToward } from './board';
import {
  cardAt, firstDefense, isQun, king, lowestTotal, once, oncePerTurn, ownersAround, selfStatus, twin, weakestSide, yeyan,
  type SkillHandler,
} from './skill-kit';
import { ADVANCED_SKILLS } from './skills-advanced';
import type { Player, Side } from './types';

export type { Attack, SkillContext, SkillHandler } from './skill-kit';

/*
 * 技能註冊表：以參考技能 ID（docs/allskills.md、level-skill-supplements.ts）對應效果。
 * 武將某等級擁有哪些技能由 levels.ts 的 levelOf(id, level) 決定，引擎在各個時機呼叫這裡的處理函式。
 * 註冊表沒有的 ID 視為未實作，在對戰中不發動，畫面會標示「未實作」。
 *
 * 點數用語：「加 N 點／扣 N 點」指四邊各 ±N；只動某些邊時會寫明是哪幾邊。
 */

// ───────── 技能 ─────────

const LV1_SKILLS: Record<string, SkillHandler> = {

  // ── 第 5 批：工事與自動選擇 ──

  // 鐵蒺藜（工事，原創補案）：敵牌放到相鄰格時，那張牌朝向鐵蒺藜的邊 -1
  tiejili: {
    name: '鐵蒺藜',
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      const t = cardAt(ctx, entered)!;
      const side = sideToward(entered, cell);
      if (t.owner === me.owner || side === null) return;
      ctx.adjust(t, -1, [side]);
      ctx.say(me, 'tiejili', `${CARD_MAP[t.defId].name} 朝向它的一邊 -1`);
    },
  },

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

  // 當先：登場清除敵方所有工事
  '1246': {
    name: '當先',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const targets = ctx.s.board.flatMap((c, i) => (c && c.owner !== me.owner && CARD_MAP[c.defId].structure ? [i] : []));
      if (!targets.length) return;
      ctx.say(me, '1246', `清除 ${targets.length} 個敵方工事`);
      for (const t of targets) ctx.leave(t);
    },
  },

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

  // ── 第 4 批：牌庫與抽牌、暗牌 ──

  '1521': king('1521', '魏王', 'wei'),
  '1522': king('1522', '蜀王', 'shu'),
  '1523': king('1523', '吳王', 'wu'),

  // 占星：入場時可看見對手手牌
  '1171': {
    name: '占星',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[other(me.owner)];
      for (const c of hand) c.seenBy = [...new Set([...(c.seenBy ?? []), me.owner])];
      if (hand.length) ctx.say(me, '1171', `看見對手 ${hand.length} 張手牌`);
    },
  },

  // 持璽：己方回合收尾時，翻轉身邊友軍，依翻面數抽相同張數的群雄牌
  '1966': {
    name: '持璽',
    onTurnEnd(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.length) return;
      let n = 0;
      for (const a of allies) if (ctx.flip(a, other(me.owner), cell)) n++;
      const got = n ? ctx.draw(me.owner, n, isQun) : 0;
      ctx.say(me, '1966', `把 ${n} 名相鄰友軍翻給對手，抽 ${got} 張群雄牌`);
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

  // ── 第 3 批：亂數、離場、分身 ──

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

  // 雙雄：顏良換成文醜、文醜換成顏良
  '1082': twin('1082', 'wenchou', '文醜'),
  '1084': twin('1084', 'yanliang', '顏良'),

  // 奇兵：登場時令隨機一名相鄰友軍立即進攻
  '1090': {
    name: '奇兵',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const ally = ctx.pick(ownersAround(ctx, cell, me.owner));
      if (ally === undefined) return;
      ctx.say(me, '1090', '令相鄰友軍進攻');
      ctx.attack(ally);
    },
  },

  // 攬權1：入場隨機移除 1 個有幕僚或幕簾的敵人，成功才給自己幕僚
  '1154': {
    name: '攬權1',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const targets = ctx.s.board.flatMap((c, i) =>
        c && c.owner !== me.owner && (ctx.hasStatus(c, 'muliao') || ctx.hasStatus(c, 'mulian')) ? [i] : []);
      const t = ctx.pick(targets);
      if (t === undefined) return;
      ctx.say(me, '1154', '移除一名有幕僚的敵軍，自己取得幕僚');
      ctx.leave(t);
      ctx.addStatus(me, { kind: 'muliao', n: 1 });
    },
  },

  // 洛水：登場時把己方上一張打出的牌收回手中
  '1205': {
    name: '洛水',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const uid = ctx.s.effects[me.owner].lastPlayedUid;
      const at = ctx.s.board.findIndex((c, i) => c?.uid === uid && i !== cell);
      if (at < 0) return;
      ctx.say(me, '1205', '收回己方上一張打出的牌');
      ctx.returnToHand(at, me.owner);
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

  // 分身：入場有一半機會在隨機位置召喚一個翻面前會消失的分身
  '1383': {
    name: '分身',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.token || ctx.random(2)) return;
      const at = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (at === undefined) return;
      ctx.say(me, '1383', '召喚分身');
      ctx.summon(at, me.defId, me.owner, me.level, true);
    },
  },

  // 雷擊：進攻時按相對方位隨機挑一名點數更低的對手攻擊
  '1431': { name: '雷擊', reach: 'line', pickOne: true },

  // 鬼道：自身將被翻面時，有一半機會抵消
  '1433': {
    name: '鬼道',
    beforeFlipped(ctx) {
      return ctx.random(2) ? null : '鬼道';
    },
  },

  // 離心：登場時若恰有一個非女性鄰敵，迫使它攻擊它的友軍
  '1480': {
    name: '離心',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner)).filter((n) => !CARD_MAP[cardAt(ctx, n)!.defId].female);
      if (foes.length !== 1) return;
      ctx.say(me, '1480', '迫使相鄰敵軍進攻它的友軍');
      ctx.attack(foes[0], { forcedTo: me.owner });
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

  // 青囊：登場時隨機找一個原先屬己方陣營的相鄰敵人，先清除技能，再翻回己方
  '1956': {
    name: '青囊',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const t = ctx.pick(ownersAround(ctx, cell, other(me.owner)).filter((n) => cardAt(ctx, n)!.origin === me.owner));
      if (t === undefined) return;
      ctx.say(me, '1956', '清除被奪走的友軍技能並翻回己方');
      ctx.addStatus(cardAt(ctx, t)!, { kind: 'silence', n: 1 });
      ctx.flip(t, me.owner, cell);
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

  // 定數：登場會清掉相鄰敵軍的技能
  '1021': {
    name: '定數',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      for (const f of foes) ctx.addStatus(cardAt(ctx, f)!, { kind: 'silence', n: 1 });
      if (foes.length) ctx.say(me, '1021', `${foes.length} 名相鄰敵軍技能失效`);
    },
  },

  // 據守1：抵抗翻面，持續到己方下一次出牌前
  '1041': selfStatus('1041', '據守1', (_ctx, me) => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start' } }), '取得據守，到己方下回合開始前不會被進攻翻面'),

  // 圍潰：登場時，讓四周沒有空格或友軍的敵人進入浸水
  '1176': {
    name: '圍潰',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let hit = 0;
      ctx.s.board.forEach((c, i) => {
        if (!c || c.owner === me.owner) return;
        const trapped = adjacentCells(i).every((n) => cardAt(ctx, n) && cardAt(ctx, n)!.owner !== c.owner);
        if (trapped && ctx.addStatus(c, { kind: 'jinshui', n: 1 })) hit++;
      });
      if (hit) ctx.say(me, '1176', `${hit} 名被包圍的敵軍浸水`);
    },
  },

  // 連環：登場賦予全場敵人連鎖，讓它們被翻面後嘗試進攻一次
  '1181': {
    name: '連環',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let hit = 0;
      for (const c of ctx.s.board) if (c && c.owner !== me.owner && ctx.addStatus(c, { kind: 'chain', n: 1 })) hit++;
      if (hit) ctx.say(me, '1181', `${hit} 名敵軍取得連鎖`);
    },
  },

  // 幕僚：有相鄰友軍時可擋一次翻面。自身翻面後解除
  '1191': selfStatus('1191', '幕僚', () => ({ kind: 'muliao', n: 1 }), '取得幕僚'),

  // 業炎1：業炎使敵軍扣 1 點，逐回合回復 1 點，翻面也會解除
  '1211': yeyan('1211', 1),

  // 締約：對手下一張牌若放在身旁則不能攻擊到回合結束。自身翻面後失效
  '1252': {
    name: '締約',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].noAttackNearBy = me.uid;
      ctx.say(me, '1252', '對手下一張牌若打在相鄰格，本回合不能進攻');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.noAttackNearBy === cardAt(ctx, cell)!.uid) fx.noAttackNearBy = 0;
    },
  },

  // 潛襲：入場時暫時清空敵軍技能，持續到本回合結束
  '1261': {
    name: '潛襲',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let hit = 0;
      for (const c of ctx.s.board) {
        if (c && c.owner !== me.owner && ctx.addStatus(c, { kind: 'silence', n: 1, until: { player: me.owner, phase: 'end' } })) hit++;
      }
      if (hit) ctx.say(me, '1261', `${hit} 名敵軍技能失效到本回合結束`);
    },
  },

  // 心術：被自己翻過來的單位取得幕僚
  '1340': {
    name: '心術',
    afterAttack(ctx, cell, flipped) {
      const me = cardAt(ctx, cell)!;
      for (const f of flipped) ctx.addStatus(cardAt(ctx, f)!, { kind: 'muliao', n: 1 });
      if (flipped.length) ctx.say(me, '1340', `${flipped.length} 張翻過來的牌取得幕僚`);
    },
  },

  // 禁聲：對方下一張出牌會失去技能，持續到回合結束。自身翻面後失效
  '1360': {
    name: '禁聲',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].silenceNextBy = me.uid;
      ctx.say(me, '1360', '對方下一張牌技能失效');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.silenceNextBy === cardAt(ctx, cell)!.uid) fx.silenceNextBy = 0;
    },
  },

  // 紅顏1：能抵抗 1 次翻面。自身翻面後失效
  '1411': selfStatus('1411', '紅顏1', () => ({ kind: 'hongyan', n: 1 }), '可抵抗 1 次翻面'),

  // 名士：入場把幕僚給予相鄰友軍
  '1552': {
    name: '名士',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      for (const a of allies) ctx.addStatus(cardAt(ctx, a)!, { kind: 'muliao', n: 1 });
      if (allies.length) ctx.say(me, '1552', `${allies.length} 名相鄰友軍取得幕僚`);
    },
  },
  // 先驅：入場時給自己這方的手牌加 1 點
  '1012': {
    name: '先驅',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[me.owner];
      if (!hand.length) return;
      for (const c of hand) ctx.adjust(c, 1);
      ctx.say(me, '1012', `己方 ${hand.length} 張手牌四邊各 +1`);
    },
  },

  // 勇冠：登場時自己按手牌張數加點，往後己方回合開始時扣 1 點
  '1061': {
    name: '勇冠',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ctx.s.hands[me.owner].length;
      if (!n) return;
      ctx.adjust(me, n);
      ctx.say(me, '1061', `依手牌 ${n} 張，四邊各 +${n}`);
    },
    onTurnStart(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, -1);
      ctx.say(me, '1061', '回合開始，四邊各 -1');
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

  // 鼓舞1：入場時場上友軍加 1 點
  '1072': {
    name: '鼓舞1',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let n = 0;
      ctx.s.board.forEach((c, i) => {
        if (c && i !== cell && c.owner === me.owner) { ctx.adjust(c, 1); n++; }
      });
      if (n) ctx.say(me, '1072', `場上 ${n} 張友軍四邊各 +1`);
    },
  },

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

  // 先登：自己登場按友軍數量扣點。其後每有一名友軍進場再扣 1 點
  '1104': {
    name: '先登',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ctx.s.board.filter((c, i) => c && i !== cell && c.owner === me.owner).length;
      if (!n) return;
      ctx.adjust(me, -n);
      ctx.say(me, '1104', `場上有 ${n} 名友軍，四邊各 -${n}`);
    },
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner !== me.owner) return;
      ctx.adjust(me, -1);
      ctx.say(me, '1104', '友軍登場，四邊各 -1');
    },
  },

  // 破浪（原創補案）：若自己是己方在棋盤上的第一張牌，自身右、下兩邊各 +1
  '1105': {
    name: '破浪',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.s.board.some((c, i) => c && i !== cell && c.owner === me.owner)) return;
      ctx.adjust(me, 1, [1, 2]);
      ctx.say(me, '1105', '己方第一張牌，右、下各 +1');
    },
  },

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

  // 箭矢：能穿過空格攻擊較遠的敵人
  '1151': { name: '箭矢', reach: 'arrow' },

  // 若愚：內建文字是玩笑提示，沒有效果
  '1208': { name: '若愚' },

  // 謙遜：和敵人比較邊值時，改由較低的一邊取勝
  '1241': { name: '謙遜', lowerWins: true },

  // 持平（原創補案）：首次受攻擊時，若本次防守邊低於自己其他三邊的點數，本次防守邊 +1
  '1243': firstDefense('1243', '持平', (ctx, a) =>
    SIDES.every((sd) => sd === a.defSide || ctx.stat(a.target, sd) > a.def)),

  // 據土（原創補案）：若己方控制的格數少於敵方（不含本牌），給自己朝向相鄰敵牌的邊各 +1
  '1260': {
    name: '據土',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const count = (p: Player) => ctx.s.board.filter((c, i) => c && i !== cell && c.owner === p).length;
      if (count(me.owner) >= count(other(me.owner))) return;
      const sides = SIDES.filter((sd) => {
        const n = neighbor(cell, sd);
        return n !== null && cardAt(ctx, n)?.owner === other(me.owner);
      });
      if (!sides.length) return;
      ctx.adjust(me, 1, sides);
      ctx.say(me, '1260', `劣勢時朝向敵軍的 ${sides.length} 邊各 +1`);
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

  // 抖M：不論敵人的點數，攻擊都可讓自己翻面
  '1320': { name: '抖M', alwaysFlipped: true },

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

  // 藏鋒（原創補案）：若落在角落，且只與一名敵人相鄰，給自己朝向該敵人的那一邊 +1
  '1330': {
    name: '藏鋒',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!CORNERS.has(cell)) return;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length !== 1) return;
      ctx.adjust(me, 1, [sideToward(cell, foes[0])!]);
      ctx.say(me, '1330', '朝向唯一相鄰敵軍的邊 +1');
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

  // 結姻：自身登場即倒戈。對方下一張登場的手牌也會立刻倒戈
  '1008': {
    name: '結姻',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foe = other(me.owner);
      ctx.s.effects[foe].nextCardDefects = true;
      ctx.say(me, '1008', '倒戈到對方，對方下一張牌也會倒戈');
      ctx.flip(cell, foe, cell);
      return 'skipAttack';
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
      ctx.say(me, '1976', '搶先進攻');
      return ctx.attack(cell, { only: entered }).includes(entered);
    },
  },
};

/** 引擎已實作此技能 ID */
/** 全部已實作的技能：Lv1 與 Lv2～Lv5 */
export const SKILLS: Record<string, SkillHandler> = { ...LV1_SKILLS, ...ADVANCED_SKILLS };

export const isImplemented = (id: string | undefined): boolean => !!id && id in SKILLS;

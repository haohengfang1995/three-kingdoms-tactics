import { CARD_MAP } from '../cards';
import { adjacentCells, CORNERS, EDGE_MIDS, neighbor, other, SIDES, sideToward } from '../board';
import { cardAt, drawNote, lowestTotal, once, ownersAround, selfStatus, statusEach, weakestSide, yeyan, type SkillHandler } from '../skill-kit';
import type { CardInstance, Player, Side } from '../types';
import { chainTo, drawOnEnter, emptySides, enterBoost, factionAt, forceAttack, grant, handWeakest, hasAdvisor, highestSide, kinBond, lose, rally2, removeHongyan, rouse, seize, seizedName, sow, thisTurnGuard, unitsOf } from './factories';

/**
 * 技能分類「登場：自己放上棋盤時發動」的技能，依參考技能 ID 註冊。
 * 分類由引擎時機自動判斷（skill-categories.ts）；同時屬於多類的技能放在排序最前面的分類。
 */
export const ENTER_SKILLS: Record<string, SkillHandler> = {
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
      const name = seizedName(ctx, t);
      ctx.leave(t);
      ctx.say(me, '1154', `移除 ${name}，${ctx.addStatus(me, { kind: 'muliao', n: 1 }) ? '自己取得幕僚' : '但自己沒能取得幕僚'}`);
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

  // 離心：登場時若恰有一個非女性鄰敵，迫使它攻擊它的友軍
  '1480': {
    name: '離心',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner)).filter((n) => !CARD_MAP[cardAt(ctx, n)!.defId].female);
      if (foes.length !== 1) return;
      forceAttack(ctx, me, '1480', foes[0]);
    },
  },

  // 青囊：登場時隨機找一個原先屬己方陣營的相鄰敵人，先清除技能，再翻回己方
  '1956': {
    name: '青囊',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const t = ctx.pick(ownersAround(ctx, cell, other(me.owner)).filter((n) => cardAt(ctx, n)!.origin === me.owner));
      if (t === undefined) return;
      const target = cardAt(ctx, t)!;
      ctx.say(me, '1956', '清除被奪走的友軍技能並翻回己方');
      ctx.addStatus(target, { kind: 'silence', n: 1 });
      // 技能失效可能觸發剛猛等技能，那張牌若已移走或換邊就不翻
      if (cardAt(ctx, t) === target && target.owner !== me.owner) ctx.flip(t, me.owner, cell);
    },
  },

  // 定數：登場會清掉相鄰敵軍的技能
  '1021': {
    name: '定數',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      const n = statusEach(ctx, foes, () => ({ kind: 'silence', n: 1 }));
      if (n) ctx.say(me, '1021', `${n} 名相鄰敵軍技能失效`);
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
      const n = statusEach(ctx, allies, () => ({ kind: 'muliao', n: 1 }));
      if (n) ctx.say(me, '1552', `${n} 名相鄰友軍取得幕僚`);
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

  // 劍圍（參考原名勇冠）：登場時自己按手牌張數加點，往後己方回合開始時扣 1 點
  '1061': {
    name: '劍圍',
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
      ctx.say(me, '1061', '回合開始，四邊各 −1');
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

  // 先登：自己登場按友軍數量扣點。其後每有一名友軍進場再扣 1 點
  '1104': {
    name: '先登',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ctx.s.board.filter((c, i) => c && i !== cell && c.owner === me.owner).length;
      if (!n) return;
      ctx.adjust(me, -n);
      ctx.say(me, '1104', `場上有 ${n} 名友軍，四邊各 −${n}`);
    },
    onOtherEnter(ctx, cell, entered) {
      const me = cardAt(ctx, cell)!;
      if (cardAt(ctx, entered)!.owner !== me.owner) return;
      ctx.adjust(me, -1);
      ctx.say(me, '1104', '友軍登場，四邊各 −1');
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

  // 回袖：若己方上一次出牌的武將仍在場且尚屬己方，使那張牌最弱的一邊 +1
  '1001': {
    name: '回袖',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const at = ctx.s.board.findIndex((c, i) => i !== cell && c?.uid === ctx.s.effects[me.owner].lastPlayedUid && c.owner === me.owner);
      if (at < 0) return;
      ctx.adjust(cardAt(ctx, at)!, 1, [weakestSide(ctx, at)]);
      ctx.say(me, '1001', '上一張出的牌最弱的一邊 +1');
    },
  },

  // 伏筆：若有兩名以上相鄰敵人，令其中總點數最低的一張朝向自己的邊值 −1
  '1086': {
    name: '伏筆',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length < 2) return;
      const low = lowestTotal(ctx, foes);
      ctx.adjust(cardAt(ctx, low)!, -1, [sideToward(low, cell)!]);
      ctx.say(me, '1086', '最弱的相鄰敵軍朝向自己的一邊 −1');
    },
  },

  // 見機：若自己面向至少一個空格，選擇對著空格的最低邊值，使該邊 +1
  '1110': {
    name: '見機',
    onEnter(ctx, cell) {
      const open = emptySides(ctx, cell);
      if (!open.length) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, [weakestSide(ctx, cell, open)]);
      ctx.say(me, '1110', '朝向空格的最低一邊 +1');
    },
  },

  // 渡援：讓自己與一名相鄰友軍朝向彼此的兩邊各 +1；沒有友軍時不發動
  '1142': {
    name: '渡援',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.length) return;
      const a = lowestTotal(ctx, allies);
      ctx.adjust(me, 1, [sideToward(cell, a)!]);
      ctx.adjust(cardAt(ctx, a)!, 1, [sideToward(a, cell)!]);
      ctx.say(me, '1142', '與一名相鄰友軍朝向彼此的邊各 +1');
    },
  },

  // 輯眾：若自己與至少兩張同陣營的己方牌相鄰，給自己最高的邊值 +1
  '1158': {
    name: '輯眾',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mine = CARD_MAP[me.defId].faction;
      if (ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === mine).length < 2) return;
      ctx.adjust(me, 1, [highestSide(ctx, cell)]);
      ctx.say(me, '1158', '最高的邊 +1');
    },
  },

  // 借隙：若落在四邊中間格，對著中央的那一邊 +1；中央是敵方牌時，連同它朝向自己的邊值 −1
  '1187': {
    name: '借隙',
    onEnter(ctx, cell) {
      if (!EDGE_MIDS.has(cell)) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, [sideToward(cell, 4)!]);
      const center = cardAt(ctx, 4);
      if (center && center.owner !== me.owner) ctx.adjust(center, -1, [sideToward(4, cell)!]);
      ctx.say(me, '1187', center && center.owner !== me.owner ? '朝向中央的一邊 +1，中央敵軍朝向自己的一邊 −1' : '朝向中央的一邊 +1');
    },
  },

  // 退居：若落在角落，給自己對著棋盤內的兩邊各 +1
  '1204': {
    name: '退居',
    onEnter(ctx, cell) {
      if (!CORNERS.has(cell)) return;
      const me = cardAt(ctx, cell)!;
      ctx.adjust(me, 1, SIDES.filter((sd) => neighbor(cell, sd) !== null));
      ctx.say(me, '1204', '對著棋盤內的兩邊各 +1');
    },
  },

  // 焰引：若只有一張相鄰敵牌，令該牌朝向自己的邊值 −1
  '1228': {
    name: '焰引',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length !== 1) return;
      ctx.adjust(cardAt(ctx, foes[0])!, -1, [sideToward(foes[0], cell)!]);
      ctx.say(me, '1228', '唯一的相鄰敵軍朝向自己的一邊 −1');
    },
  },

  // 分座：若落在中央而且相鄰己方牌至少兩張，給自己最弱的兩邊各 +1
  '1238': {
    name: '分座',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (cell !== 4 || ownersAround(ctx, cell, me.owner).length < 2) return;
      ctx.adjust(me, 1, [...SIDES].sort((a, b) => ctx.stat(cell, a) - ctx.stat(cell, b)).slice(0, 2));
      ctx.say(me, '1238', '最弱的兩邊各 +1');
    },
  },

  // 承志（原創）：登場時若相鄰有己方關羽或張苞，自己最弱的兩邊各 +1
  '9001': kinBond('9001', '承志', ['guanyu', 'zhangbao']),

  // 承矛（原創）：登場時若相鄰有己方張飛或關興，自己最弱的兩邊各 +1
  '9011': kinBond('9011', '承矛', ['zhangfei', 'guanxing']),

  // 爭鋒（原創）：己方上一張出的蜀國武將仍在場且屬己方時，登場那一步進攻的邊 +1
  '9012': {
    name: '爭鋒',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const at = ctx.s.board.findIndex((c, i) => i !== cell && c?.uid === ctx.s.effects[me.owner].lastPlayedUid && c.owner === me.owner);
      if (at < 0 || factionAt(ctx, at) !== 'shu') return;
      me.marks['9012:on'] = ctx.s.turnNo + 1;
      ctx.say(me, '9012', `跟上${CARD_MAP[cardAt(ctx, at)!.defId].name}，登場那一步進攻的邊 +1`);
    },
    modifyAttack(ctx, a) {
      if (a.entering && cardAt(ctx, a.from)!.marks['9012:on'] === ctx.s.turnNo + 1) a.atk += 1;
    },
  },

  // 破陣（原創）：登場時有兩名以上相鄰敵軍，登場那一步進攻的邊 +1
  '9013': {
    name: '破陣',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner)).length;
      if (foes < 2) return;
      me.marks['9013:on'] = ctx.s.turnNo + 1;
      ctx.say(me, '9013', `相鄰有 ${foes} 名敵軍，登場那一步進攻的邊 +1`);
    },
    modifyAttack(ctx, a) {
      if (a.entering && cardAt(ctx, a.from)!.marks['9013:on'] === ctx.s.turnNo + 1) a.atk += 1;
    },
  },

  // 助戰（原創）：登場時，相鄰的己方孫策四邊各 +1
  '9021': {
    name: '助戰',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const husbands = ownersAround(ctx, cell, me.owner).filter((n) => cardAt(ctx, n)!.defId === 'sunce');
      for (const n of husbands) ctx.adjust(cardAt(ctx, n)!, 1);
      if (husbands.length) ctx.say(me, '9021', '相鄰的孫策四邊各 +1');
    },
  },

  // 琴心（原創）：登場時，若場上有己方周瑜，所有相鄰敵軍中業炎 2（業炎 1 一到對手回合開始就回復，幾乎沒有效果）
  '9022': {
    name: '琴心',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (!ctx.s.board.some((c, i) => i !== cell && c?.owner === me.owner && c.defId === 'zhouyu')) return;
      const hit = statusEach(ctx, ownersAround(ctx, cell, other(me.owner)), () => ({ kind: 'yeyan', n: 2 }));
      if (hit) ctx.say(me, '9022', `周瑜在場，${hit} 名相鄰敵軍中業炎，四邊各 −2`);
    },
  },

  // 交鄰：若相鄰己方牌中同時有同陣營與不同陣營，給其中總點數最低的一張最弱邊 +2
  '1250': {
    name: '交鄰',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mine = CARD_MAP[me.defId].faction;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.some((n) => factionAt(ctx, n) === mine) || !allies.some((n) => factionAt(ctx, n) !== mine)) return;
      const low = lowestTotal(ctx, allies);
      ctx.adjust(cardAt(ctx, low)!, 2, [weakestSide(ctx, low)]);
      ctx.say(me, '1250', '相鄰最弱的友軍最弱的一邊 +2');
    },
  },

  // 引隊：若身邊有己方牌，給自己與總點數最低的相鄰友軍面向彼此的邊各 +1
  '1269': {
    name: '引隊',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (!allies.length) return;
      const a = lowestTotal(ctx, allies);
      ctx.adjust(me, 1, [sideToward(cell, a)!]);
      ctx.adjust(cardAt(ctx, a)!, 1, [sideToward(a, cell)!]);
      ctx.say(me, '1269', '與最弱的相鄰友軍面向彼此的邊各 +1');
    },
  },

  // 肅伍：若同一橫排另有己方牌，給其中總點數最低的一張最弱邊 +1
  '1377': {
    name: '肅伍',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const row = Math.floor(cell / 3) * 3;
      const mates = [row, row + 1, row + 2].filter((i) => i !== cell && cardAt(ctx, i)?.owner === me.owner);
      if (!mates.length) return;
      const low = lowestTotal(ctx, mates);
      ctx.adjust(cardAt(ctx, low)!, 1, [weakestSide(ctx, low)]);
      ctx.say(me, '1377', '同排最弱的友軍最弱的一邊 +1');
    },
  },

  // 覆算：若己方手牌少於敵方，令己方最左手牌的最低邊值 +1
  '1422': {
    name: '覆算',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[me.owner];
      if (!hand.length || hand.length >= ctx.s.hands[other(me.owner)].length) return;
      ctx.adjust(hand[0], 1, handWeakest(ctx, hand[0]));
      ctx.say(me, '1422', '最左邊手牌的最低一邊 +1');
    },
  },

  // 橫陣：給同一橫排總點數最低的一張其他己方牌，面向該排空格的一邊 +1
  '1435': {
    name: '橫陣',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const row = Math.floor(cell / 3) * 3;
      const mates = [row, row + 1, row + 2].filter((i) => i !== cell && cardAt(ctx, i)?.owner === me.owner);
      if (!mates.length) return;
      const low = lowestTotal(ctx, mates);
      const open = ([1, 3] as Side[]).filter((sd) => {
        const n = neighbor(low, sd);
        return n !== null && !cardAt(ctx, n);
      });
      if (!open.length) return;
      ctx.adjust(cardAt(ctx, low)!, 1, [weakestSide(ctx, low, open)]);
      ctx.say(me, '1435', '同排最弱的友軍朝向空格的邊 +1');
    },
  },

  // 開關：若身邊沒有友軍，給自己最弱的邊 +1
  '1476': {
    name: '開關',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ownersAround(ctx, cell, me.owner).length) return;
      ctx.adjust(me, 1, [weakestSide(ctx, cell)]);
      ctx.say(me, '1476', '最弱的一邊 +1');
    },
  },

  // 招援：若身邊有不同陣營的己方牌，令其中最弱的一張朝向自己的邊值 +1
  '1555': {
    name: '招援',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mine = CARD_MAP[me.defId].faction;
      const others = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) !== mine);
      if (!others.length) return;
      const low = lowestTotal(ctx, others);
      ctx.adjust(cardAt(ctx, low)!, 1, [sideToward(low, cell)!]);
      ctx.say(me, '1555', '不同陣營的相鄰友軍朝向自己的一邊 +1');
    },
  },

  // 應信：給相鄰的蜀方友軍中總點數最低的一張最弱邊 +2
  '1882': {
    name: '應信',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const shu = ownersAround(ctx, cell, me.owner).filter((n) => factionAt(ctx, n) === 'shu');
      if (!shu.length) return;
      const low = lowestTotal(ctx, shu);
      ctx.adjust(cardAt(ctx, low)!, 2, [weakestSide(ctx, low)]);
      ctx.say(me, '1882', '最弱的相鄰蜀將最弱的一邊 +2');
    },
  },

  // 先知：入場時給手牌加 1 點，再抽一張
  '1014': {
    name: '先知',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, 1);
      ctx.say(me, '1014', `己方手牌四邊各 +1，${drawNote(ctx, me.owner, 1).text}`);
    },
  },

  // 定論：登場會清掉場上所有敵軍的技能
  '1022': grant('1022', '定論', 'silence', (ctx, cell) => unitsOf(ctx, other(cardAt(ctx, cell)!.owner)), '名敵軍技能失效'),

  // 據守2：抵抗翻面，持續到兩回合內（持有者第 2 次回合開始前）
  '1042': selfStatus('1042', '據守2', (_ctx, me) => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start', count: 2 } }), '取得據守，到己方第 2 次回合開始前不會被進攻翻面'),

  // 鼓舞2：入場時場上友軍加 2 點
  '1071': {
    name: '鼓舞2',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = unitsOf(ctx, me.owner, cell);
      for (const a of allies) ctx.adjust(cardAt(ctx, a)!, 2);
      if (allies.length) ctx.say(me, '1071', `場上 ${allies.length} 張友軍四邊各 +2`);
    },
  },

  // 舉薦1、舉薦2：登場即抽 N 張
  '1075': { name: '舉薦1', onEnter: (ctx, cell) => drawOnEnter(ctx, cell, '1075', 1) },

  '1076': { name: '舉薦2', onEnter: (ctx, cell) => drawOnEnter(ctx, cell, '1076', 2) },

  // 破虜：使群雄單位失去技能（登場時，場上其他群雄單位技能失效）
  '1108': grant('1108', '破虜', 'silence', (ctx, cell) =>
    ctx.s.board.flatMap((c, i) => (c && i !== cell && CARD_MAP[c.defId].faction === 'qun' ? [i] : [])), '張群雄牌技能失效'),

  // 突圍：入場按相鄰敵人數給自己加點
  '1121': enterBoost('1121', '突圍', (ctx, cell) => ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)).length, '依相鄰敵軍數'),

  // 突擊1、突擊2：登場時若有至少兩個相鄰敵軍，自身加 N 點
  '1122': enterBoost('1122', '突擊1', (ctx, cell) => (ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)).length >= 2 ? 1 : 0), '相鄰敵軍兩名以上'),

  '1123': enterBoost('1123', '突擊2', (ctx, cell) => (ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)).length >= 2 ? 2 : 0), '相鄰敵軍兩名以上'),

  // 攬權2、篡權
  '1155': seize('1155', '攬權2', 2, false),

  '1159': seize('1159', '篡權', 1, true),

  // 連索、連橫、連貫、連攜：入場給指定的牌連鎖
  '1163': chainTo('1163', '連索', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner)),

  '1164': chainTo('1164', '連橫', (ctx, cell) => [cell, ...ownersAround(ctx, cell, cardAt(ctx, cell)!.owner)]),

  '1165': chainTo('1165', '連貫', (_ctx, cell) => [cell]),

  '1170': chainTo('1170', '連攜', (ctx, cell) => {
    const ally = ctx.pick(ownersAround(ctx, cell, cardAt(ctx, cell)!.owner));
    return ally === undefined ? [cell] : [cell, ally];
  }),

  // 安營：本卡進場的那一回合，自己免於翻面
  '1178': grant('1178', '安營', thisTurnGuard, (_ctx, cell) => [cell], '張牌到己方下回合開始前不會被進攻翻面'),

  // 陳營：本卡進場的那一回合，自己及相鄰友軍免於翻面
  '1179': grant('1179', '陳營', thisTurnGuard, (ctx, cell) => [cell, ...ownersAround(ctx, cell, cardAt(ctx, cell)!.owner)], '張牌到己方下回合開始前不會被進攻翻面'),

  // 幕簾：有相鄰友軍就能擋翻面。自身翻面後解除
  '1194': selfStatus('1194', '幕簾', () => ({ kind: 'mulian', n: 1 }), '取得幕簾'),

  // 業炎2、業炎3
  '1212': yeyan('1212', 2),

  '1213': yeyan('1213', 3),

  // 賀親、賀宴：登場移除相鄰／場上所有持有紅顏的單位
  '1276': removeHongyan('1276', '賀親', true),

  '1277': removeHongyan('1277', '賀宴', false),

  // 禁言：對方下一張出牌會失去技能。自身翻面後失效
  '1361': {
    name: '禁言',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const fx = ctx.s.effects[other(me.owner)];
      fx.silenceNextBy = me.uid;
      fx.silenceNextForever = true;
      ctx.say(me, '1361', '對方下一張牌技能失效');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.silenceNextBy === cardAt(ctx, cell)!.uid) {
        fx.silenceNextBy = 0;
        fx.silenceNextForever = false;
      }
    },
  },

  // 紅顏2
  '1412': selfStatus('1412', '紅顏2', () => ({ kind: 'hongyan', n: 2 }), '可抵抗 2 次翻面'),

  // 名門：入場把幕僚給予所有其他友軍
  '1553': grant('1553', '名門', 'muliao', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner, cell), '名友軍取得幕僚'),

  // 陷誣：登場使相鄰敵人失去技能。鎖定
  '1632': { ...grant('1632', '陷誣', 'silence', (ctx, cell) => ownersAround(ctx, cell, other(cardAt(ctx, cell)!.owner)), '名相鄰敵軍技能失效'), locked: true },

  // 陣列：登場時，依場上友軍人數給自己加點；兵列：依相鄰友軍人數
  '1991': enterBoost('1991', '陣列', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner, cell).length, '依場上友軍人數'),

  '1996': enterBoost('1996', '兵列', (ctx, cell) => ownersAround(ctx, cell, cardAt(ctx, cell)!.owner).length, '依相鄰友軍人數'),

  // 觀星：入場時可看見對手手牌及雙方後續可抽到的牌
  '1172': {
    name: '觀星',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const see = (c: CardInstance) => { c.seenBy = [...new Set([...(c.seenBy ?? []), me.owner])]; };
      ctx.s.hands[other(me.owner)].forEach(see);
      ctx.s.piles.forEach((pile) => pile.forEach(see));
      ctx.say(me, '1172', '看見對手手牌與雙方牌庫');
    },
  },

  // 奇謀、奇策：登場時令所有相鄰友軍／場上全部友軍立即進攻
  '1091': rouse('1091', '奇謀', true),

  '1092': rouse('1092', '奇策', false),

  // 詐降：剛入場便倒戈。首次遇到敵方攻擊時，無論點數都能被對方翻面
  '1301': {
    name: '詐降',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.say(me, '1301', '登場即倒戈');
      ctx.flip(cell, other(me.owner), cell);
      return 'skipAttack';
    },
    losesTo(ctx, cell) {
      return once(cardAt(ctx, cell)!, '1301:first');
    },
  },

  // 鈎鐮：入場拉近隔著空格的敵人
  '1401': {
    name: '鈎鐮',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      let n = 0;
      for (const sd of SIDES) {
        const mid = neighbor(cell, sd);
        const far = mid === null ? null : neighbor(mid, sd);
        if (mid === null || far === null || cardAt(ctx, mid) || cardAt(ctx, far)?.owner !== other(me.owner)) continue;
        if (ctx.move(far, mid)) n++;
      }
      if (n) ctx.say(me, '1401', `拉近 ${n} 名敵軍`);
    },
  },

  // 奇襲：登場時若正好只有一個相鄰敵人，便與它互換位置
  '1971': {
    name: '奇襲',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (foes.length !== 1 || !ctx.canMove()) return;
      // 先記技能再換位，戰報才會先寫技能、再寫移動
      ctx.say(me, '1971', `與唯一的相鄰敵軍 ${CARD_MAP[cardAt(ctx, foes[0])!.defId].name} 互換位置`);
      ctx.swap(cell, foes[0]);
    },
  },

  // 進諫：登場時若旁邊只有一名友軍，與該友軍換格
  '1094': {
    name: '進諫',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const allies = ownersAround(ctx, cell, me.owner);
      if (allies.length !== 1 || !ctx.canMove()) return;
      ctx.say(me, '1094', `與唯一的相鄰友軍 ${CARD_MAP[cardAt(ctx, allies[0])!.defId].name} 換格`);
      ctx.swap(cell, allies[0]);
    },
  },

  // 衝陣：登場時若正好有一個隔格敵人，就朝它移動
  '1148': {
    name: '衝陣',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const mids = SIDES.flatMap((sd) => {
        const mid = neighbor(cell, sd);
        const far = mid === null ? null : neighbor(mid, sd);
        return mid !== null && far !== null && !cardAt(ctx, mid) && cardAt(ctx, far)?.owner === other(me.owner) ? [mid] : [];
      });
      if (mids.length !== 1 || !ctx.move(cell, mids[0])) return;
      ctx.say(me, '1148', '衝向隔一格的敵軍');
    },
  },

  // 築壘：入場時給己方工事施加據守 1
  '1048': {
    name: '築壘',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const works = unitsOf(ctx, me.owner).filter((i) => CARD_MAP[cardAt(ctx, i)!.defId].structure);
      const n = statusEach(ctx, works, () => ({ kind: 'jushou', n: 1, until: { player: me.owner, phase: 'start' } }));
      if (n) ctx.say(me, '1048', `${n} 個己方工事取得據守`);
    },
  },

  // 爭先：登場清掉敵方工事，另按己方工事數給點數加成
  '1240': {
    name: '爭先',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const isWork = (i: number) => !!CARD_MAP[cardAt(ctx, i)!.defId].structure;
      const theirs = unitsOf(ctx, other(me.owner)).filter(isWork);
      for (const t of theirs) ctx.leave(t);
      const mine = unitsOf(ctx, me.owner).filter(isWork).length;
      if (mine) ctx.adjust(me, mine);
      if (theirs.length || mine) ctx.say(me, '1240', `清除 ${theirs.length} 個敵方工事${mine ? `，依己方工事數四邊各 +${mine}` : ''}`);
    },
  },

  // 整帆、整編、整旗、整航：入場給予護衛／護駕，自身倒戈或離場即解除
  '1313': rally2('1313', '整帆', 'huwei', (ctx, cell) => [cell, ...ownersAround(ctx, cell, cardAt(ctx, cell)!.owner)], false),

  '1311': rally2('1311', '整編', 'huwei', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner), false),

  '1312': rally2('1312', '整旗', 'huwei', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner), true),

  '1314': rally2('1314', '整航', 'hujia', (ctx, cell) => unitsOf(ctx, cardAt(ctx, cell)!.owner), true),

  // 洛神：入場時收回己方上一張出牌。若那張牌已倒向敵方，再獲一次出牌機會
  '1003': {
    name: '洛神',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const uid = ctx.s.effects[me.owner].lastPlayedUid;
      const at = ctx.s.board.findIndex((c, i) => c?.uid === uid && i !== cell);
      if (at < 0) return;
      const defected = cardAt(ctx, at)!.owner !== me.owner;
      const name = CARD_MAP[cardAt(ctx, at)!.defId].name;
      ctx.returnToHand(at, me.owner);
      if (defected) ctx.s.effects[me.owner].extraTurn = true;
      ctx.say(me, '1003', defected ? `收回已倒戈到對手那邊的 ${name}，再出一次牌` : `收回己方上一張出牌 ${name}`);
    },
  },

  // 締盟：對手下一張牌無論放哪都不能攻擊到回合結束。自身翻面後失效
  '1256': {
    name: '締盟',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].noAttackNextBy = me.uid;
      ctx.say(me, '1256', '對手下一張牌本回合不能進攻');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.noAttackNextBy === cardAt(ctx, cell)!.uid) fx.noAttackNextBy = 0;
    },
  },

  // 內助：登場時於隨機空格召喚同等級的祝融
  '1266': {
    name: '內助',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const at = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (at === undefined) return;
      ctx.say(me, '1266', '召喚祝融');
      const wife = ctx.summon(at, 'zhurong', me.owner, me.level, false);
      if (wife) wife.marks.summoner = me.uid;
    },
  },

  // 嘲諷：施壓迫使對方下一張出牌優先放到身旁。自身翻面後失效
  '1279': {
    name: '嘲諷',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      ctx.s.effects[other(me.owner)].tauntBy = me.uid;
      ctx.say(me, '1279', '對方下一張牌必須打在相鄰格');
    },
    onFlipped(ctx, cell, prevOwner) {
      const fx = ctx.s.effects[other(prevOwner)];
      if (fx.tauntBy === cardAt(ctx, cell)!.uid) fx.tauntBy = 0;
    },
  },

  // 化身：入場有一半機會在隨機位置召喚一個翻面前會消失的分身，這個分身另有鬼道
  '1384': {
    name: '化身',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (me.token || ctx.random(2)) return;
      const at = ctx.pick(ctx.s.board.flatMap((c, i) => (c ? [] : [i])));
      if (at === undefined) return;
      ctx.say(me, '1384', '召喚帶有鬼道的分身');
      const clone = ctx.summon(at, me.defId, me.owner, me.level, true);
      if (clone) clone.marks['gain:1433'] = 1;
    },
  },

  // 離間1、離間2：登場後迫使隨機 N 個相鄰非女性敵人攻擊它們的友軍
  '1488': sow('1488', 1),

  '1489': sow('1489', 2),

  // 盟主：登場按相鄰友軍數提高己方手牌點數，每失去一名友軍則扣回 1
  '1554': {
    name: '盟主',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const n = ownersAround(ctx, cell, me.owner).length;
      if (!n) return;
      for (const c of ctx.s.hands[me.owner]) ctx.adjust(c, n);
      me.marks['1554:left'] = n;
      ctx.say(me, '1554', `依相鄰友軍數，己方手牌四邊各 +${n}`);
    },
    onAnyFlipped(ctx, cell, flipped, prevOwner) {
      lose(ctx, cell, prevOwner === cardAt(ctx, cell)!.owner && flipped !== cell);
    },
    onAnyLeave(ctx, cell, left) {
      lose(ctx, cell, left.owner === cardAt(ctx, cell)!.owner);
    },
  },

  // 民望（劉備）：登場時若己方手牌比對手少，抽 1 張
  '1192-liubei': {
    name: '民望',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      if (ctx.s.hands[me.owner].length >= ctx.s.hands[other(me.owner)].length) return;
      ctx.say(me, '1192-liubei', `手牌比對手少，${drawNote(ctx, me.owner, 1).text}`);
    },
  },

  // 直諫（張昭）：相鄰敵軍中總點數最高的一張，朝向自己的邊 −1
  '1192-zhangzhao': {
    name: '直諫',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const foes = ownersAround(ctx, cell, other(me.owner));
      if (!foes.length) return;
      const top = foes.reduce((a, b) => (ctx.total(b) > ctx.total(a) ? b : a));
      ctx.adjust(cardAt(ctx, top)!, -1, [sideToward(top, cell)!]);
      ctx.say(me, '1192-zhangzhao', `${CARD_MAP[cardAt(ctx, top)!.defId].name} 朝向自己的一邊 −1`);
    },
  },

  // 王佐（荀彧）：己方總點數最低的一張手牌四邊各 +1
  '1195-xunyu': {
    name: '王佐',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const hand = ctx.s.hands[me.owner];
      if (!hand.length) return;
      const low = hand.reduce((a, b) => (ctx.handTotal(b) < ctx.handTotal(a) ? b : a));
      ctx.adjust(low, 1);
      ctx.say(me, '1195-xunyu', `手牌 ${CARD_MAP[low.defId].name} 四邊各 +1`);
    },
  },

  // 輔弼（張昭）：帶幕僚或幕簾的己方牌各自最弱的一邊 +1
  '1195-zhangzhao': {
    name: '輔弼',
    onEnter(ctx, cell) {
      const me = cardAt(ctx, cell)!;
      const targets = [...unitsOf(ctx, me.owner, cell), cell].filter((n) => hasAdvisor(ctx, cardAt(ctx, n)!));
      if (!targets.length) return;
      for (const n of targets) ctx.adjust(cardAt(ctx, n)!, 1, [weakestSide(ctx, n)]);
      ctx.say(me, '1195-zhangzhao', `${targets.length} 名帶幕僚或幕簾的己方牌最弱的一邊 +1`);
    },
  },
};

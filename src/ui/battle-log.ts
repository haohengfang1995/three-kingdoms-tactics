import { opposite, other } from '../engine/board';
import { CARD_MAP } from '../engine/cards';
import type { FlipCompare, GameEvent, GameState, Player } from '../engine/types';
import { CELL_NAME, fmt, SIDE_LABEL } from './html';

/** 戰報：把引擎事件寫成文字。純函式，不碰畫面 */

export interface LogEntry {
  text: string;
  /** 這行屬於哪一方（決定顏色） */
  who?: Player;
  kind?: 'move' | 'flip' | 'blocked' | 'skill' | 'note';
}

/**
 * 把一個事件寫成戰報；翻面會附上比點的邊與點數，不是比點造成的翻面註明是技能造成的。
 * whoName 決定怎麼稱呼雙方（「你」「電腦」或好友對戰的暱稱）。
 */
export function eventEntry(e: GameEvent, before: GameState, after: GameState, whoName: (p: Player) => string): LogEntry | null {
  const cardAt = (cell: number) => after.board[cell] ?? before.board[cell];
  const nameAt = (cell: number) => {
    const c = cardAt(cell);
    return c ? CARD_MAP[c.defId].name : '？';
  };
  switch (e.type) {
    case 'place': {
      const c = before.hands[e.player].find((h) => h.uid === e.uid);
      // 好友對戰中對手的手牌是看不到內容的牌，改用棋盤上的牌名
      return { text: `${whoName(e.player)}打出 ${c && !c.hidden ? CARD_MAP[c.defId].name : nameAt(e.cell)}，放在${CELL_NAME[e.cell]}`, who: e.player, kind: 'move' };
    }
    case 'flip': {
      // 牌名用事件當下記下的值：同一步裡被翻的牌可能之後離場（例如死節），格子已經空了
      // 自己倒戈（結姻、詐降、叛亂等）：沒有別的牌翻它
      if (e.by === e.cell) return { text: `${e.name} 倒戈到${whoName(e.to)}這一方`, who: e.to, kind: 'flip' };
      const victim = `${whoName(other(e.to))}的${e.name}`;
      const attacker = e.byName ? `${whoName(e.byOwner ?? e.to)}的${e.byName}` : whoName(e.to);
      // 進攻的牌和拿到牌的不是同一方（離間迫使敵軍打自己人）：註明翻給誰
      const gain = e.byOwner !== undefined && e.byOwner !== e.to ? `，歸${whoName(e.to)}` : '';
      if (e.combo || !e.cmp) return { text: `${attacker} 以技能把 ${victim} 翻面${gain}`, who: e.to, kind: 'flip' };
      return { text: `${attacker} 把 ${victim} 翻面（${compareText(e.cmp)}）${gain}`, who: e.to, kind: 'flip' };
    }
    case 'miss': {
      // 被迫進攻自己的友軍（雙方同一持有方），或護衛、護駕反攻敵軍，比點沒贏
      const side = `${whoName(e.owner)}的`;
      const targetSide = `${whoName(e.targetOwner ?? e.owner)}的`;
      const atk = `${SIDE_LABEL[e.atkSide]} ${fmt(e.atk)}`;
      const facing = e.defSide === opposite(e.atkSide);
      const def = `${facing ? '' : '對方'}${SIDE_LABEL[e.defSide]}${facing ? '' : '邊'} ${fmt(e.def)}`;
      const why = e.lower ? `${atk} 不比 ${def} 低，點數較低者勝` : `${atk} 沒有大於 ${def}`;
      return { text: `${side}${e.byName} 沒能把 ${targetSide}${e.name} 翻面（${why}）`, who: e.owner, kind: 'skill' };
    }
    // 持有方與牌名用事件當下記下的值：同一步裡這張牌可能之後又被翻走或換成別的牌
    case 'blocked':
      return { text: `${whoName(e.owner)}的${e.name} 受【${e.reason}】保護，沒有被翻面`, who: e.owner, kind: 'blocked' };
    case 'skill':
      if (e.player !== undefined) return { text: `${whoName(e.player)}${e.text}`, who: e.player, kind: 'skill' };
      return { text: `${whoName(e.owner)}的${e.text}`, who: e.owner, kind: 'skill' };
    case 'leave': {
      if (!e.clone) return { text: `${e.name} 離場`, kind: 'skill' };
      // 分身將被翻面而消失：寫出誰進攻、比點內容
      const c = e.clone;
      const clone = `${whoName(c.owner)}的${e.name}（分身）`;
      const by = c.byName ? `${whoName(c.byOwner ?? other(c.owner))}的${c.byName} ` : '';
      if (c.cmp) return { text: `${by}進攻 ${clone}（${compareText(c.cmp)}），分身消失`, kind: 'flip' };
      return { text: `${clone} 將被${by ? `${by.trim()} ` : ''}翻面，分身消失`, kind: 'flip' };
    }
    case 'summon': return { text: `召喚了 ${e.name}`, kind: 'skill' };
    case 'move': return { text: `${nameAt(e.to)} 從${CELL_NAME[e.from]}移到${CELL_NAME[e.to]}`, kind: 'skill' };
    case 'discard': return { text: `${whoName(e.player)}棄掉 ${e.count} 張手牌`, who: e.player, kind: 'skill' };
    case 'turnLimit': return { text: `已經下了 ${e.limit} 手，對局到此結束，依目前盤面計分`, kind: 'note' };
    case 'draw': return { text: `${whoName(e.player)}從牌庫抽了 ${e.count} 張`, who: e.player, kind: 'skill' };
  }
}

/**
 * 比點翻面的說明，用引擎記下的實際比較內容：
 * 一般是「右 8 > 左 4」；技能改了比較的邊或點數時附上技能名稱與說明（例如點破改比對方最低的邊）。
 */
export function compareText(c: FlipCompare): string {
  const tag = c.skills.length ? `。${c.skills.map((k) => `【${k.name}】${k.desc}`).join('；')}` : '';
  const atk = `${SIDE_LABEL[c.atkSide]} ${fmt(c.atk)}`;
  const facing = c.defSide === opposite(c.atkSide);
  const def = `${facing ? '' : '對方'}${SIDE_LABEL[c.defSide]}${facing ? '' : '邊'} ${fmt(c.def)}`;
  if (c.rule === 'lower') return `${atk} < ${def}，點數較低者勝${tag}`;
  if (c.rule === 'always') return `被進攻就一定會翻面${tag}`;
  if (c.rule === 'skillless') return `沒有技能（或技能失效）的牌一定會被翻面${tag}`;
  return `${atk} > ${def}${tag}`;
}

import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, DECK_SIZE, legalCells, legalMoves, handStat, hasStatus, score, skillIdsOf, makeCard, viewFor } from './engine';
import { chooseMove } from './ai';
import { CARDS, CARD_MAP } from './cards';
import { levelOf, MAX_LEVEL } from './levels';
import { CARD_SKILL_SUPPLEMENTS } from './level-skill-supplements';
import { SKILLS, isImplemented } from './skills';
import type { GameState, Player } from './types';

/*
 * 測試用武將（Lv1，上／右／下／左）：
 *   趙雲 6/6/6/6、馬超 3/8/3/8、關羽 8/3/4/7 —— 白板
 *   貂蟬 1/1/1/1 —— 離心未實作，對戰中等同白板
 */
const W = ['zhaoyun', 'zhaoyun', 'zhaoyun', 'zhaoyun'];

function play(s: GameState, h: number, c: number) {
  return applyMove(s, { handIndex: h, cell: c }).state;
}
const owner = (s: GameState, cell: number) => s.board[cell]!.owner;
const stats = (s: GameState, cell: number) => [0, 1, 2, 3].map((sd) => boardStat(s, cell, sd as 0));

describe('資料', () => {
  it('Lv1 點數與技能取自參考資料', () => {
    expect(levelOf('caocao', 1)!.stats).toEqual([5, 4, 6, 4]);
    expect(skillIdsOf(makeCard('caocao', 0))).toEqual(['1521']);
    expect(skillIdsOf(makeCard('zhangliao', 0))).toEqual(['1061', '1062']);
  });

  it('Lv1 沒有技能的武將是白板', () => {
    expect(levelOf('guanyu', 1)!.skills).toEqual([]);
    expect(levelOf('gongsunzan', 1)!.skills).toEqual([]);
  });

  it('註冊表的技能 ID 都出現在等級資料中', () => {
    const known = new Set<string>();
    for (const c of CARDS)
      for (let l = 1; l <= MAX_LEVEL; l++) for (const k of levelOf(c.id, l)?.skills ?? []) if (k.id) known.add(k.id);
    // 非數字的 ID 是工事自帶的效果（例如鐵蒺藜），不在等級資料中
    expect(Object.keys(SKILLS).filter((id) => /^\d+$/.test(id) && !known.has(id))).toEqual([]);
  });

  it('輸出全等級技能覆蓋率', () => {
    const ids = new Set<string>();
    for (const c of CARDS) for (let l = 1; l <= MAX_LEVEL; l++) for (const k of levelOf(c.id, l)?.skills ?? []) if (k.id) ids.add(k.id);
    console.info(`全等級技能覆蓋率：${[...ids].filter(isImplemented).length}/${ids.size}`);
  });

  it('輸出 Lv1 技能覆蓋率', () => {
    const ids = new Set(CARDS.flatMap((c) => skillIdsOf(makeCard(c.id, 0))));
    const done = [...ids].filter(isImplemented);
    console.info(`Lv1 技能覆蓋率：${done.length}/${ids.size}`);
    expect(done.length).toBeGreaterThan(0);
  });
});

describe('基本翻牌', () => {
  it('點數大於相鄰敵卡才會翻轉', () => {
    let s = createGame(['zhaoyun', ...W], ['guanyu', 'machao', ...W.slice(2)], 0);
    s = play(s, 0, 4); // 趙雲上 6
    s = play(s, 1, 1); // 馬超下 3 < 6，不翻
    expect(owner(s, 4)).toBe(0);
    s = play(s, 0, 8);
    s = play(s, 0, 7); // 關羽上 8 > 趙雲下 6，翻
    expect(owner(s, 4)).toBe(1);
  });
});

describe('Lv1 技能', () => {
  it('謙遜：較低的一邊獲勝', () => {
    let s = createGame(['luxun', ...W], ['diaochan', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 貂蟬左 1 < 陸遜右 6 → 翻
    expect(owner(s, 0)).toBe(1);
  });

  it('抖M：不論點數都會被翻', () => {
    let s = createGame(['zhoutai', ...W], ['diaochan', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1);
    expect(owner(s, 0)).toBe(1);
  });

  it('伏擊：初次被相鄰敵攻擊時反翻攻擊者', () => {
    let s = createGame(['panzhang', ...W], [...W, 'zhaoyun'], 0);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 趙雲下 6 > 潘璋上 5，但被伏擊
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 4)).toBe(0);
  });

  it('守隘：登場回合結束時朝向空格的最低邊 +1', () => {
    let s = createGame(['panzhang', ...W], W.concat('zhaoyun'), 0);
    s = play(s, 0, 4); // 潘璋 5/4/5/5，右邊最低
    expect(stats(s, 4)).toEqual([5, 5, 5, 5]);
  });

  it('反骨：相鄰友軍被翻時跟著倒戈', () => {
    let s = createGame(['weiyan', 'diaochan', ...W.slice(1)], ['zhaoyun', 'guanyu', ...W.slice(2)], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 2); // 關羽左 7 > 貂蟬右 1
    expect(owner(s, 1)).toBe(1);
    expect(owner(s, 0)).toBe(1);
  });

  it('箭矢：穿過空格攻擊', () => {
    let s = createGame(['huangzhong', ...W], ['diaochan', ...W], 1);
    s = play(s, 0, 2);
    s = play(s, 0, 0); // 黃忠右 4 > 貂蟬左 1，中間隔空格
    expect(owner(s, 2)).toBe(0);
  });

  it('點破：用敵人最低的邊比點', () => {
    let s = createGame(['jiangwei', ...W], ['machao', ...W], 1);
    s = play(s, 0, 1); // 馬超左 8，最低邊 3
    s = play(s, 0, 0); // 姜維右 5 > 3
    expect(owner(s, 1)).toBe(0);
  });

  it('結姻：自身倒戈，對方下一張牌也倒戈', () => {
    let s = createGame(['sunshangxiang', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    expect(owner(s, 4)).toBe(1);
    expect(s.effects[1].nextCardDefects).toBe(true);
    s = play(s, 0, 0);
    expect(owner(s, 0)).toBe(0);
    expect(s.effects[1].nextCardDefects).toBe(false);
  });

  it('飛矢：周圍無敵人時搶先攻擊進場的敵人', () => {
    let s = createGame(['zhangren', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4); // 張任上 7
    s = play(s, 0, 1); // 趙雲下 6 → 被搶先翻轉
    expect(owner(s, 1)).toBe(0);
  });

  it('先驅：己方手牌各邊 +1；天香會擋下敵方的增點', () => {
    let s = createGame(['guojia', ...W], ['xiaoqiao', ...W], 0);
    s = play(s, 0, 0);
    expect(handStat(s.hands[0][0], 0)).toBe(7);
    s = createGame(['guojia', ...W], ['xiaoqiao', ...W], 1);
    s = play(s, 0, 8);
    s = play(s, 0, 0);
    expect(handStat(s.hands[0][0], 0)).toBe(6);
  });

  it('國色：己方增點多加 1', () => {
    let s = createGame(['daqiao', 'guojia', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 8);
    s = play(s, 0, 6);
    s = play(s, 0, 0); // 郭嘉先驅 +1，國色再 +1
    expect(handStat(s.hands[0][0], 0)).toBe(8);
  });

  it('勇冠：按手牌張數加點，之後己方回合開始扣 1', () => {
    let s = createGame(['zhangliao', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    expect(boardStat(s, 4, 0)).toBe(7);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    expect(boardStat(s, 4, 0)).toBe(6);
  });

  it('叛亂：回合結束時這回合沒翻過敵人就倒戈', () => {
    let s = createGame(['menghuo', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    expect(owner(s, 4)).toBe(1);
  });

  it('協同：相鄰友軍翻轉敵牌後跟著進攻', () => {
    let s = createGame(['guanping', 'machao', 'zhaoyun', ...W.slice(2)], ['diaochan', 'diaochan', ...W.slice(1)], 0);
    s = play(s, 0, 3); // 關平
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 8); // 馬超
    s = play(s, 0, 6); // 貂蟬上 1 < 關平下 3，不翻
    s = play(s, 0, 0); // 趙雲翻 1 號貂蟬 → 關平跟著攻擊 6 號
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 6)).toBe(0);
  });

  it('先登、破浪：第一張牌右下 +1；友軍進場再扣 1', () => {
    let s = createGame(['sunjian', 'machao', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0); // 孫堅 7/7/7/7，己方第一張 → 右、下 +1
    expect(stats(s, 0)).toEqual([7, 8, 8, 7]);
    s = play(s, 0, 6);
    s = play(s, 0, 8); // 馬超進場 → 孫堅各邊 -1
    expect(stats(s, 0)).toEqual([6, 7, 7, 6]);
  });
});

describe('狀態與技能失效', () => {
  it('定數：相鄰敵軍技能失效（陸遜的謙遜不再生效）', () => {
    let s = createGame(['simayi', ...W], ['luxun', ...W], 1);
    s = play(s, 0, 1);
    s = play(s, 0, 0); // 司馬懿右 4 vs 陸遜左 6
    expect(owner(s, 1)).toBe(1);
    expect(hasStatus(s.board[1]!, 'silence')).toBe(true);
  });

  it('潛襲：敵軍技能失效到本回合結束', () => {
    let s = createGame(['lvmeng', ...W], ['luxun', ...W], 1);
    s = play(s, 0, 1);
    s = play(s, 0, 0); // 呂蒙右 5 vs 陸遜左 6，謙遜失效 → 不翻
    expect(owner(s, 1)).toBe(1);
    expect(s.board[1]!.statuses).toEqual([]);
  });

  it('據守1：抵抗翻面到己方下次出牌前', () => {
    let s = createGame(['caoren', ...W], ['guanyu', ...W], 0);
    s = play(s, 0, 4);
    const { state, events } = applyMove(s, { handIndex: 0, cell: 7 }); // 關羽上 8 > 曹仁下 6
    expect(owner(state, 4)).toBe(0);
    expect(events.some((e) => e.type === 'blocked')).toBe(true);
    s = play(state, 0, 0);
    expect(hasStatus(s.board[4]!, 'jushou')).toBe(false);
  });

  it('禁聲：對方下一張牌本回合技能失效', () => {
    let s = createGame(['yujin', ...W], ['guojia', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8); // 先驅不發動
    expect(handStat(s.hands[1][0], 0)).toBe(6);
    expect(s.board[8]!.statuses).toEqual([]);
  });

  it('圍潰：四周都是敵牌的敵人浸水', () => {
    let s = createGame(['zhaoyun', 'xunyou', ...W.slice(1)], ['lvbu', ...W], 1);
    s = play(s, 0, 0); // 呂布
    s = play(s, 0, 1); // 趙雲左 6 < 呂布右 7
    s = play(s, 0, 8);
    s = play(s, 0, 3); // 荀攸上 4 < 呂布下 8；呂布四周都是敵牌
    expect(owner(s, 0)).toBe(1);
    expect(hasStatus(s.board[0]!, 'jinshui')).toBe(true);
  });

  it('連環：被翻面的敵人帶著連鎖再進攻一次', () => {
    let s = createGame(['pangtong', 'zhaoyun', ...W.slice(1)], ['guanyu', 'diaochan', ...W.slice(1)], 1);
    s = play(s, 0, 1); // 關羽
    s = play(s, 0, 8); // 龐統：關羽取得連鎖
    s = play(s, 0, 4); // 貂蟬
    s = play(s, 0, 2); // 趙雲翻關羽 → 關羽下 4 > 貂蟬上 1
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 4)).toBe(0);
  });

  it('心術、幕僚：翻過來的牌取得幕僚，有相鄰友軍時擋一次翻面', () => {
    let s = createGame(['masu', ...W], ['diaochan', 'guanyu', ...W.slice(1)], 1);
    s = play(s, 0, 1);
    s = play(s, 0, 0); // 馬謖翻貂蟬
    expect(hasStatus(s.board[1]!, 'muliao')).toBe(true);
    s = play(s, 0, 2); // 關羽左 7 > 貂蟬右 1，被幕僚擋下
    expect(owner(s, 1)).toBe(0);
    expect(hasStatus(s.board[1]!, 'muliao')).toBe(false);
  });

  it('業炎1：相鄰敵軍扣 1 點，持有者回合開始回復', () => {
    let s = createGame(['zhouyu', ...W], ['zhaoyun', ...W], 1);
    s = play(s, 0, 1);
    const { state, events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('業炎'))).toBe(true);
    expect(owner(state, 1)).toBe(1); // 周瑜右 5 不大於 5
    // 回合開始在上一手結束時就處理：對手的回合一開始業炎就回復
    expect(boardStat(state, 1, 3)).toBe(6);
  });

  it('締約：對手下一張牌放在身旁就不能攻擊', () => {
    let s = createGame(['lusu', ...W], ['guanyu', ...W], 0);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 關羽下 4 > 魯肅上 2，但不能攻擊
    expect(owner(s, 4)).toBe(0);
  });

  it('名士：相鄰友軍取得幕僚', () => {
    let s = createGame(['zhaoyun', 'yuanshao', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    expect(hasStatus(s.board[0]!, 'muliao')).toBe(true);
  });

  it('紅顏1：抵抗 1 次翻面', () => {
    let s = createGame(['caiwenji', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    const { state, events } = applyMove(s, { handIndex: 0, cell: 1 });
    expect(events.some((e) => e.type === 'blocked' && e.cell === 4 && e.reason === '紅顏')).toBe(true);
    // 擋下後輪到蔡文姬方的回合，【離殤】讓她離場
    expect(state.board[4]).toBeNull();
  });
});

describe('亂數、離場與分身', () => {
  /** 找出讓 check 成立的種子，確認 50% 機率的兩種結果都會出現 */
  function seedsFor(run: (seed: number) => boolean) {
    const hit: number[] = [], miss: number[] = [];
    for (let seed = 1; seed <= 40; seed++) (run(seed) ? hit : miss).push(seed);
    return { hit, miss };
  }

  it('同一個種子得到同樣結果', () => {
    const go = (seed: number) => {
      let s = createGame(['zuoci', ...W], ['zhaoyun', ...W], 0, seed);
      s = play(s, 0, 4);
      return s.board.map((c) => (c ? `${c.defId}${c.token ? '*' : ''}` : '-')).join();
    };
    expect(go(7)).toBe(go(7));
  });

  it('奇兵：令相鄰友軍進攻', () => {
    let s = createGame(['machao', 'jiaxu', ...W.slice(1)], ['diaochan', ...W], 0);
    s = play(s, 0, 5);
    s = play(s, 0, 2); // 貂蟬下 1 < 馬超上 3
    s = play(s, 0, 4); // 賈詡 → 馬超上 3 > 貂蟬下 1
    expect(owner(s, 2)).toBe(0);
  });

  it('攬權1：移除有幕僚的敵人，自己取得幕僚', () => {
    let s = createGame(['caopi', ...W], ['zhangzhao', ...W], 1);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    expect(s.board[0]).toBeNull();
    expect(hasStatus(s.board[8]!, 'muliao')).toBe(true);
  });

  it('洛水：收回己方上一張打出的牌', () => {
    let s = createGame(['zhaoyun', 'zhenji', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 4);
    expect(s.board[0]).toBeNull();
    expect(s.hands[0].length).toBe(4);
  });

  it('雷擊：同一直線上可攻擊，只隨機翻一張', () => {
    let s = createGame(['zhangjiao', ...W], ['diaochan', 'diaochan', ...W.slice(2)], 1);
    s = play(s, 0, 2);
    s = play(s, 0, 8);
    s = play(s, 0, 6);
    s = play(s, 0, 0); // 右 3 > 1、下 7 > 1，只翻一張
    expect([owner(s, 2), owner(s, 6)].filter((o) => o === 0).length).toBe(1);
  });

  it('離心：唯一的非女性鄰敵被迫攻擊友軍', () => {
    let s = createGame(['zhaoyun', 'diaochan', ...W.slice(1)], ['guanyu', 'xiaoqiao', ...W.slice(1)], 1);
    s = play(s, 0, 1); // 關羽
    s = play(s, 0, 6);
    s = play(s, 0, 2); // 小喬
    s = play(s, 0, 0); // 貂蟬 → 關羽右 3 > 小喬左 1
    expect(owner(s, 2)).toBe(0);
    expect(owner(s, 1)).toBe(1);
  });

  it('雙雄：非本回合入場的顏良將被翻面時換成文醜', () => {
    let s = createGame(['yanliang', ...W], ['guanyu', ...W], 0);
    s = play(s, 0, 4);
    s = play(s, 0, 7); // 關羽上 8 > 顏良下 7
    expect(s.board[4]!.defId).toBe('wenchou');
    expect(owner(s, 4)).toBe(0);
  });

  it('分身：一半機會召喚分身，分身被翻面前消失', () => {
    const { hit, miss } = seedsFor((seed) => {
      let s = createGame(['zuoci', ...W], ['zhaoyun', ...W], 0, seed);
      s = play(s, 0, 4);
      return s.board.some((c) => c?.token);
    });
    expect(hit.length).toBeGreaterThan(0);
    expect(miss.length).toBeGreaterThan(0);
    let s = createGame(['zuoci', ...W], ['zhaoyun', ...W], 0, hit[0]);
    s = play(s, 0, 4);
    const at = s.board.findIndex((c) => c?.token);
    expect(s.board[at]!.defId).toBe('zuoci');
  });

  it('青囊：把原屬己方的相鄰敵人清除技能後翻回', () => {
    let s = createGame(['diaochan', 'huatuo', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 趙雲翻貂蟬
    expect(owner(s, 0)).toBe(1);
    s = play(s, 0, 3); // 華佗
    expect(owner(s, 0)).toBe(0);
    expect(hasStatus(s.board[0]!, 'silence')).toBe(true);
  });

  it('傳世：將被翻面時離場，相鄰友軍取得方術', () => {
    let s = createGame(['zhaoyun', 'huatuo', ...W.slice(1)], ['zhaoyun', 'guanyu', ...W.slice(1)], 0);
    s = play(s, 0, 1);
    s = play(s, 0, 6);
    s = play(s, 0, 4); // 華佗
    s = play(s, 0, 7); // 關羽上 8 > 華佗下 3
    expect(s.board[4]).toBeNull();
    expect(hasStatus(s.board[1]!, 'fangshu')).toBe(true);
  });

  it('妖惑：進場的鄰敵有一半機會變成己方複製品', () => {
    const { hit, miss } = seedsFor((seed) => {
      let s = createGame(['yuji', ...W], ['zhaoyun', ...W], 0, seed);
      s = play(s, 0, 4);
      s = play(s, 0, 1);
      return s.board[1]!.defId === 'yuji' && owner(s, 1) === 0;
    });
    expect(hit.length).toBeGreaterThan(0);
    expect(miss.length).toBeGreaterThan(0);
  });

  it('離殤：己方回合開始時離場，下一張牌各邊 +2', () => {
    let s = createGame(['caiwenji', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 4);
    expect(s.board[0]).toBeNull();
    expect(boardStat(s, 4, 0)).toBe(8);
  });

  it('看破：對手回合開始時封住一張手牌的技能', () => {
    let s = createGame(['xushu', ...W], ['guojia', 'guojia', 'guojia', 'guojia', 'guojia'], 0);
    // 徐庶上場後輪到對手，回合一開始就封住一張手牌，對手選牌前看得到
    const { state: s1, events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('看破'))).toBe(true);
    expect(s1.hands[1].filter((c) => c.statuses.some((st) => st.kind === 'silence'))).toHaveLength(1);
    const state = play(s1, 0, 8);
    expect([...state.hands[1], state.board[8]!].every((c) => c.statuses.length === 0)).toBe(true);
  });

  it('雙方都沒有手牌時結束，一方沒有手牌時另一方繼續出牌', () => {
    let s = createGame(['caiwenji', 'zhaoyun'], ['zhaoyun'], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8); // 對手出完
    expect(s.turn).toBe(0);
    s = play(s, 0, 4); // 蔡文姬離場後出最後一張
    expect(s.board[0]).toBeNull();
    expect(s.finished).toBe(true);
  });
});

describe('牌組、牌庫與暗牌', () => {
  const EIGHT = ['caocao', 'liubei', 'sunquan', 'lvbu', 'huatuo', 'zhaoyun', 'guanyu', 'machao'];
  /** 指定雙方手牌與牌庫（不洗牌） */
  function setup(hand0: string[], pile0: string[], hand1: string[], pile1: string[], first: Player) {
    const s = createGame(hand0, hand1, first);
    s.piles = [pile0.map((id) => makeCard(id, 0)), pile1.map((id) => makeCard(id, 1))];
    return s;
  }

  it('8 張牌組：發 5 張手牌，3 張進牌庫，名單公開', () => {
    const s = createGame(EIGHT, EIGHT, 0, 3);
    expect(DECK_SIZE).toBe(8);
    expect(s.hands[0].length).toBe(5);
    expect(s.piles[0].length).toBe(3);
    expect(s.decklists[1]).toEqual(EIGHT);
    expect([...s.hands[0], ...s.piles[0]].map((c) => c.defId).sort()).toEqual([...EIGHT].sort());
    expect(createGame(EIGHT, EIGHT, 0, 3).hands[0].map((c) => c.defId)).toEqual(s.hands[0].map((c) => c.defId));
  });

  it('玩家視角看不到對手手牌與牌庫，也拿不到亂數種子', () => {
    const s = createGame(EIGHT, EIGHT, 0, 3);
    const v = viewFor(s, 0);
    expect(v.hands[0].every((c) => !c.hidden)).toBe(true);
    expect(v.hands[1].every((c) => c.hidden && c.defId === '')).toBe(true);
    expect([...v.piles[0], ...v.piles[1]].every((c) => c.hidden)).toBe(true);
    expect(v.rng).toBe(0);
  });

  it('占星：看見對手手牌', () => {
    let s = createGame(['zhugeliang', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    expect(viewFor(s, 0).hands[1].every((c) => !c.hidden)).toBe(true);
    expect(viewFor(s, 1).hands[0].every((c) => c.hidden)).toBe(true);
  });

  it('魏王：回合結束時每有一名相鄰魏將抽一張；手牌上限 5', () => {
    let s = setup(['xuchu', 'xiahoudun', 'caocao', ...W.slice(2)], ['zhaoyun', 'zhaoyun', 'zhaoyun'], W.concat('zhaoyun'), [], 0);
    s = play(s, 0, 0); // 許褚
    s = play(s, 0, 8);
    s = play(s, 0, 2); // 夏侯惇
    s = play(s, 0, 6);
    s.hands[0].push(makeCard('zhaoyun', 0), makeCard('zhaoyun', 0)); // 手牌 5 張
    const { state, events } = applyMove(s, { handIndex: 0, cell: 1 }); // 曹操，相鄰 2 名魏將
    expect(events).toContainEqual({ type: 'draw', player: 0, count: 1 });
    expect(state.hands[0].length).toBe(5);
    expect(state.piles[0].length).toBe(2);
  });

  it('持璽：翻轉相鄰友軍，抽同數量的群雄牌', () => {
    let s = setup(['zhaoyun', 'yuanshu', ...W.slice(1)], ['zhaoyun', 'lvbu'], W.concat('zhaoyun'), [], 0);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 4); // 袁術
    expect(owner(s, 1)).toBe(1);
    expect(s.hands[0].map((c) => c.defId)).toContain('lvbu');
    expect(s.piles[0].map((c) => c.defId)).toEqual(['zhaoyun']);
  });

  it('登殿：結束時手握 5 張群雄牌，全部敵軍換邊', () => {
    const qun = ['lvbu', 'huatuo', 'dongzhuo', 'zhangjiao', 'gaoshun', 'huaxiong'];
    const s = createGame([], ['zhaoyun'], 0);
    s.hands[0] = qun.map((id) => makeCard(id, 0)); // 6 張手牌
    s.board[0] = makeCard('yuanshu', 0);
    for (let i = 1; i < 8; i++) s.board[i] = makeCard('zhaoyun', 1);
    const next = play(s, 0, 8); // 呂布放 8，手上留 5 張群雄
    expect(next.finished).toBe(true);
    expect(next.board.every((c) => c!.owner === 0)).toBe(true);
  });
});

describe('工事與巧變', () => {
  it('善工：周圍沒有敵人時，隨機空格出現鐵蒺藜；工事不計分', () => {
    let s = createGame(['huangyueying', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    const at = s.board.findIndex((c) => c?.defId === 'tiejili');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(owner(s, at)).toBe(0);
    expect(score(s, 0)).toBe(1 + s.hands[0].length);
  });

  it('鐵蒺藜：相鄰進場的敵牌朝向它的邊 -1，被比點翻面時換邊', () => {
    let s = createGame(W.concat('zhaoyun'), ['zhaoyun', ...W], 1);
    s.board[4] = makeCard('tiejili', 0);
    s = play(s, 0, 1); // 趙雲下 6 → 5，仍大於 2
    expect(boardStat(s, 1, 2)).toBe(5);
    expect(owner(s, 4)).toBe(1);
  });

  it('當先：清除敵方所有工事', () => {
    let s = createGame(W.concat('zhaoyun'), ['liaohua', ...W], 1);
    s.board[0] = makeCard('tiejili', 0);
    s = play(s, 0, 8);
    expect(s.board[0]).toBeNull();
  });

  it('巧變：有單位進場到旁邊時，移到能翻牌的空位重新入場', () => {
    let s = createGame(['zhanghe', ...W], ['diaochan', ...W], 0);
    s = play(s, 0, 0); // 張郃 5/6/5/6
    s = play(s, 0, 1); // 貂蟬進場 → 張郃移到 2 號格，左 6 > 1
    expect(s.board[0]).toBeNull();
    expect(s.board[2]!.defId).toBe('zhanghe');
    expect(owner(s, 1)).toBe(0);
  });

  it('巧變：移過去也翻不到牌時不移動', () => {
    let s = createGame(['zhanghe', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 趙雲 6/6/6/6，張郃贏不了
    expect(s.board[0]!.defId).toBe('zhanghe');
  });
});

describe('Lv2～Lv5 技能（6a）', () => {
  /** 把某方手牌第 i 張設成指定等級 */
  function lv(s: GameState, p: Player, i: number, level: number) {
    s.hands[p][i].level = level;
    return s;
  }

  it('威嚇2：敵人登場在身邊時扣 2 點', () => {
    let s = lv(createGame(['dianwei', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1);
    expect(boardStat(s, 1, 0)).toBe(4);
  });

  it('陣勢1：友軍登場在身邊時加 1 點', () => {
    let s = lv(createGame(['xiahoudun', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    expect(boardStat(s, 1, 0)).toBe(7);
  });

  it('無雙：同時打相鄰敵軍與其後的敵軍', () => {
    let s = lv(createGame(['zhaoyun', 'lvbu', ...W.slice(1)], ['diaochan', 'diaochan', ...W.slice(1)], 1), 0, 1, 3);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 2);
    s = play(s, 0, 0); // 呂布右 8
    expect([owner(s, 1), owner(s, 2)]).toEqual([0, 0]);
  });

  it('貫矢：箭矢可穿過己方單位', () => {
    let s = lv(createGame(['zhaoyun', 'huangzhong', ...W.slice(1)], ['diaochan', ...W], 0), 0, 1, 4);
    s = play(s, 0, 1);
    s = play(s, 0, 2); // 貂蟬左 1 < 趙雲右 6
    s = play(s, 0, 0); // 黃忠右 5 穿過趙雲
    expect(owner(s, 2)).toBe(0);
  });

  it('狙擊：隔空打中較弱的敵人時，對方失去技能', () => {
    let s = lv(createGame(['huangzhong', ...W], ['diaochan', ...W], 1), 0, 0, 5);
    s = play(s, 0, 2);
    s = play(s, 0, 0);
    expect(owner(s, 2)).toBe(0);
    expect(hasStatus(s.board[2]!, 'silence')).toBe(true);
  });

  it('集智：沒有技能的敵牌可被任意攻擊翻面', () => {
    // 黃月英 Lv4 也有善器（隨機空格放拒馬），挑一個拒馬不會擋到 0、1 號格的種子
    let s = createGame([], [], 0);
    for (let seed = 1; ; seed++) {
      s = play(lv(createGame(['huangyueying', 'diaochan', ...W.slice(1)], ['machao', ...W], 0, seed), 0, 0, 4), 0, 8);
      if (!s.board[0] && !s.board[1]) break;
    }
    s = play(s, 0, 1); // 馬超（白板）
    s = play(s, 0, 0); // 貂蟬右 1 < 馬超左 8
    expect(owner(s, 1)).toBe(0);
  });

  it('禁酒：全場不能取得幕僚', () => {
    let s = lv(createGame(['gaoshun', ...W], ['zhangzhao', ...W], 0), 0, 0, 3);
    s = play(s, 0, 8);
    s = play(s, 0, 0);
    expect(hasStatus(s.board[0]!, 'muliao')).toBe(false);
  });

  it('洞察1：第一個登場在身邊的敵軍失去技能', () => {
    let s = lv(createGame(['zhugeliang', ...W], ['luxun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    s = play(s, 0, 1);
    expect(hasStatus(s.board[1]!, 'silence')).toBe(true);
  });

  it('連貫：入場給自己連鎖', () => {
    let s = lv(createGame(['huanggai', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 0);
    expect(hasStatus(s.board[0]!, 'chain')).toBe(true);
  });

  it('江表1：己方開回合時隨機讓一名敵人浸水到回合結束', () => {
    let s = lv(createGame(['sunquan', ...W], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 0);
    // 對手出完牌後輪到孫權方，回合一開始就讓趙雲浸水
    const { state: s1, events } = applyMove(s, { handIndex: 0, cell: 8 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('江表1'))).toBe(true);
    expect(hasStatus(s1.board[8]!, 'jinshui')).toBe(true);
    const state = play(s1, 0, 4);
    expect(hasStatus(state.board[8]!, 'jinshui')).toBe(false);
  });

  it('安營：進場後到己方下次出牌前免於翻面', () => {
    // 趙雲 6/6/6/6：張郃 5/6/5/6 贏不了，巧變不會移動
    let s = lv(createGame(['zhanghe', ...W], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    s = play(s, 0, 7); // 趙雲上 6 > 張郃下 5
    expect(owner(s, 4)).toBe(0);
  });

  it('據守2：抵抗翻面兩回合', () => {
    let s = lv(createGame(['caoren', ...W], ['zhaoyun', 'guanyu', ...W.slice(1)], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s = play(s, 0, 8);
    s = play(s, 0, 0);
    s = play(s, 0, 7); // 第二個對手回合：關羽上 8 > 曹仁下 6，仍被擋下
    expect(owner(s, 4)).toBe(0);
  });

  it('望江：第二次遭翻面後，讓相鄰敵軍浸水', () => {
    let s = lv(createGame(['sunshangxiang', 'zhaoyun', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4); // 結姻：倒戈（第 1 次翻面）
    s = play(s, 0, 0); // 對方下一張也倒戈
    s = play(s, 0, 1); // 趙雲下 6 > 孫尚香上 4（第 2 次翻面）
    expect(owner(s, 4)).toBe(0);
    expect(hasStatus(s.board[1]!, 'jinshui')).toBe(true);
  });

  it('補案：退居、借隙', () => {
    let s = lv(createGame(['liushan', 'xunyou', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 0, 2);
    lv(s, 0, 1, 2);
    s = play(s, 0, 0); // 劉禪 2/2/2/3 在角落 → 右、下 +1
    expect(stats(s, 0)).toEqual([2, 3, 3, 3]);
    s = play(s, 0, 8);
    s = play(s, 0, 5); // 荀攸 4/5/4/4 在邊中 → 朝向中央的左邊 +1
    expect(stats(s, 5)).toEqual([4, 5, 4, 5]);
  });
});

describe('Lv2～Lv5 技能（6b）', () => {
  function lv(s: GameState, p: Player, i: number, level: number) {
    s.hands[p][i].level = level;
    return s;
  }

  it('警戒：敵人一放到身旁就搶先攻擊', () => {
    let s = lv(createGame(['guanyu', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 關羽上 8 > 趙雲下 6
    expect(owner(s, 1)).toBe(0);
  });

  it('英烈：遭翻面時削弱攻擊者並離場', () => {
    let s = lv(createGame(['sunjian', ...W], ['zhoutai', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 周泰下 8 > 孫堅上 7
    expect(s.board[4]).toBeNull();
    expect(boardStat(s, 1, 0)).toBe(7);
  });

  it('應援：相鄰友軍遭翻時送回原擁有者手中', () => {
    let s = lv(createGame(['lingtong', 'diaochan', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 2);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1); // 貂蟬
    s = play(s, 0, 2); // 趙雲左 6 > 貂蟬右 1
    expect(s.board[1]).toBeNull();
    expect(s.hands[0].map((c) => c.defId)).toContain('diaochan');
  });

  it('幽歌：相鄰友軍遭翻後改為離場', () => {
    let s = lv(createGame(['zhenji', 'diaochan', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 3);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    s = play(s, 0, 2);
    expect(s.board[1]).toBeNull();
    expect(s.hands[0].map((c) => c.defId)).not.toContain('diaochan');
  });

  it('涅槃：第一次遭翻面會自動翻回來', () => {
    let s = lv(createGame(['pangtong', ...W], ['zhoutai', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 周泰下 8 > 龐統上 6
    expect(owner(s, 4)).toBe(0);
  });

  it('堅守：翻轉其他單位前不會翻面', () => {
    let s = lv(createGame(['luxun', ...W], ['diaochan', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    const { state, events } = applyMove(s, { handIndex: 0, cell: 1 }); // 謙遜：1 < 6，但有堅守
    expect(owner(state, 4)).toBe(0);
    expect(events).toContainEqual(expect.objectContaining({ type: 'blocked', reason: '堅守' }));
  });

  it('陷陣：翻過來的單位接著攻擊', () => {
    let s = lv(createGame(['zhaoyun', 'gaoshun', ...W.slice(1)], ['guanyu', 'diaochan', ...W.slice(1)], 1), 0, 1, 2);
    s = play(s, 0, 1); // 關羽
    s = play(s, 0, 8);
    s = play(s, 0, 2); // 貂蟬
    s = play(s, 0, 4); // 高順上 7 > 關羽下 4 → 關羽右 3 > 貂蟬左 1
    expect([owner(s, 1), owner(s, 2)]).toEqual([0, 0]);
  });

  it('雪恨1：敵方回合有友軍遭翻時，己方單位出擊', () => {
    let s = lv(createGame(['liubei', 'diaochan', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 3);
    s = play(s, 0, 6);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    const { events } = applyMove(s, { handIndex: 0, cell: 2 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('雪恨1'))).toBe(true);
  });

  it('禁宵：手上還有牌的玩家不能抽牌', () => {
    let s = lv(createGame(['gaoshun', ...W], ['guojia', ...W], 0), 0, 0, 5);
    lv(s, 1, 0, 4); // 郭嘉 Lv4：先知（加點後抽一張）
    s.piles[1] = [makeCard('zhaoyun', 1)];
    s = play(s, 0, 8);
    s = play(s, 0, 0);
    expect(s.piles[1].length).toBe(1);
  });

  it('使節：第一個翻轉自己的單位也跟著翻面', () => {
    let s = lv(createGame(['lusu', ...W], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 8); // 締約消耗在不相鄰的牌上
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 趙雲下 6 > 魯肅上 2
    expect(owner(s, 4)).toBe(1);
    expect(owner(s, 1)).toBe(0);
  });

  it('詐降：入場倒戈，首次被攻擊時無論點數都會被翻回', () => {
    let s = lv(createGame(['huanggai', 'diaochan', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    expect(owner(s, 4)).toBe(1);
    s = play(s, 0, 8);
    s = play(s, 0, 1); // 貂蟬下 1 < 黃蓋上 5，仍翻回
    expect(owner(s, 4)).toBe(0);
  });

  it('精巧：己方手牌較多時免於翻面', () => {
    let s = lv(createGame(['xushu', ...W], ['zhaoyun', ...W], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s.hands[0].push(makeCard('zhaoyun', 0));
    s = play(s, 0, 1); // 趙雲下 6 > 徐庶上 4，但己方手牌 5 > 4
    expect(owner(s, 4)).toBe(0);
  });

  it('緘默：遭翻轉就離場', () => {
    let s = lv(createGame(['yujin', ...W], ['zhoutai', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 周泰被禁言；下 8 > 于禁上 6
    expect(s.board[4]).toBeNull();
  });

  it('犬子：將要翻面時改由張苞取代', () => {
    let s = lv(createGame(['zhangfei', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4); // 張飛 Lv5 9/8/5/2
    s = play(s, 0, 3); // 趙雲右 6 > 張飛左 2
    expect(s.board[4]!.defId).toBe('zhangbao');
    expect(owner(s, 4)).toBe(0);
  });
});

describe('Lv2～Lv5 技能（6c 移動）', () => {
  function lv(s: GameState, p: Player, i: number, level: number) {
    s.hands[p][i].level = level;
    return s;
  }
  const at = (s: GameState, cell: number) => s.board[cell]?.defId;

  it('機進：友軍登場在身旁時換位', () => {
    let s = lv(createGame(['xiahouyuan', 'zhaoyun', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    expect([at(s, 0), at(s, 1)]).toEqual(['zhaoyun', 'xiahouyuan']);
  });

  it('鈎鐮：把隔著空格的敵人拉到身旁再比點', () => {
    let s = lv(createGame(['pangde', ...W], ['diaochan', ...W], 1), 0, 0, 2);
    s = play(s, 0, 2);
    s = play(s, 0, 0);
    expect(s.board[2]).toBeNull();
    expect(at(s, 1)).toBe('diaochan');
    expect(owner(s, 1)).toBe(0);
  });

  it('奇襲：與唯一的相鄰敵人互換位置', () => {
    let s = lv(createGame(['weiyan', ...W], ['diaochan', ...W], 1), 0, 0, 3);
    s = play(s, 0, 1);
    s = play(s, 0, 0);
    expect([at(s, 0), at(s, 1)]).toEqual(['diaochan', 'weiyan']);
    expect(owner(s, 0)).toBe(0);
  });

  it('衝陣、奮迅：朝隔格的敵人移動，移動時加 1 點', () => {
    let s = lv(createGame(['dingfeng', ...W], ['diaochan', ...W], 1), 0, 0, 3);
    s = play(s, 0, 2);
    s = play(s, 0, 0);
    expect(s.board[0]).toBeNull();
    expect(stats(s, 1)).toEqual([7, 8, 7, 8]);
    expect(owner(s, 2)).toBe(0);
  });

  it('武聖：只攻到一個單位時把它向後推一格', () => {
    let s = lv(createGame(['guanyu', ...W], ['diaochan', ...W], 1), 0, 0, 4);
    s = play(s, 0, 1);
    s = play(s, 0, 0);
    expect(s.board[1]).toBeNull();
    expect(at(s, 2)).toBe('diaochan');
  });

  it('雲遊：敵軍放到旁邊時轉往空格重新入場', () => {
    // 左慈 Lv2 也有分身（一半機會召喚），挑一個沒召喚分身的種子
    let s = createGame([], [], 0);
    for (let seed = 1; ; seed++) {
      s = play(lv(createGame(['zuoci', ...W], ['zhaoyun', ...W], 0, seed), 0, 0, 2), 0, 4);
      if (!s.board.some((c) => c?.token)) break;
    }
    const uid = s.board[4]!.uid;
    s = play(s, 0, 1);
    expect(s.board[4]?.uid).not.toBe(uid);
    expect(s.board.some((c) => c?.uid === uid)).toBe(true);
  });

  it('義重：將被翻轉時改在友軍旁的空位重新入場', () => {
    let s = lv(createGame(['zhaoyun', 'chengong', ...W.slice(1)], ['zhaoyun', 'zhoutai', ...W.slice(1)], 0), 0, 1, 3);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 4); // 陳宮
    const uid = s.board[4]!.uid;
    s = play(s, 0, 7); // 周泰上 8 > 陳宮下 4
    const now = s.board.findIndex((c) => c?.uid === uid);
    expect([1, 3]).toContain(now);
    expect(owner(s, now)).toBe(0);
  });

  it('嚴整：棋盤上的單位不能移位', () => {
    let s = lv(createGame(['xuhuang', 'dingfeng', ...W.slice(1)], ['zhaoyun', 'diaochan', ...W.slice(1)], 0), 0, 0, 3);
    lv(s, 0, 1, 2);
    s = play(s, 0, 8);
    s = play(s, 0, 6);
    s = play(s, 0, 0); // 丁奉的衝陣被擋下
    expect(at(s, 0)).toBe('dingfeng');
  });

  it('絆索：敵人移到身旁時把它翻面', () => {
    let s = lv(createGame(['zhurong', 'diaochan', ...W.slice(1)], ['zhaoyun', 'dingfeng', ...W.slice(1)], 0), 0, 0, 3);
    lv(s, 1, 1, 2);
    s = play(s, 0, 4); // 祝融
    s = play(s, 0, 8);
    s = play(s, 0, 2); // 貂蟬
    s = play(s, 0, 0); // 丁奉衝陣移到 1，被絆索翻面
    expect(at(s, 1)).toBe('dingfeng');
    expect(owner(s, 1)).toBe(0);
  });
});

describe('Lv2～Lv5 技能（6d）', () => {
  function lv(s: GameState, p: Player, i: number, level: number) {
    s.hands[p][i].level = level;
    return s;
  }

  it('整帆：給自己與相鄰友軍護衛，友軍被翻走時反攻翻回', () => {
    let s = lv(createGame(['zhaoyun', 'chengpu', ...W.slice(1)], ['zhaoyun', 'guanyu', ...W.slice(1)], 0), 0, 1, 2);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 0); // 程普：自己與 1 號趙雲取得護衛
    expect(hasStatus(s.board[1]!, 'huwei')).toBe(true);
    s = play(s, 0, 2); // 關羽左 7 > 趙雲右 6 → 程普右 7 > 趙雲左 6 翻回
    expect(owner(s, 1)).toBe(0);
    expect(hasStatus(s.board[0]!, 'huwei')).toBe(false);
  });

  it('斬除：原本能翻掉的目標改為離場', () => {
    let s = lv(createGame(['madai', ...W], ['diaochan', ...W], 1), 0, 0, 2);
    s = play(s, 0, 1);
    s = play(s, 0, 0);
    expect(s.board[1]).toBeNull();
  });

  it('嘲諷：對方下一張牌必須放在身旁', () => {
    let s = lv(createGame(['zhangfei', ...W], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    expect(legalCells(s)).toEqual([1, 3, 5, 7]);
    expect(() => play(s, 0, 0)).toThrow();
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    expect(legalCells(s).length).toBe(s.board.filter((c) => !c).length);
  });

  it('洛神：收回倒向敵方的上一張牌時，再出一次牌', () => {
    let s = lv(createGame(['zhaoyun', 'zhenji', ...W.slice(1)], ['guanyu', ...W], 0), 0, 1, 5);
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 關羽左 7 > 趙雲右 6
    expect(owner(s, 0)).toBe(1);
    s = play(s, 0, 8); // 甄姬
    expect(s.board[0]).toBeNull();
    expect(s.turn).toBe(0);
  });

  it('詐屍：遭翻面後回到原主手中，並留下敵方拒馬', () => {
    let s = lv(createGame(['liaohua', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 趙雲下 6 > 廖化上 3
    expect(s.board[4]!.defId).toBe('juma');
    expect(owner(s, 4)).toBe(1);
    expect(s.hands[0].map((c) => c.defId)).toContain('liaohua');
  });

  it('內助、治軍：召喚出的祝融不是從手牌打出，會被治軍翻面', () => {
    let s = lv(createGame(['xuhuang', ...W], ['menghuo', ...W], 0), 0, 0, 4);
    lv(s, 1, 0, 2);
    s = play(s, 0, 8);
    s = play(s, 0, 0); // 孟獲召喚祝融
    const wife = s.board.find((c) => c?.defId === 'zhurong');
    expect(wife?.marks.summoner).toBe(s.board[0]?.uid ?? wife?.marks.summoner);
    expect(wife?.owner).toBe(0);
  });

  it('善器、善墨：放置拒馬／刀車，工事不計分', () => {
    let s = lv(createGame(['huangyueying', ...W], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    expect(s.board.some((c) => c?.defId === 'juma' && c.owner === 0)).toBe(true);
    expect(score(s, 0)).toBe(1 + s.hands[0].length);
    s = lv(createGame(['huangyueying', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4);
    expect(s.board.some((c) => c?.defId === 'daoche')).toBe(true);
  });

  it('礪艱：第二次遭翻面後去掉抖M', () => {
    let s = lv(createGame(['zhoutai', 'diaochan', ...W.slice(1)], ['diaochan', ...W], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 抖M：第 1 次翻面
    s = play(s, 0, 3); // 抖M：第 2 次翻面
    expect(owner(s, 4)).toBe(0);
    expect(skillIdsOf(s.board[4]!)).not.toContain('1320');
  });

  it('剛猛：失去技能時發動攻擊', () => {
    let s = lv(createGame(['xiahoudun', ...W], ['simayi', ...W], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 司馬懿定數 → 夏侯惇失去技能 → 上 8 攻擊
    expect(owner(s, 1)).toBe(0);
  });

  it('盟主：依相鄰友軍數提高己方手牌點數', () => {
    let s = lv(createGame(['zhaoyun', 'yuanshao', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 1, 3);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 4);
    expect(handStat(s.hands[0][0], 0)).toBe(7);
  });
});

describe('整局', () => {
  const P0 = ['caocao', 'liubei', 'sunquan', 'lvbu', 'huatuo'];
  const P1 = ['simayi', 'guanyu', 'zhouyu', 'diaochan', 'yuanshao'];

  /** 下到結束；步數上限避免無窮迴圈 */
  function finish(s: GameState, level: 'easy' | 'normal') {
    for (let i = 0; i < 30 && !s.finished; i++) s = applyMove(s, chooseMove(s, level)).state;
    expect(s.finished).toBe(true);
    const cards = s.board.filter((c) => c && !CARD_MAP[c.defId].structure).length + s.hands[0].length + s.hands[1].length;
    expect(score(s, 0) + score(s, 1)).toBe(cards);
    return s;
  }

  it('AI 對 AI 能下完', () => {
    finish(createGame(P0, P1, 0), 'normal');
  });

  it('所有卡隨機對局不會出錯', () => {
    for (let g = 0; g < 80; g++) {
      const pick = () => [...CARDS].sort(() => Math.random() - 0.5).slice(0, DECK_SIZE).map((c) => c.id);
      finish(createGame(pick(), pick(), (g % 2) as Player, g + 1), 'easy');
    }
  });

  it('隨機等級（Lv1～Lv5）隨機出牌 300 局不會出錯', () => {
    let rnd = 12345;
    const r = (n: number) => {
      rnd = (rnd * 1103515245 + 12345) % 2147483648;
      return rnd % n;
    };
    for (let g = 0; g < 300; g++) {
      const pick = () => [...CARDS].sort(() => r(3) - 1).slice(0, DECK_SIZE).map((c) => c.id);
      let s = createGame(pick(), pick(), (g % 2) as Player, g + 1);
      for (const c of [...s.hands[0], ...s.hands[1], ...s.piles[0], ...s.piles[1]]) c.level = 1 + r(5);
      for (let i = 0; i < 40 && !s.finished; i++) {
        const moves = legalMoves(s);
        s = applyMove(s, moves[r(moves.length)]).state;
      }
      expect(s.finished).toBe(true);
    }
  });

  it('困難 AI 首步夠快', () => {
    const s = createGame(P0, P1, 0);
    const t = performance.now();
    chooseMove(s, 'hard');
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

describe('依武將分開的補案', () => {
  function lv(s: GameState, p: Player, i: number, level: number) {
    s.hands[p][i].level = level;
    return s;
  }
  /** 出牌並回傳技能訊息 */
  function step(s: GameState, h: number, c: number): [GameState, string[]] {
    const r = applyMove(s, { handIndex: h, cell: c });
    return [r.state, r.events.flatMap((e) => (e.type === 'skill' ? [e.text] : []))];
  }
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

  it('每名武將各有自己的技能，都已實作；畫面不顯示 ID 與「原創補案」', () => {
    for (const [ref, byCard] of Object.entries(CARD_SKILL_SUPPLEMENTS))
      for (const [card, sup] of Object.entries(byCard)) {
        const found = [1, 2, 3, 4, 5].flatMap((l) => levelOf(card, l)?.skills ?? []).find((k) => k.id === `${ref}-${card}`);
        expect(found?.name, `${card} ${ref}`).toBe(sup.name);
        expect(isImplemented(`${ref}-${card}`)).toBe(true);
      }
    for (const c of CARDS)
      for (let l = 1; l <= MAX_LEVEL; l++)
        for (const k of levelOf(c.id, l)?.skills ?? []) {
          expect(k.name).not.toMatch(/ID/);
          expect(k.desc).not.toMatch(/原創補案/);
          expect(['1192', '1195', '1403']).not.toContain(k.id);
        }
    expect(levelOf('zhanghe', 5)!.skills.map((k) => k.name)).toContain('橫陣');
  });

  it('魏屏：相鄰魏將讓防守邊加點', () => {
    let s = lv(createGame(['caocao', 'xiahoudun', ...W.slice(1)], ['soldier', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 8);
    s = play(s, 0, 3);
    const [, says] = step(s, 0, 1); // 趙雲下 6 打曹操上 5
    expect(says.some((t) => t.includes('【魏屏】：這次防守的邊 +1'))).toBe(true);
  });

  it('保身：攻擊邊高 2 點以上時防守邊 +2', () => {
    let s = lv(createGame(['jiaxu', ...W], ['machao', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    const [, says] = step(s, 0, 3); // 馬超右 8 打賈詡左 4
    expect(says.some((t) => t.includes('【保身】：這次防守的邊 +2'))).toBe(true);
  });

  it('八陣：防守邊改用最高的邊', () => {
    let s = createGame([{ id: 'zhugeliang', level: 2, tune: [3, 0, 0, 0] }, ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    s = play(s, 0, 3); // 趙雲右 6 打諸葛亮左 4 → 改用上方 7
    expect(owner(s, 4)).toBe(0);
  });

  it('據江：在角落時防守邊 +2', () => {
    let s = lv(createGame(['sunquan', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 0);
    s = play(s, 0, 1); // 趙雲左 6 打孫權右 5 → 7
    expect(owner(s, 0)).toBe(0);
  });

  it('直諫：相鄰最強的敵軍朝向自己的邊 -1', () => {
    let s = createGame(['zhangzhao', ...W], ['guanyu', ...W], 1);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 關羽上 8 → 7
    expect(boardStat(s, 4, 0)).toBe(7);
  });

  it('四世：相鄰帶幕僚的友軍讓防守邊加點', () => {
    let s = lv(createGame(['zhaoyun', 'yuanshao', ...W.slice(1)], ['soldier', 'machao', ...W.slice(1)], 0), 0, 1, 2);
    s = play(s, 0, 3);
    s = play(s, 0, 8);
    s = play(s, 0, 4); // 名士：左方趙雲取得幕僚
    const [, says] = step(s, 0, 1);
    expect(says.some((t) => t.includes('【四世】：這次防守的邊 +1'))).toBe(true);
  });

  it('留香：被翻面時原本相鄰的友軍最弱邊 +1', () => {
    let s = lv(createGame(['zhaoyun', 'xunyu', ...W.slice(1)], ['soldier', 'machao', 'guanyu', ...W.slice(2)], 0), 0, 1, 2);
    s = play(s, 0, 3);
    s = play(s, 0, 8);
    s = play(s, 0, 4); // 鼓舞2：趙雲 8/8/8/8
    s = play(s, 0, 5); // 馬超被幕僚擋下
    s = play(s, 0, 0);
    s = play(s, 0, 7); // 關羽上 8 翻荀彧
    expect(owner(s, 4)).toBe(1);
    expect(sum(stats(s, 3))).toBe(33);
  });

  it('民望：手牌比對手少時抽 1 張', () => {
    let s = lv(createGame(['liubei', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s.piles[0].push(makeCard('guanyu', 0));
    s = play(s, 0, 4);
    expect(s.hands[0]).toHaveLength(5);
  });

  it('橫槊：登場翻牌後相鄰魏將最弱邊 +1', () => {
    let s = lv(createGame(['xiahoudun', 'caocao', ...W.slice(1)], ['diaochan', ...W], 0), 0, 1, 5);
    s = play(s, 0, 3);
    s = play(s, 0, 1);
    const before = sum(stats(s, 3));
    s = play(s, 0, 4); // 曹操上 5 翻貂蟬
    expect(sum(stats(s, 3))).toBe(before + 1);
  });

  it('王佐：最弱的手牌四邊 +1', () => {
    let s = lv(createGame(['xunyu', 'zhaoyun', 'zhaoyun', 'zhaoyun', 'diaochan'], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4);
    const d = s.hands[0].find((c) => c.defId === 'diaochan')!;
    expect(handStat(d, 0)).toBe(2);
  });

  it('毒計：登場翻牌後對手一張手牌四邊 -1', () => {
    let s = createGame(['zhaoyun', ...W], ['diaochan', ...W], 1);
    lv(s, 0, 0, 1);
    s.hands[0][0] = makeCard('jiaxu', 0, 5);
    s = play(s, 0, 1);
    s = play(s, 0, 4); // 賈詡上 4 翻貂蟬
    expect(s.hands[1].map((c) => handStat(c, 0)).sort()).toEqual([5, 6, 6, 6]);
  });

  it('託孤：被翻面時原持有方抽 1 張並加點', () => {
    let s = lv(createGame(['liubei', ...W], ['machao', ...W], 0), 0, 0, 5);
    s.piles[0].push(makeCard('diaochan', 0));
    s = play(s, 0, 4);
    s = play(s, 0, 3); // 馬超右 8 翻劉備左 6
    expect(owner(s, 4)).toBe(1);
    const d = s.hands[0].find((c) => c.defId === 'diaochan')!;
    expect(handStat(d, 0)).toBe(2);
  });

  it('空城：身邊只有來犯的敵人時不會被翻面', () => {
    let s = lv(createGame(['zhugeliang', ...W], ['machao', 'machao', ...W.slice(1)], 0), 0, 0, 5);
    s = play(s, 0, 4);
    s = play(s, 0, 3);
    expect(owner(s, 4)).toBe(0);
  });

  it('坐鎮：有敵軍浸水時回合結束最弱邊 +1', () => {
    let s = lv(createGame(['sunquan', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 0);
    s = play(s, 0, 8); // 下回合開始：江表讓趙雲浸水
    s = play(s, 0, 2);
    expect(sum(stats(s, 0))).toBe(21);
  });

  it('輔弼：帶幕僚或幕簾的己方牌最弱邊 +1', () => {
    let s = lv(createGame(['zhangzhao', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4); // 幕簾先生效，自己也加點
    expect(sum(stats(s, 4))).toBe(16);
  });

  it('怒喝：登場翻牌後，相鄰沒被翻的敵軍朝向自己的邊 -1', () => {
    let s = lv(createGame(['zhaoyun', 'zhangfei', ...W.slice(1)], ['diaochan', 'guanyu', ...W.slice(1)], 1), 0, 1, 2);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 5);
    s = play(s, 0, 4); // 張飛上 8 翻貂蟬，右 7 沒翻關羽
    expect(owner(s, 1)).toBe(0);
    expect(owner(s, 5)).toBe(1);
    expect(boardStat(s, 5, 3)).toBe(6);
  });

  it('抬櫬：被翻面時，翻它的牌朝向自己的邊 -2', () => {
    let s = lv(createGame(['pangde', ...W], ['machao', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    s = play(s, 0, 3); // 馬超右 8 翻龐德左 2
    expect(owner(s, 4)).toBe(1);
    expect(boardStat(s, 3, 1)).toBe(6);
  });
});

describe('戰報：翻轉記錄實際比點內容', () => {
  const flipOf = (events: ReturnType<typeof applyMove>['events']) => events.find((e) => e.type === 'flip');

  it('一般比點：記錄面對面的邊與點數，沒有技能', () => {
    let s = createGame(['zhaoyun', ...W], ['diaochan', ...W], 1);
    s = play(s, 0, 1);
    const { events } = applyMove(s, { handIndex: 0, cell: 4 }); // 趙雲上 6 打貂蟬下 1
    expect(flipOf(events)).toMatchObject({ cmp: { atkSide: 0, defSide: 2, atk: 6, def: 1, skills: [] } });
  });

  it('點破：記錄改比的最低邊，並說明技能', () => {
    let s = createGame(['xiahoudun', ...W], ['jiangwei', ...W], 0);
    s = play(s, 0, 4); // 夏侯惇 7/7/3/4
    const { events } = applyMove(s, { handIndex: 0, cell: 1 }); // 姜維下 5 對夏侯惇上 7 → 改比下 3
    const says = events.flatMap((e) => (e.type === 'skill' ? [e.text] : []));
    expect(says.some((t) => t.includes('【點破】') && t.includes('下邊（3）'))).toBe(true);
    const f = flipOf(events);
    expect(f).toMatchObject({ cmp: { atkSide: 2, defSide: 2, atk: 5, def: 3 } });
    expect(f?.type === 'flip' && f.cmp?.skills.map((k) => k.name)).toEqual(['點破']);
  });

  it('謙遜：記錄較低者勝的規則', () => {
    let s = createGame(['guanyu', ...W], ['luxun', ...W], 0);
    s = play(s, 0, 4); // 關羽上 8
    const f = flipOf(applyMove(s, { handIndex: 0, cell: 1 }).events); // 陸遜下 6 < 8
    expect(f).toMatchObject({ cmp: { rule: 'lower', atk: 6, def: 8 } });
    expect(f?.type === 'flip' && f.cmp?.skills.map((k) => k.name)).toContain('謙遜');
  });
});

describe('回合開始的時機', () => {
  it('智遲在對手選牌前就棄牌，出牌時不會拿錯手牌', () => {
    const s = createGame(['chengong', ...W], ['guanyu', 'zhangfei', 'machao', 'huangzhong', 'weiyan'], 0);
    s.hands[0][0].level = 4;
    for (const c of [1, 2, 3, 4, 5]) s.board[c] = { ...makeCard('soldier', 0), uid: 900 + c, placedAt: 0 };
    const { state: s1, events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect(events.some((e) => e.type === 'discard' && e.player === 1)).toBe(true);
    expect(s1.hands[1]).toHaveLength(4);
    // 對手看到的就是棄牌後的手牌，選第一張就打出第一張
    const pickedUid = s1.hands[1][0].uid;
    const s2 = applyMove(s1, { handIndex: 0, cell: 8 }).state;
    expect(s2.board[8]!.uid).toBe(pickedUid);
    const uids = [...s2.board, ...s2.hands[0], ...s2.hands[1]].filter(Boolean).map((c) => c!.uid);
    expect(new Set(uids).size).toBe(uids.length);
  });
});

describe('送回手牌', () => {
  it('送回手牌也算離場：觸發寡恩', () => {
    const s = createGame(['caopi', 'zhaoyun', 'zhenji', 'zhaoyun', 'zhaoyun'], ['zhaoyun', ...W], 0);
    s.hands[0][0].level = 3; // 曹丕 Lv3 起有【寡恩】
    s.piles[0] = [makeCard('guanyu', 0)];
    let t = applyMove(s, { handIndex: 0, cell: 0 }).state; // 曹丕
    t = applyMove(t, { handIndex: 0, cell: 8 }).state;
    t = applyMove(t, { handIndex: 0, cell: 2 }).state; // 趙雲
    t = applyMove(t, { handIndex: 0, cell: 6 }).state;
    const { state, events } = applyMove(t, { handIndex: 0, cell: 4 }); // 甄姬【洛水】收回趙雲
    expect(state.board[2]).toBeNull();
    expect(events.some((e) => e.type === 'skill' && e.text.includes('寡恩'))).toBe(true);
    expect(state.hands[0].map((c) => c.defId)).toContain('guanyu');
  });
});

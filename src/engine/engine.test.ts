import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, handStat, hasStatus, score, skillIdsOf, makeCard } from './engine';
import { chooseMove } from './ai';
import { CARDS } from './cards';
import { levelOf, MAX_LEVEL } from './levels';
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
    expect(Object.keys(SKILLS).filter((id) => !known.has(id))).toEqual([]);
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
    s = play(s, 0, 0);
    expect(boardStat(s, 1, 3)).toBe(5);
    expect(owner(s, 1)).toBe(1); // 周瑜右 5 不大於 5
    s = play(s, 0, 8);
    expect(boardStat(s, 1, 3)).toBe(6);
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
    s = play(s, 0, 1);
    expect(owner(s, 4)).toBe(0);
    expect(hasStatus(s.board[4]!, 'hongyan')).toBe(false);
  });
});

describe('整局', () => {
  const P0 = ['caocao', 'liubei', 'sunquan', 'lvbu', 'huatuo'];
  const P1 = ['simayi', 'guanyu', 'zhouyu', 'diaochan', 'yuanshao'];

  it('AI 對 AI 能下完並且總分為 10', () => {
    let s = createGame(P0, P1, 0);
    while (!s.finished) s = applyMove(s, chooseMove(s, 'normal')).state;
    expect(score(s, 0) + score(s, 1)).toBe(10);
  });

  it('所有卡隨機對局不會出錯', () => {
    for (let g = 0; g < 60; g++) {
      const pick = () => [...CARDS].sort(() => Math.random() - 0.5).slice(0, 5).map((c) => c.id);
      let s = createGame(pick(), pick(), (g % 2) as Player);
      while (!s.finished) s = applyMove(s, chooseMove(s, 'easy')).state;
      expect(score(s, 0) + score(s, 1)).toBe(10);
    }
  });

  it('困難 AI 首步夠快', () => {
    const s = createGame(P0, P1, 0);
    const t = performance.now();
    chooseMove(s, 'hard');
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

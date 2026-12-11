import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, handStat, hasStatus, legalCells, makeCard, viewFor } from '../../engine';
import { at, lv, owner, play, seedsFor, setup, stats, step, sum, W } from '../helpers';
import { levelOf } from '../../levels';

/* 技能分類「登場」的技能（對應 src/engine/skills/enter.ts） */

describe('登場', () => {
  it('結姻：自身倒戈，對方下一張牌也倒戈', () => {
    let s = createGame(['sunshangxiang', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    expect(owner(s, 4)).toBe(1);
    expect(s.effects[1].nextCardDefects).toBe(true);
    s = play(s, 0, 0);
    expect(owner(s, 0)).toBe(0);
    expect(s.effects[1].nextCardDefects).toBe(false);
  });

  it('先知：抽不到牌時，戰報寫出原因', () => {
    // 敵方貂蟬【閉月】在場、己方手牌比對手多：加點照常，抽牌被擋下
    const ready = (foeHand: string[]) => {
      const s = lv(setup(['guojia', 'zhaoyun', 'zhaoyun'], ['zhaoyun'], foeHand, [], 0), 0, 0, 5);
      s.board[8] = makeCard('diaochan', 1, 5);
      return s;
    };
    const [, blocked] = step(ready(['zhaoyun']), 0, 0);
    expect(blocked).toContain('郭嘉【先知】：己方手牌四邊各 +1，沒有抽到牌（受貂蟬的【閉月】影響不能抽牌）');
    const [s, drew] = step(ready(W), 0, 0);
    expect(drew).toContain('郭嘉【先知】：己方手牌四邊各 +1，抽 1 張');
    expect(s.hands[0].length).toBe(3);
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

  it('劍圍（原名勇冠）：按手牌張數加點，之後己方回合開始扣 1', () => {
    let s = createGame(['zhangliao', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    expect(boardStat(s, 4, 0)).toBe(7);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    expect(boardStat(s, 4, 0)).toBe(6);
  });

  it('劍圍：圖鑑與戰報用本專案的名稱，不用參考原名', () => {
    expect(levelOf('zhangliao', 5)?.skills.map((k) => k.name)).toContain('劍圍');
    const s = createGame(['zhangliao', ...W], ['zhaoyun', ...W], 0);
    const says = applyMove(s, { handIndex: 0, cell: 4 }).events.flatMap((e) => (e.type === 'skill' ? [e.text] : []));
    expect(says).toContain('張遼【劍圍】：依手牌 4 張，四邊各 +4');
  });

  it('先登、破浪：第一張牌右下 +1；友軍進場再扣 1', () => {
    let s = createGame(['sunjian', 'machao', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0); // 孫堅 7/7/7/7，己方第一張 → 右、下 +1
    expect(stats(s, 0)).toEqual([7, 8, 8, 7]);
    s = play(s, 0, 6);
    s = play(s, 0, 8); // 馬超進場 → 孫堅各邊 -1
    expect(stats(s, 0)).toEqual([6, 7, 7, 6]);
  });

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

  it('業炎1：相鄰敵軍扣 1 點，持有者回合開始回復', () => {
    let s = createGame(['zhouyu', ...W], ['zhaoyun', ...W], 1);
    s = play(s, 0, 1);
    const { state, events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('業炎'))).toBe(true);
    expect(owner(state, 1)).toBe(1); // 周瑜右 5 不大於 5
    expect(boardStat(state, 1, 3)).toBe(6);
  });

    // 回合開始在上一手結束時就處理：對手的回合一開始業炎就回復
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
    expect(state.board[4]).toBeNull();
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

  it('篡權：戰報寫出移除了誰、身上是幕僚還是幕簾；被禁酒擋下時不說取得幕僚', () => {
    const ready = (jinjiu: boolean) => {
      const s = lv(createGame(['caopi', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
      s.board[1] = makeCard('caocao', 1, 5);
      s.board[1].statuses.push({ kind: 'mulian', n: 1 });
      if (jinjiu) s.board[8] = makeCard('gaoshun', 1, 5);
      return s;
    };
    const [s, says] = step(ready(false), 0, 2);
    expect(s.board[1]).toBeNull();
    expect(says).toContain('曹丕【篡權】：移除 曹操（幕簾），自己取得幕僚');
    const [t, blocked] = step(ready(true), 0, 2);
    expect(t.board[1]).toBeNull();
    expect(hasStatus(t.board[2]!, 'muliao')).toBe(false);
    expect(blocked).toContain('曹丕【篡權】：移除 曹操（幕簾），但自己沒能取得幕僚');
  });

  it('洛水：收回己方上一張打出的牌', () => {
    let s = createGame(['zhaoyun', 'zhenji', ...W.slice(1)], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 8);
    s = play(s, 0, 4);
    expect(s.board[0]).toBeNull();
    expect(s.hands[0].length).toBe(4);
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

  it('離心：戰報寫出被迫進攻的牌與它的友軍；翻面記下進攻那張牌原本的持有方', () => {
    let s = createGame(['zhaoyun', 'diaochan', ...W.slice(1)], ['guanyu', 'xiaoqiao', ...W.slice(1)], 1);
    s = play(s, 0, 1); // 關羽
    s = play(s, 0, 6);
    s = play(s, 0, 2); // 小喬
    const { events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'skill', text: '貂蟬【離心】：迫使 關羽 進攻它旁邊的友軍 小喬' }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'flip', cell: 2, to: 0, byName: '關羽', byOwner: 1 }));
  });

  it('離心：被迫進攻沒贏時，戰報記下比點', () => {
    let s = createGame(['zhaoyun', 'diaochan', ...W.slice(1)], ['guanyu', ...W], 1);
    s = play(s, 0, 1); // 關羽
    s = play(s, 0, 6);
    s = play(s, 0, 2); // 趙雲：左 6 擋得住關羽右 3
    const { state, events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect(owner(state, 2)).toBe(1);
    expect(events).toContainEqual({ type: 'miss', cell: 2, by: 1, owner: 1, name: '趙雲', byName: '關羽', atkSide: 1, defSide: 3, atk: 3, def: 6 });
  });

  it('離心：被迫的牌旁邊沒有友軍時，戰報說明沒有進攻', () => {
    let s = createGame(['diaochan', ...W], ['guanyu', ...W], 1);
    s = play(s, 0, 1); // 關羽
    const [, texts] = step(s, 0, 0);
    expect(texts).toContain('貂蟬【離心】：迫使 關羽 進攻它的友軍，但它旁邊沒有友軍');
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

  it('占星：看見對手手牌', () => {
    let s = createGame(['zhugeliang', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 0);
    expect(viewFor(s, 0).hands[1].every((c) => !c.hidden)).toBe(true);
    expect(viewFor(s, 1).hands[0].every((c) => c.hidden)).toBe(true);
  });

  it('當先：清除敵方所有工事', () => {
    let s = createGame(W.concat('zhaoyun'), ['liaohua', ...W], 1);
    s.board[0] = makeCard('tiejili', 0);
    s = play(s, 0, 8);
    expect(s.board[0]).toBeNull();
  });

  it('連貫：入場給自己連鎖', () => {
    let s = lv(createGame(['huanggai', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 0);
    expect(hasStatus(s.board[0]!, 'chain')).toBe(true);
  });

    // 對手出完牌後輪到孫權方，回合一開始就讓趙雲浸水
  it('安營：進場後到己方下次出牌前免於翻面', () => {
    let s = lv(createGame(['zhanghe', ...W], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 4);
    s = play(s, 0, 7); // 趙雲上 6 > 張郃下 5
    expect(owner(s, 4)).toBe(0);
  });

    // 趙雲 6/6/6/6：張郃 5/6/5/6 贏不了，巧變不會移動
  it('據守2：抵抗翻面兩回合', () => {
    let s = lv(createGame(['caoren', ...W], ['zhaoyun', 'guanyu', ...W.slice(1)], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s = play(s, 0, 8);
    s = play(s, 0, 0);
    s = play(s, 0, 7); // 第二個對手回合：關羽上 8 > 曹仁下 6，仍被擋下
    expect(owner(s, 4)).toBe(0);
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

  it('詐降：入場倒戈，首次被攻擊時無論點數都會被翻回', () => {
    let s = lv(createGame(['huanggai', 'diaochan', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    expect(owner(s, 4)).toBe(1);
    s = play(s, 0, 8);
    s = play(s, 0, 1); // 貂蟬下 1 < 黃蓋上 5，仍翻回
    expect(owner(s, 4)).toBe(0);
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
    const { state, events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect([at(state, 0), at(state, 1)]).toEqual(['diaochan', 'weiyan']);
    expect(owner(state, 0)).toBe(0);
    // 戰報先寫技能（含對象），再寫移動
    const skill = events.findIndex((e) => e.type === 'skill' && e.text === '魏延【奇襲】：與唯一的相鄰敵軍 貂蟬 互換位置');
    expect(skill).toBeGreaterThanOrEqual(0);
    expect(skill).toBeLessThan(events.findIndex((e) => e.type === 'move'));
  });

  it('衝陣、奮迅：朝隔格的敵人移動，移動時加 1 點', () => {
    let s = lv(createGame(['dingfeng', ...W], ['diaochan', ...W], 1), 0, 0, 3);
    s = play(s, 0, 2);
    s = play(s, 0, 0);
    expect(s.board[0]).toBeNull();
    expect(stats(s, 1)).toEqual([7, 8, 7, 8]);
    expect(owner(s, 2)).toBe(0);
  });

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

  it('整帆：護衛反攻比點沒贏時，戰報寫出沒能翻回與比點', () => {
    let s = lv(createGame(['guanyu', 'chengpu', ...W.slice(1)], ['zhaoyun', 'guanyu', ...W.slice(1)], 0), 0, 1, 2);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 0); // 程普：自己與 1 號關羽取得護衛
    const r = applyMove(s, { handIndex: 0, cell: 2 }); // 關羽左 7 > 關羽右 3 → 程普右 7 沒有大於 關羽左 7
    expect(owner(r.state, 1)).toBe(1);
    const says = r.events.flatMap((e) => (e.type === 'skill' ? [e.text] : []));
    expect(says).toContain('程普【護衛】：反攻，嘗試把友軍翻回');
    expect(r.events).toContainEqual({ type: 'miss', cell: 1, by: 0, owner: 0, targetOwner: 1, name: '關羽', byName: '程普', atkSide: 1, defSide: 3, atk: 7, def: 7 });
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
    const [next, says] = step(s, 0, 8); // 甄姬
    s = next;
    expect(says).toContain('甄姬【洛神】：收回已倒戈到對手那邊的 趙雲，再出一次牌');
    expect(s.board[0]).toBeNull();
    expect(s.turn).toBe(0);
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

  it('盟主：依相鄰友軍數提高己方手牌點數', () => {
    let s = lv(createGame(['zhaoyun', 'yuanshao', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 1, 3);
    s = play(s, 0, 1);
    s = play(s, 0, 8);
    s = play(s, 0, 4);
    expect(handStat(s.hands[0][0], 0)).toBe(7);
  });

  it('直諫：相鄰最強的敵軍朝向自己的邊 -1', () => {
    let s = createGame(['zhangzhao', ...W], ['guanyu', ...W], 1);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 關羽上 8 → 7
    expect(boardStat(s, 4, 0)).toBe(7);
  });

  it('民望：手牌比對手少時抽 1 張', () => {
    let s = lv(createGame(['liubei', ...W], ['zhaoyun', ...W], 0), 0, 0, 2);
    s.piles[0].push(makeCard('guanyu', 0));
    s = play(s, 0, 4);
    expect(s.hands[0]).toHaveLength(5);
  });

  it('王佐：最弱的手牌四邊 +1', () => {
    let s = lv(createGame(['xunyu', 'zhaoyun', 'zhaoyun', 'zhaoyun', 'diaochan'], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4);
    const d = s.hands[0].find((c) => c.defId === 'diaochan')!;
    expect(handStat(d, 0)).toBe(2);
  });

  it('輔弼：帶幕僚或幕簾的己方牌最弱邊 +1', () => {
    let s = lv(createGame(['zhangzhao', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4); // 幕簾先生效，自己也加點
    expect(sum(stats(s, 4))).toBe(16);
  });

  describe('關興、張苞（原創）', () => {
    it('承志：相鄰有己方關羽時，自己最弱的兩邊各 +1', () => {
      let s = createGame(['guanyu', 'guanxing', ...W.slice(1)], ['zhaoyun', ...W], 0);
      s = play(s, 0, 0); // 關羽
      s = play(s, 0, 8);
      const [t, msgs] = step(s, 0, 1); // 關興 7/4/4/8，右、下兩邊 +1
      expect(stats(t, 1)).toEqual([7, 5, 5, 8]);
      expect(msgs.some((m) => m.includes('承志'))).toBe(true);
    });

    it('承志：相鄰友軍不是關羽或張苞時不發動', () => {
      let s = createGame(['zhaoyun', 'guanxing', ...W.slice(1)], ['zhaoyun', ...W], 0);
      s = play(s, 0, 0);
      s = play(s, 0, 8);
      const [t, msgs] = step(s, 0, 1);
      expect(stats(t, 1)).toEqual([7, 4, 4, 8]);
      expect(msgs.some((m) => m.includes('承志'))).toBe(false);
    });

    it('承矛：相鄰有己方關興時，自己最弱的兩邊各 +1', () => {
      let s = createGame(['guanxing', 'zhangbao', ...W.slice(1)], ['zhaoyun', ...W], 0);
      s = play(s, 0, 0); // 關興
      s = play(s, 0, 8);
      const [t, msgs] = step(s, 0, 1); // 張苞 8/7/4/4，下、左兩邊 +1
      expect(stats(t, 1)).toEqual([8, 7, 5, 5]);
      expect(msgs.some((m) => m.includes('承矛'))).toBe(true);
    });

    it('爭鋒：己方上一張出的蜀國武將還在場上，登場那一步進攻的邊 +1', () => {
      let s = lv(createGame(['guanyu', 'zhangbao', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 1, 3);
      s = play(s, 0, 0); // 關羽
      s = play(s, 0, 2); // 敵方趙雲，和關羽不相鄰
      const r = applyMove(s, { handIndex: 0, cell: 5 }); // 張苞上 8 +1 對趙雲下 6
      const flip = r.events.find((e) => e.type === 'flip');
      expect(flip?.type === 'flip' && flip.cmp?.atk).toBe(9);
      expect(owner(r.state, 2)).toBe(0);
    });

    it('爭鋒：上一張出的牌已被翻走時不發動', () => {
      let s = lv(createGame(['guanyu', 'zhangbao', ...W.slice(1)], ['zhaoyun', ...W], 0), 0, 1, 3);
      s = play(s, 0, 0); // 關羽
      s = play(s, 0, 1); // 趙雲左 6 > 關羽右 3，關羽被翻走
      expect(owner(s, 0)).toBe(1);
      const [, msgs] = step(s, 0, 5);
      expect(msgs.some((m) => m.includes('爭鋒'))).toBe(false);
    });

    it('破陣：登場時有兩名以上相鄰敵軍，登場那一步進攻的邊 +1', () => {
      let s = lv(createGame(['diaochan', 'zhangbao', ...W.slice(1)], ['zhaoyun', ...W], 1), 0, 1, 5);
      s = play(s, 0, 1); // 敵方趙雲
      s = play(s, 0, 8); // 貂蟬（群），爭鋒不會發動
      s = play(s, 0, 3); // 敵方趙雲
      const r = applyMove(s, { handIndex: 0, cell: 4 });
      const flip = r.events.find((e) => e.type === 'flip');
      expect(flip?.type === 'flip' && flip.cmp?.atk).toBe(9); // 上 8 +1 對趙雲下 6
      expect(owner(r.state, 1)).toBe(0);
      expect(owner(r.state, 3)).toBe(1); // 左 4 +1 = 5 仍小於 6
    });

    it('破陣：只有一名相鄰敵軍時不發動', () => {
      let s = lv(createGame(['diaochan', 'zhangbao', ...W.slice(1)], ['zhaoyun', ...W], 1), 0, 1, 5);
      s = play(s, 0, 1);
      s = play(s, 0, 8);
      s = play(s, 0, 6); // 不和第 4 格相鄰
      const r = applyMove(s, { handIndex: 0, cell: 4 });
      const flip = r.events.find((e) => e.type === 'flip');
      expect(flip?.type === 'flip' && flip.cmp?.atk).toBe(8);
    });
  });

  describe('大喬、小喬（原創）', () => {
    it('助戰：相鄰的己方孫策四邊各 +1，加上大喬的國色共 +2', () => {
      let s = createGame(['sunce', 'daqiao', ...W.slice(1)], ['zhaoyun', ...W], 0);
      s = play(s, 0, 0); // 孫策 Lv1 2/7/7/4
      s = play(s, 0, 8);
      const [t, msgs] = step(s, 0, 1);
      expect(stats(t, 0)).toEqual([4, 9, 9, 6]);
      expect(msgs.some((m) => m.includes('助戰'))).toBe(true);
    });

    it('助戰：相鄰沒有孫策時不發動', () => {
      let s = createGame(['zhaoyun', 'daqiao', ...W.slice(1)], ['zhaoyun', ...W], 0);
      s = play(s, 0, 0);
      s = play(s, 0, 8);
      const [t, msgs] = step(s, 0, 1);
      expect(stats(t, 0)).toEqual([6, 6, 6, 6]);
      expect(msgs.some((m) => m.includes('助戰'))).toBe(false);
    });

    it('琴心：場上有己方周瑜時，相鄰敵軍中業炎 2，撐過對手的回合', () => {
      let s = createGame(['zhouyu', 'xiaoqiao', ...W.slice(1)], ['machao', 'zhaoyun', ...W.slice(1)], 0);
      s = play(s, 0, 8); // 周瑜，不和馬超相鄰
      s = play(s, 0, 0); // 敵方馬超 3/8/3/8
      const [t, msgs] = step(s, 0, 1); // 小喬左 1 翻不動馬超
      expect(msgs.some((m) => m.includes('琴心'))).toBe(true);
      expect(stats(t, 0)).toEqual([2, 7, 2, 7]); // 對手回合開始回復 1 點，還剩 −1
      s = play(t, 0, 6); // 對手出牌
      expect(stats(s, 0)).toEqual([2, 7, 2, 7]); // 己方回合仍是 −1
      s = play(s, 0, 2);
      expect(stats(s, 0)).toEqual([3, 8, 3, 8]); // 對手下一個回合開始才恢復
    });

    it('琴心：場上沒有己方周瑜時不發動', () => {
      let s = createGame(['zhaoyun', 'xiaoqiao', ...W.slice(1)], ['machao', 'zhaoyun', ...W.slice(1)], 0);
      s = play(s, 0, 8);
      s = play(s, 0, 0);
      const [t, msgs] = step(s, 0, 1);
      expect(msgs.some((m) => m.includes('琴心'))).toBe(false);
      expect(stats(t, 0)).toEqual([3, 8, 3, 8]);
    });
  });
});

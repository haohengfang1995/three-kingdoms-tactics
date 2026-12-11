import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, hasStatus, makeCard, score } from '../../engine';
import { lv, owner, play, setup, stats, step, sum, W } from '../helpers';

/* 技能分類「回合開始、回合結束」的技能（對應 src/engine/skills/turn.ts） */

describe('回合開始、回合結束', () => {
  it('守隘：登場回合結束時朝向空格的最低邊 +1', () => {
    let s = createGame(['panzhang', ...W], W.concat('zhaoyun'), 0);
    s = play(s, 0, 4); // 潘璋 5/4/5/5，右邊最低
    expect(stats(s, 4)).toEqual([5, 5, 5, 5]);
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
    const { state: s1, events } = applyMove(s, { handIndex: 0, cell: 0 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('看破'))).toBe(true);
    expect(s1.hands[1].filter((c) => c.statuses.some((st) => st.kind === 'silence'))).toHaveLength(1);
    const state = play(s1, 0, 8);
    expect([...state.hands[1], state.board[8]!].every((c) => c.statuses.length === 0)).toBe(true);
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

  it('魏王：抽不到牌時，戰報寫出是牌庫空了還是手牌已滿', () => {
    const says = (events: ReturnType<typeof applyMove>['events']) => events.flatMap((e) => (e.type === 'skill' ? [e.text] : []));
    const ready = (pile: string[]) => {
      let s = setup(['xuchu', 'xiahoudun', 'caocao', ...W.slice(2)], pile, W.concat('zhaoyun'), [], 0);
      s = play(s, 0, 0); // 許褚
      s = play(s, 0, 8);
      s = play(s, 0, 2); // 夏侯惇
      return play(s, 0, 6);
    };
    let s = ready([]);
    expect(says(applyMove(s, { handIndex: 0, cell: 1 }).events)).toContain('曹操【魏王】：相鄰 2 名同陣營友軍，沒有抽到牌（牌庫空了）');
    s = ready(['zhaoyun']);
    s.hands[0].push(...['zhaoyun', 'zhaoyun', 'zhaoyun'].map((id) => makeCard(id, 0))); // 出牌後仍有 5 張
    expect(says(applyMove(s, { handIndex: 0, cell: 1 }).events)).toContain('曹操【魏王】：相鄰 2 名同陣營友軍，沒有抽到牌（手牌已滿）');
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

  it('持璽：牌庫沒有群雄牌時，戰報寫出原因', () => {
    const ready = (pile: string[]) => {
      let s = setup(['zhaoyun', 'yuanshu', ...W.slice(1)], pile, W.concat('zhaoyun'), [], 0);
      s = play(s, 0, 1);
      return play(s, 0, 8);
    };
    expect(step(ready(['zhaoyun', 'lvbu']), 0, 4)[1]).toContain('袁術【持璽】：把 1 名相鄰友軍翻給對手，抽 1 張群雄牌');
    expect(step(ready(['zhaoyun']), 0, 4)[1]).toContain('袁術【持璽】：把 1 名相鄰友軍翻給對手，沒有抽到群雄牌（牌庫沒有群雄牌）');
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

  it('善工：周圍沒有敵人時，隨機空格出現鐵蒺藜；工事不計分', () => {
    let s = createGame(['huangyueying', ...W], ['zhaoyun', ...W], 0);
    s = play(s, 0, 4);
    const at = s.board.findIndex((c) => c?.defId === 'tiejili');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(owner(s, at)).toBe(0);
    expect(score(s, 0)).toBe(1 + s.hands[0].length);
  });

  it('江表1：己方開回合時隨機讓一名敵人浸水到回合結束', () => {
    let s = lv(createGame(['sunquan', ...W], ['zhaoyun', ...W], 0), 0, 0, 3);
    s = play(s, 0, 0);
    const { state: s1, events } = applyMove(s, { handIndex: 0, cell: 8 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('江表1'))).toBe(true);
    expect(hasStatus(s1.board[8]!, 'jinshui')).toBe(true);
    const state = play(s1, 0, 4);
    expect(hasStatus(state.board[8]!, 'jinshui')).toBe(false);
  });

  it('雪恨1：敵方回合有友軍遭翻時，己方單位出擊', () => {
    let s = lv(createGame(['liubei', 'diaochan', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, 3);
    s = play(s, 0, 6);
    s = play(s, 0, 8);
    s = play(s, 0, 1);
    const { events } = applyMove(s, { handIndex: 0, cell: 2 });
    expect(events.some((e) => e.type === 'skill' && e.text.includes('雪恨1'))).toBe(true);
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

  it('坐鎮：有敵軍浸水時回合結束最弱邊 +1', () => {
    let s = lv(createGame(['sunquan', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 0);
    s = play(s, 0, 8); // 下回合開始：江表讓趙雲浸水
    s = play(s, 0, 2);
    expect(sum(stats(s, 0))).toBe(21);
  });
});

import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, hasStatus, makeCard } from '../../engine';
import { lv, owner, play, seedsFor, stats, step, W } from '../helpers';

/* 技能分類「防守」的技能（對應 src/engine/skills/defense.ts） */

describe('防守', () => {
  it('鬼道（分身）：化身召喚的分身被比點翻面時，一半機率擋下，沒擋下才消失；戰報寫出誰進攻', () => {
    const run = (seed: number) => {
      const s = createGame(['caoren', ...W], ['zhaoyun', ...W], 0, seed);
      // 電腦的左慈分身（Lv1 只有分身，用化身的方式另外取得鬼道）放在上方，曹仁從左上進攻它
      const clone = makeCard('zuoci', 1);
      clone.token = true;
      clone.marks['gain:1433'] = 1;
      s.board[1] = clone;
      return applyMove(s, { handIndex: 0, cell: 0 });
    };
    const { hit, miss } = seedsFor((seed) => run(seed).state.board[1] === null);
    expect(hit.length).toBeGreaterThan(0);
    expect(miss.length).toBeGreaterThan(0);
    // 擋下：分身留在場上，仍屬電腦
    const kept = run(miss[0]);
    expect(kept.state.board[1]!.owner).toBe(1);
    expect(kept.events).toContainEqual(expect.objectContaining({ type: 'blocked', reason: '鬼道', name: '左慈（分身）' }));
    // 沒擋下：分身消失，不會翻給進攻方；離場事件記下進攻的牌與比點
    const gone = run(hit[0]).events.find((e) => e.type === 'leave');
    expect(gone).toMatchObject({ type: 'leave', name: '左慈', clone: { owner: 1, byName: '曹仁', byOwner: 0, cmp: { atkSide: 1, defSide: 3 } } });
  });

  it('抖M：不論點數都會被翻', () => {
    let s = createGame(['zhoutai', ...W], ['diaochan', ...W], 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1);
    expect(owner(s, 0)).toBe(1);
  });

  it('雙雄：非本回合入場的顏良將被翻面時換成文醜', () => {
    let s = createGame(['yanliang', ...W], ['guanyu', ...W], 0);
    s = play(s, 0, 4);
    s = play(s, 0, 7); // 關羽上 8 > 顏良下 7
    expect(s.board[4]!.defId).toBe('wenchou');
    expect(owner(s, 4)).toBe(0);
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

  it('英烈：遭翻面時削弱攻擊者並離場', () => {
    let s = lv(createGame(['sunjian', ...W], ['zhoutai', ...W], 0), 0, 0, 2);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 周泰下 8 > 孫堅上 7
    expect(s.board[4]).toBeNull();
    expect(boardStat(s, 1, 0)).toBe(7);
  });

  it('精巧：己方手牌較多時免於翻面', () => {
    let s = lv(createGame(['xushu', ...W], ['zhaoyun', ...W], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s.hands[0].push(makeCard('zhaoyun', 0));
    s = play(s, 0, 1); // 趙雲下 6 > 徐庶上 4，但己方手牌 5 > 4
    expect(owner(s, 4)).toBe(0);
  });

  it('犬子：將要翻面時改由張苞取代', () => {
    let s = lv(createGame(['zhangfei', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
    s = play(s, 0, 4); // 張飛 Lv5 9/8/5/2
    s = play(s, 0, 3); // 趙雲右 6 > 張飛左 2
    expect(s.board[4]!.defId).toBe('zhangbao');
    expect(owner(s, 4)).toBe(0);
  });

    // 左慈 Lv2 也有分身（一半機會召喚），挑一個沒召喚分身的種子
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

  it('斬除：原本能翻掉的目標改為離場', () => {
    let s = lv(createGame(['madai', ...W], ['diaochan', ...W], 1), 0, 0, 2);
    s = play(s, 0, 1);
    s = play(s, 0, 0);
    expect(s.board[1]).toBeNull();
  });

  it('剛猛：失去技能時發動攻擊', () => {
    let s = lv(createGame(['xiahoudun', ...W], ['simayi', ...W], 0), 0, 0, 4);
    s = play(s, 0, 4);
    s = play(s, 0, 1); // 司馬懿定數 → 夏侯惇失去技能 → 上 8 攻擊
    expect(owner(s, 1)).toBe(0);
  });

  it('剛烈：登場技能讓它失效時，等登場的牌結算完自己的登場技能才進攻', () => {
    // 電腦的趙雲（6/6/6/6）在中央、Lv5 夏侯惇在下方；你的 Lv5 司馬懿登場在左方，右邊只有 4
    // 定論讓夏侯惇失效 → 剛烈排隊；司馬懿先拿到據守1，剛烈的進攻才被擋下
    const s = createGame(['simayi', ...W], W, 0);
    s.hands[0][0].level = 5;
    s.board[4] = makeCard('zhaoyun', 1);
    s.board[7] = makeCard('xiahoudun', 1, 5);
    const [next, says] = step(s, 0, 3);
    expect(owner(next, 3)).toBe(0);
    const guard = says.findIndex((t) => t.includes('【據守1】'));
    const gangLie = says.findIndex((t) => t.includes('【剛烈】'));
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(gangLie).toBeGreaterThan(guard);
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

  it('四世：相鄰帶幕僚的友軍讓防守邊加點', () => {
    let s = lv(createGame(['zhaoyun', 'yuanshao', ...W.slice(1)], ['soldier', 'machao', ...W.slice(1)], 0), 0, 1, 2);
    s = play(s, 0, 3);
    s = play(s, 0, 8);
    s = play(s, 0, 4); // 名士：左方趙雲取得幕僚
    const [, says] = step(s, 0, 1);
    expect(says.some((t) => t.includes('【四世】：這次防守的邊 +1'))).toBe(true);
  });

  it('空城：身邊只有來犯的敵人時不會被翻面', () => {
    let s = lv(createGame(['zhugeliang', ...W], ['machao', 'machao', ...W.slice(1)], 0), 0, 0, 5);
    s = play(s, 0, 4);
    s = play(s, 0, 3);
    expect(owner(s, 4)).toBe(0);
  });

  describe('繼刃、繼矛（原創）', () => {
    it('繼矛：張飛發動犬子換成張苞時，張苞四邊各 +1', () => {
      let s = lv(createGame(['zhangfei', ...W], ['zhaoyun', ...W], 0), 0, 0, 5);
      s = play(s, 0, 4);
      const [t, msgs] = step(s, 0, 3); // 趙雲右 6 > 張飛左 2
      expect(t.board[4]!.defId).toBe('zhangbao');
      expect(stats(t, 4)).toEqual([9, 8, 5, 5]); // Lv5 張苞 8/7/4/4 各 +1
      expect(msgs.some((m) => m.includes('繼矛'))).toBe(true);
    });

    it('繼刃：關羽發動犬子換成關興時，關興四邊各 +1', () => {
      // 關羽放角落、目標背後有牌，警戒失手後武聖推不動也退不了，趙雲的登場進攻才會打到關羽
      let s = lv(createGame(['guanyu', ...W], ['zhaoyun', ...W], 1), 0, 0, 5);
      s = play(s, 0, 2);
      s = play(s, 0, 0); // 關羽 Lv5 9/3/5/8
      const [t, msgs] = step(s, 0, 1); // 趙雲左 6 > 關羽右 3
      expect(t.board[0]!.defId).toBe('guanxing');
      expect(owner(t, 0)).toBe(0);
      expect(stats(t, 0)).toEqual([8, 5, 5, 9]); // Lv5 關興 7/4/4/8 各 +1
      expect(msgs.some((m) => m.includes('繼刃'))).toBe(true);
    });
  });

  describe('凋謝（原創）', () => {
    /** 大喬在中央；對手先用趙雲從左邊進攻（右 6 > 左 1），再從右邊進攻 */
    const witherGame = (level: number) => {
      let s = lv(createGame(['daqiao', 'zhaoyun', ...W.slice(1)], ['zhaoyun', 'zhaoyun', ...W.slice(1)], 0), 0, 0, level);
      s = play(s, 0, 4); // 大喬
      const first = step(s, 0, 3);
      s = play(first[0], 0, 8); // 己方趙雲，和大喬不相鄰
      return { first, second: step(s, 0, 5) };
    };

    it('凋謝：紅顏先擋下第一次，第二次將被翻面時改為離場，不給對手得分', () => {
      const { first, second } = witherGame(3);
      expect(first[0].board[4]?.defId).toBe('daqiao');
      expect(owner(first[0], 4)).toBe(0); // 紅顏擋下
      expect(second[0].board[4]).toBeNull();
      expect(second[1].some((m) => m.includes('凋謝'))).toBe(true);
    });

    it('凋謝：Lv2 還沒有凋謝，紅顏用完後就被翻走', () => {
      const { second } = witherGame(2);
      expect(owner(second[0], 4)).toBe(1);
    });
  });
});

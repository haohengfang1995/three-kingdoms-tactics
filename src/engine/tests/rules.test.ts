import { describe, expect, it } from 'vitest';
import { applyMove, baseStats, createGame, DECK_SIZE, handStat, makeCard, MAX_TURNS, viewFor } from '../engine';
import type { CardInstance, Side } from '../types';
import { EIGHT, flipOf, lv, owner, play, W } from './helpers';

/* 對戰規則：翻牌、回合、手牌、戰報 */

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

describe('點數上限 13（A、J、Q、K）', () => {
  /** 把某張牌的某一邊設成 v */
  const setSide = (c: CardInstance, side: number, v: number) => {
    c.mods[side] = v - baseStats(c)[side];
  };

  it('加點到 K 為止，超出的部分作廢；之後扣點立刻看得到', () => {
    const s = createGame(['guojia', ...W], ['zhaoyun', ...W], 0);
    s.hands[0][0].level = 5; // 郭嘉【先知】：己方手牌四邊各 +1
    const target = s.hands[0][1];
    for (const sd of [0, 1, 2, 3]) setSide(target, sd, 13);
    const next = applyMove(s, { handIndex: 0, cell: 0 }).state;
    const after = next.hands[0].find((c) => c.uid === target.uid)!;
    expect([0, 1, 2, 3].map((sd) => handStat(after, sd as Side))).toEqual([13, 13, 13, 13]);
    // 沒有留下看不見的點數：基礎值加調整剛好是 13，再 −1 就是 Q
    expect([0, 1, 2, 3].map((sd) => baseStats(after)[sd] + after.mods[sd])).toEqual([13, 13, 13, 13]);
  });

  it('比點當下的加成也不超過 K：K 加壓道 +1 打不贏 K，Q 加 +1 打得贏 Q', () => {
    const run = (v: number) => {
      const s = createGame(['huaxiong', ...W], ['zhaoyun', ...W], 0);
      const hx = s.hands[0][0];
      hx.level = 5; // 華雄【壓道】：目標正後方是空格時，這次進攻的邊 +1
      setSide(hx, 1, v);
      const foe = makeCard('zhaoyun', 1);
      setSide(foe, 3, v);
      s.board[4] = foe; // 中央，正後方（右方）是空格
      return applyMove(s, { handIndex: 0, cell: 3 }).state;
    };
    expect(owner(run(13), 4)).toBe(1);
    expect(owner(run(12), 4)).toBe(0);
  });
});

describe('亂數、離場與分身', () => {
  it('同一個種子得到同樣結果', () => {
    const go = (seed: number) => {
      let s = createGame(['zuoci', ...W], ['zhaoyun', ...W], 0, seed);
      s = play(s, 0, 4);
      return s.board.map((c) => (c ? `${c.defId}${c.token ? '*' : ''}` : '-')).join();
    };
    expect(go(7)).toBe(go(7));
  });

    // 徐庶上場後輪到對手，回合一開始就封住一張手牌，對手選牌前看得到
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
});

describe('戰報：翻轉記錄實際比點內容', () => {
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

  it('箭矢：隔著空格翻面時，說明是哪個技能打得到', () => {
    let s = createGame(['huangzhong', ...W], ['diaochan', ...W], 1);
    s = play(s, 0, 2);
    const f = flipOf(applyMove(s, { handIndex: 0, cell: 0 }).events); // 黃忠右 4 隔空格打貂蟬左 1
    expect(f?.type === 'flip' && f.cmp?.skills.map((k) => k.name)).toEqual(['箭矢']);
  });

  it('雷擊：越過己方牌打到遠處時說明雷擊，打相鄰的牌時不說明', () => {
    let s = lv(createGame(['zhangjiao', ...W], ['xiahoudun', 'diaochan', ...W.slice(2)], 1), 0, 0, 2);
    s = play(s, 0, 8); // 夏侯惇 7/7/3/4 放右下
    s = play(s, 1, 5); // 趙雲下 6 < 夏侯惇上 7，不翻
    s = play(s, 0, 0); // 貂蟬放左上
    let f = flipOf(applyMove(s, { handIndex: 0, cell: 2 }).events); // 張角 Lv2 下 8 越過己方趙雲打夏侯惇上 7
    expect(f?.type === 'flip' && f.cmp?.skills.map((k) => k.name)).toEqual(['雷擊']);
    s = lv(createGame(['zhangjiao', ...W], ['diaochan', ...W], 1), 0, 0, 2);
    s = play(s, 0, 4);
    f = flipOf(applyMove(s, { handIndex: 0, cell: 1 }).events); // 張角下 8 打相鄰的貂蟬上 1
    expect(f?.type === 'flip' && f.cmp?.skills).toEqual([]);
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

describe('試算不影響真正的局面', () => {
  it('AI 試算走法後，據守2 的剩餘回合不變', () => {
    let s = createGame(['caoren', ...W], [...W, 'zhaoyun'], 0);
    s.hands[0][0].level = 5;
    s = play(s, 0, 4);
    const until = () => s.board[4]!.statuses.find((st) => st.kind === 'jushou')?.until;
    expect(until()?.count).toBe(2);
    // 對手試算三種走法（每種都會跑到己方回合開始的到期檢查），但沒有真的出牌
    for (const c of [0, 1, 2]) applyMove(s, { handIndex: 0, cell: c });
    expect(until()?.count).toBe(2);
  });
});

describe('步數上限', () => {
  it('下到 MAX_TURNS 步時對局結束，戰報寫出原因；棋盤沒滿也照當下盤面計分', () => {
    const s = createGame(['zhaoyun', ...W], ['zhaoyun', ...W], 0);
    s.turnNo = MAX_TURNS - 1;
    const r = applyMove(s, { handIndex: 0, cell: 4 });
    expect(r.state.finished).toBe(true);
    expect(r.events).toContainEqual({ type: 'turnLimit', limit: MAX_TURNS });
  });

  it('還沒到上限時照常進行', () => {
    const s = createGame(['zhaoyun', ...W], ['zhaoyun', ...W], 0);
    s.turnNo = MAX_TURNS - 2;
    const r = applyMove(s, { handIndex: 0, cell: 4 });
    expect(r.state.finished).toBe(false);
    expect(r.events.some((e) => e.type === 'turnLimit')).toBe(false);
  });
});

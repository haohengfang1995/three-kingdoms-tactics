import { describe, expect, it } from 'vitest';
import { applyMove, boardStat, createGame, score } from './engine';
import { chooseMove } from './ai';
import { CARDS } from './cards';
import type { GameState } from './types';

const deck = (ids: string[]) => ids;
const P0 = ['caocao', 'liubei', 'sunquan', 'lvbu', 'huatuo'];
const P1 = ['simayi', 'guanyu', 'zhouyu', 'diaochan', 'yuanshao'];

function play(s: GameState, h: number, c: number) {
  return applyMove(s, { handIndex: h, cell: c }).state;
}

describe('基本翻牌', () => {
  it('點數大於相鄰敵卡會翻轉', () => {
    // 劉備 5/5/5/5 放 0；呂布 [8,6,5,4] 放 1，左邊 4 < 劉備右 5 → 不翻
    let s = createGame(deck(['liubei', 'huatuo', 'huatuo', 'huatuo', 'huatuo']), deck(['lvbu', 'guanyu', 'huatuo', 'huatuo', 'huatuo']), 0);
    s = play(s, 0, 0);
    s = play(s, 0, 1);
    expect(s.board[0]!.owner).toBe(0);
    // 關羽 [8,3,6,4] 放 3，上邊 8 > 劉備下 5 → 翻
    s = play(s, 0, 8);
    s = play(s, 0, 3);
    expect(s.board[0]!.owner).toBe(1);
  });

  it('關羽點數相同也能翻', () => {
    // 劉備放 4（上 5）；關羽 下=6... 用左邊 4 對 華佗右 4
    let s = createGame(deck(['huatuo', 'huatuo', 'huatuo', 'huatuo', 'huatuo']), deck(['guanyu', 'huatuo', 'huatuo', 'huatuo', 'huatuo']), 0);
    s = play(s, 0, 0); // 華佗右 4
    s = play(s, 0, 1); // 關羽左 4 → 平手也翻
    expect(s.board[0]!.owner).toBe(1);
  });

  it('呂布需要高 2 才能翻', () => {
    let s = createGame(deck(['lvbu', 'huatuo', 'huatuo', 'huatuo', 'huatuo']), deck(['simayi', 'huatuo', 'huatuo', 'huatuo', 'huatuo']), 0);
    s = play(s, 0, 4); // 呂布 下=5
    s = play(s, 0, 7); // 司馬懿 上=4 → 不翻
    expect(s.board[4]!.owner).toBe(0);
  });
});

const F = ['simayi', 'simayi', 'simayi', 'simayi'];

describe('v2 新技能', () => {
  it('黃忠【烈弓】隔空格攻擊', () => {
    let s = createGame(['huangzhong', ...F], ['liubei', ...F], 1);
    s = play(s, 0, 2); // 劉備左 5
    s = play(s, 0, 0); // 黃忠右 6，隔 1 號空格
    expect(s.board[2]!.owner).toBe(0);
  });

  it('魏延【反骨】第一次被翻時攻擊者倒戈', () => {
    let s = createGame(['guanyu', ...F], ['weiyan', ...F], 1);
    s = play(s, 0, 1); // 魏延下 5
    s = play(s, 0, 4); // 關羽上 8 → 翻魏延
    expect(s.board[1]!.owner).toBe(0);
    expect(s.board[4]!.owner).toBe(1);
  });

  it('孟獲【七擒】被翻後各邊 +1', () => {
    let s = createGame(['guanyu', ...F], ['menghuo', ...F], 1);
    s = play(s, 0, 1);
    s = play(s, 0, 4);
    expect(s.board[1]!.owner).toBe(0);
    expect(boardStat(s, 1, 0)).toBe(7);
  });

  it('袁術【偽帝】讓對手下一張卡 +1', () => {
    let s = createGame(['yuanshu', ...F], ['liubei', ...F], 0);
    s = play(s, 0, 0);
    expect(boardStat(s, 0, 0)).toBe(7);
    s = play(s, 0, 8);
    expect(boardStat(s, 8, 0)).toBe(6);
  });

  it('太史慈【酣戰】回合結束時有相鄰敵卡 +1', () => {
    let s = createGame(['taishici', ...F], ['liubei', ...F], 0);
    s = play(s, 0, 4);
    expect(boardStat(s, 4, 0)).toBe(5);
    s = play(s, 0, 1); // 劉備下 5 vs 太史慈上 5 → 不翻
    s = play(s, 0, 8);
    expect(boardStat(s, 4, 0)).toBe(6);
  });

  it('馬超【鐵騎】在邊中格 +2', () => {
    let s = createGame(['machao', ...F], F.concat('simayi'), 0);
    s = play(s, 0, 1);
    expect(boardStat(s, 1, 0)).toBe(7);
  });
});

describe('整局', () => {
  it('AI 對 AI 能下完並且總分為 10', () => {
    let s = createGame(P0, P1, 0);
    while (!s.finished) s = applyMove(s, chooseMove(s, 'normal')).state;
    expect(score(s, 0) + score(s, 1)).toBe(10);
  });

  it('所有卡隨機對局不會出錯', () => {
    for (let g = 0; g < 30; g++) {
      const pick = () => [...CARDS].sort(() => Math.random() - 0.5).slice(0, 5).map((c) => c.id);
      let s = createGame(pick(), pick(), (g % 2) as 0 | 1);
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

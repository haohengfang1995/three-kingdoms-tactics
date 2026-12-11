/**
 * 陣容模擬（找最強陣容、比較指定陣容）。核心邏輯在 src/engine/deck-sim.ts。
 *
 * 找某陣營的最強 8 人陣容（四個階段，越後面局數越多、AI 越強）：
 *   npm run sim:deck -- search --faction wei
 *   1. 初篩：隨機組陣營 8 人對上隨機陣容，貪心 AI 打 --pool-games 局，算每名武將的勝率與兩兩搭配
 *   2. 窮舉：取勝率前 --top 名，列出所有 8 人組合，各打 --screen 局
 *   3. 精篩：前 --refine-top 名各打 --refine 局
 *   4. 驗證：前 --verify-top 名（加上 --deck 指定的對照陣容）用 --verify-ai 各打 --verify-games 局
 *
 * 比較指定陣容（可重複 --deck）：
 *   npm run sim:deck -- eval --deck caocao,xunyu,... --deck ... [--games 300] [--ai hard]
 *
 * 共用參數：--level 5、--seed 1、--jobs（平行行程數，預設 CPU 核心數）、--out 報告.md
 * 困難 AI 一局約 7 秒；預設的 search 全程約 30 分鐘（8 核心）。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { CARD_MAP } from '../src/engine/cards';
import {
  combinations, factionIds, margin, mergeTallies, pairSynergy, runDecks, runPool, winRate,
  type DeckResult, type PoolResult, type SimAi, type SimError,
} from '../src/engine/deck-sim';
import { DECK_SIZE } from '../src/engine/engine';
import type { Faction } from '../src/engine/types';

const args = process.argv.slice(2).filter((a) => a !== '--');
const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

// ───────── 平行批次：子行程只跑一批並寫出結果 ─────────

type Task =
  | { kind: 'pool'; pool: string[]; games: number; level: number; ai: SimAi; seed: number }
  | { kind: 'decks'; decks: string[][]; games: number; level: number; ai: SimAi; seed: number };

if (args[0] === 'worker') {
  const task: Task = JSON.parse(readFileSync(args[1], 'utf8'));
  writeFileSync(args[2], JSON.stringify(task.kind === 'pool' ? runPool(task) : runDecks(task)));
  process.exit(0);
}

const opt = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const optAll = (name: string) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] ? [args[i + 1]] : []));
const intOpt = (name: string, fallback: number, min = 1) => {
  const v = Number(opt(name, String(fallback)));
  if (!Number.isInteger(v) || v < min) fail(`--${name} 必須是 ${min} 以上的整數，收到：${opt(name)}`);
  return v;
};
const aiOpt = (name: string, fallback: SimAi): SimAi => {
  const v = opt(name, fallback)!;
  if (v !== 'greedy' && v !== 'normal' && v !== 'hard') fail(`--${name} 只能是 greedy、normal 或 hard，收到：${v}`);
  return v as SimAi;
};

const level = intOpt('level', 5);
if (level > 5) fail('--level 必須在 1～5 之間');
const seed = intOpt('seed', 1, 0);
const jobs = intOpt('jobs', availableParallelism());
const work = mkdtempSync(join(tmpdir(), 'deck-sim-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** 把工作切成 jobs 份，各開一個子行程跑，回傳每份的結果 */
async function parallel<R>(tasks: Task[]): Promise<R[]> {
  const script = new URL(import.meta.url).pathname;
  return Promise.all(
    tasks.map((task, i) => {
      const inFile = join(work, `task-${i}.json`);
      const outFile = join(work, `out-${i}.json`);
      writeFileSync(inFile, JSON.stringify(task));
      return new Promise<R>((resolve, reject) => {
        const child = spawn('npx', ['vite-node', script, '--', 'worker', inFile, outFile], { stdio: ['ignore', 'ignore', 'inherit'] });
        child.on('exit', (code) => (code === 0 ? resolve(JSON.parse(readFileSync(outFile, 'utf8'))) : reject(new Error(`批次 ${i} 結束代碼 ${code}`))));
      });
    }),
  );
}

/** 每副陣容的局數平均分給各行程；陣容少於行程數時，同一副陣容由多個行程分攤局數 */
async function evalDecks(decks: string[][], games: number, ai: SimAi, salt: number): Promise<DeckResult[]> {
  const n = Math.max(1, Math.min(jobs, decks.length * games));
  const tasks: Task[] = [...Array(n).keys()].map((j) => ({
    kind: 'decks', decks, games: Math.ceil(games / n), level, ai, seed: seed * 1000 + salt * 100 + j,
  }));
  const parts = await parallel<DeckResult[]>(tasks);
  return decks.map((deck, i) => {
    const r: DeckResult = { deck, tally: { wins: 0, games: 0 }, errors: [] };
    for (const p of parts) {
      r.tally.wins += p[i].tally.wins;
      r.tally.games += p[i].tally.games;
      r.errors.push(...p[i].errors);
    }
    return r;
  });
}

// ───────── 報告 ─────────

const lines: string[] = [];
const say = (s = '') => {
  lines.push(s);
  console.log(s);
};
const name = (id: string) => CARD_MAP[id]?.name ?? id;
const deckName = (d: string[]) => d.map(name).join(' ');
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const elapsed = (t0: number) => `${((performance.now() - t0) / 1000).toFixed(0)} 秒`;

function errorReport(errors: SimError[]) {
  if (!errors.length) return;
  say(`\n⚠ ${errors.length} 局引擎出錯（前 3 局；用 deck0、deck1、first、seed 重建對局，依序走 moves，最後一步出錯時改試該局面所有合法步）：`);
  for (const e of errors.slice(0, 3)) say(`- ${e.error}｜${JSON.stringify({ deck0: e.deck0, deck1: e.deck1, first: e.first, seed: e.seed, moves: e.moves.map((m) => [m.handIndex, m.cell]) })}\n  ${e.stack ?? ''}`);
}

function deckTable(results: DeckResult[], extra?: (r: DeckResult) => string) {
  say(`\n| 名次 | 陣容 | 勝率 | 95% 誤差 | 局數 |${extra ? ' 備註 |' : ''}`);
  say(`| --- | --- | --- | --- | --- |${extra ? ' --- |' : ''}`);
  [...results]
    .sort((a, b) => winRate(b.tally) - winRate(a.tally))
    .forEach((r, i) => say(`| ${i + 1} | ${deckName(r.deck)} | ${pct(winRate(r.tally))} | ±${pct(margin(r.tally))} | ${r.tally.games} |${extra ? ` ${extra(r)} |` : ''}`));
}

const parseDeck = (s: string) => {
  const ids = s.split(',').map((x) => x.trim()).filter(Boolean);
  for (const id of ids) if (!CARD_MAP[id]) fail(`未知的武將 id：${id}`);
  if (ids.length !== DECK_SIZE || new Set(ids).size !== DECK_SIZE) fail(`陣容必須是 ${DECK_SIZE} 名不重複的武將：${s}`);
  return ids;
};

// ───────── 指令 ─────────

async function search() {
  const faction = opt('faction', 'wei') as Faction;
  const pool = factionIds(faction);
  if (pool.length < DECK_SIZE) fail(`陣營 ${faction} 只有 ${pool.length} 名武將，湊不滿 ${DECK_SIZE} 人`);
  const poolGames = intOpt('pool-games', 120000);
  const top = Math.min(intOpt('top', 12), pool.length);
  const screen = intOpt('screen', 400);
  const refineTop = intOpt('refine-top', 25);
  const refine = intOpt('refine', 2000);
  const verifyTop = intOpt('verify-top', 6);
  const verifyGames = intOpt('verify-games', 150);
  const verifyAi = aiOpt('verify-ai', 'hard');
  const controls = optAll('deck').map(parseDeck);

  say(`# ${faction} 陣營最強陣容搜尋｜Lv${level}｜種子 ${seed}｜${jobs} 個行程`);
  say('\n對手為隨機 8 名武將，先後攻隨機；勝率是對「一般陣容」的強度，不代表對特定針對陣容的結果。');

  let t0 = performance.now();
  const parts = await parallel<PoolResult>(
    [...Array(jobs).keys()].map((j) => ({ kind: 'pool', pool, games: Math.ceil(poolGames / jobs), level, ai: 'greedy', seed: seed * 1000 + j })),
  );
  const merged: PoolResult = { generals: {}, pairs: {}, errors: [] };
  for (const p of parts) {
    mergeTallies(merged.generals, p.generals);
    mergeTallies(merged.pairs, p.pairs);
    merged.errors.push(...p.errors);
  }
  const ranked = Object.entries(merged.generals).sort((a, b) => winRate(b[1]) - winRate(a[1]));
  say(`\n## 1. 初篩：單人勝率（貪心 AI，${ranked[0]?.[1].games ?? 0} 局左右／人，${elapsed(t0)}）\n`);
  say(ranked.map(([id, t], i) => `${i + 1}. ${name(id)} ${pct(winRate(t))}`).join('\n'));
  const syn = pairSynergy(merged);
  say('\n搭配最好（z 越大越不像運氣）：' + syn.slice(0, 8).map((s) => `${name(s.a)}＋${name(s.b)}（z ${s.z.toFixed(1)}）`).join('、'));
  say('互相拖累：' + syn.slice(-5).reverse().map((s) => `${name(s.a)}＋${name(s.b)}（z ${s.z.toFixed(1)}）`).join('、'));
  errorReport(merged.errors);

  const core = ranked.slice(0, top).map(([id]) => id);
  const all = combinations(core, DECK_SIZE);
  t0 = performance.now();
  const screened = (await evalDecks(all, screen, 'greedy', 1)).sort((a, b) => winRate(b.tally) - winRate(a.tally));
  say(`\n## 2. 窮舉：前 ${top} 名的 ${all.length} 種組合各 ${screen} 局（貪心 AI，${elapsed(t0)}）\n`);
  say(screened.slice(0, 5).map((r, i) => `${i + 1}. ${deckName(r.deck)} ${pct(winRate(r.tally))}`).join('\n'));
  errorReport(screened.flatMap((r) => r.errors));

  t0 = performance.now();
  const refined = (await evalDecks(screened.slice(0, refineTop).map((r) => r.deck), refine, 'greedy', 2)).sort((a, b) => winRate(b.tally) - winRate(a.tally));
  say(`\n## 3. 精篩：前 ${refineTop} 名各 ${refine} 局（貪心 AI，${elapsed(t0)}）`);
  deckTable(refined);
  errorReport(refined.flatMap((r) => r.errors));

  t0 = performance.now();
  const finalists = refined.slice(0, verifyTop).map((r) => r.deck);
  const key = (d: string[]) => [...d].sort().join(',');
  for (const c of controls) if (!finalists.some((d) => key(d) === key(c))) finalists.push(c);
  const greedyRate = new Map(refined.map((r) => [key(r.deck), winRate(r.tally)]));
  const verified = await evalDecks(finalists, verifyGames, verifyAi, 3);
  say(`\n## 4. 驗證：${verifyAi} AI 各 ${verifyGames} 局（${elapsed(t0)}）`);
  deckTable(verified, (r) => {
    const g = greedyRate.get(key(r.deck));
    return controls.some((c) => key(c) === key(r.deck)) ? '對照組' : g !== undefined ? `貪心 ${pct(g)}` : '';
  });
  errorReport(verified.flatMap((r) => r.errors));
  say('\n誤差範圍重疊的陣容分不出高下；需要時用 eval 加大局數再比。');
}

async function evaluate() {
  const decks = optAll('deck').map(parseDeck);
  if (!decks.length) fail('eval 至少要一個 --deck id1,id2,...');
  const games = intOpt('games', 300);
  const ai = aiOpt('ai', 'hard');
  const t0 = performance.now();
  const results = await evalDecks(decks, games, ai, 4);
  say(`# 陣容比較｜${ai} AI｜Lv${level}｜每副 ${games} 局｜種子 ${seed}｜${elapsed(t0)}`);
  deckTable(results);
  errorReport(results.flatMap((r) => r.errors));
}

const command = args[0];
if (command === 'search') await search();
else if (command === 'eval') await evaluate();
else fail('用法：npm run sim:deck -- search --faction wei ｜ npm run sim:deck -- eval --deck id,id,... [--deck ...]（完整說明見 scripts/deck-sim.ts 開頭）');

const out = opt('out');
if (out) writeFileSync(out, lines.join('\n') + '\n');

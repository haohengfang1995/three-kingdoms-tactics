/**
 * 平衡模擬報表：npm run sim -- [--games 30000] [--level 5] [--rule hand|board|second-short|first-ties|first-card|all] [--seed 1]
 * 規則說明見 src/engine/sim.ts。--rule all 會依序跑每種計分規則，最後列出比較表。
 * 只跑一種規則時，另外列出搭配加成最明顯的組合、偏弱武將的最佳搭檔，以及偏弱又沒有好搭檔的武將。
 */
import { CARD_MAP, FACTION_NAME } from '../src/engine/cards';
import { orphans, SCORE_RULES, simulate, synergies, type ScoreRule, type SimResult, type Synergy, type Tally } from '../src/engine/sim';

const args = process.argv.slice(2);
const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
/** 讀取整數參數，超出範圍或不是整數就停下並說明 */
const intOpt = (name: string, fallback: string, min: number, max = Number.MAX_SAFE_INTEGER) => {
  const v = Number(opt(name, fallback));
  if (!Number.isInteger(v) || v < min || v > max) fail(`--${name} 必須是 ${min}${max === Number.MAX_SAFE_INTEGER ? ' 以上' : `～${max} 之間`}的整數，收到：${opt(name, fallback)}`);
  return v;
};
const games = intOpt('games', '30000', 1);
const level = intOpt('level', '5', 1, 5);
const seed = intOpt('seed', '1', 0);
const ruleArg = opt('rule', 'hand');
const rules = (ruleArg === 'all' ? Object.keys(SCORE_RULES) : [ruleArg]) as ScoreRule[];
for (const r of rules) if (!(r in SCORE_RULES)) fail(`未知的規則：${r}（可用：${Object.keys(SCORE_RULES).join('、')}、all）`);

const pct = (t: Tally) => (t.wins / t.games) * 100;
const ci = (t: Tally) => 196 * Math.sqrt((t.wins / t.games) * (1 - t.wins / t.games) / t.games);
/** 依 95% 信賴區間分級：S 明顯過強（下限 > 55%）、A 偏強、B 平衡、C 偏弱、D 明顯過弱（上限 < 45%） */
function tier(t: Tally): string {
  const p = pct(t), e = ci(t);
  return p - e > 55 ? 'S' : p - e > 50 ? 'A' : p + e < 45 ? 'D' : p + e < 50 ? 'C' : 'B';
}
const FACTION: Record<string, string> = { ...FACTION_NAME };
const bonusName = (k: string) => (k === 'none' ? '沒有加成' : `${FACTION[k.split('-')[0]]}・${k.endsWith('opening') ? '開局' : '終盤'}`);

interface Summary { rule: ScoreRule; first: number; spread: number; best: string; worst: string; s: number; d: number; shu: number; qun: number }

function report(r: SimResult): Summary {
  const gens = Object.entries(r.generals).map(([id, t]) => ({ name: CARD_MAP[id].name, t, p: pct(t) })).sort((a, b) => b.p - a.p);
  const mean = gens.reduce((a, g) => a + g.p, 0) / gens.length;
  const spread = Math.sqrt(gens.reduce((a, g) => a + (g.p - mean) ** 2, 0) / gens.length);
  const tiers: Record<string, string[]> = { S: [], A: [], B: [], C: [], D: [] };
  for (const g of gens) tiers[tier(g.t)].push(`${g.name} ${g.p.toFixed(0)}%`);
  const fmt = (t: Tally | undefined) => (t ? `${pct(t).toFixed(1)}%（${t.games} 局）` : '—');
  console.log(`\n## ${SCORE_RULES[r.options.rule]}｜Lv${r.options.level}｜${r.first.games} 局${r.errors.length ? `｜⚠ ${r.errors.length} 局出錯` : ''}\n`);
  console.log(`- 先攻勝率：${pct(r.first).toFixed(1)}%`);
  console.log(`- 武將勝率的標準差：${spread.toFixed(2)} 個百分點（越小越平衡）`);
  for (const k of ['S', 'A', 'B', 'C', 'D']) console.log(`- ${k}（${tiers[k].length}）：${tiers[k].join('、') || '—'}`);
  console.log(`- 陣營平均：${['wei', 'shu', 'wu', 'qun'].map((f) => `${FACTION[f]} ${pct(r.factions[f]).toFixed(1)}%`).join('、')}`);
  const bonuses = Object.entries(r.bonuses).sort((a, b) => b[1].games - a[1].games);
  console.log(`- 陣營加成：${bonuses.map(([k, t]) => `${bonusName(k)} ${fmt(t)}`).join('、')}`);
  for (const e of r.errors.slice(0, 5)) console.log(`  ⚠ ${e.error}｜${e.deck0.join(',')} vs ${e.deck1.join(',')}｜seed ${e.seed}`);
  return {
    rule: r.options.rule, first: pct(r.first), spread,
    best: `${gens[0].name} ${gens[0].p.toFixed(0)}%`, worst: `${gens.at(-1)!.name} ${gens.at(-1)!.p.toFixed(0)}%`,
    s: tiers.S.length, d: tiers.D.length,
    shu: r.bonuses['shu-opening'] ? pct(r.bonuses['shu-opening']) : NaN, qun: pct(r.factions.qun),
  };
}

const MIN_Z = 3;
const nameOf = (id: string) => CARD_MAP[id].name;
const fmtSyn = (s: Synergy) => `${nameOf(s.a)}＋${nameOf(s.b)}：同隊 ${s.rate.toFixed(1)}%，預期 ${s.expected.toFixed(1)}%，${s.bonus >= 0 ? '+' : ''}${s.bonus.toFixed(1)}（z ${s.z.toFixed(1)}，${s.games} 局）`;

/** 搭配分析：兩名武將同隊時是否比各自的單獨勝率加總更強 */
function synergyReport(r: SimResult) {
  const list = synergies(r);
  console.log(`\n### 搭配加成最明顯的組合（z ≥ ${MIN_Z}；z 越大越不像運氣）\n`);
  const top = list.filter((s) => s.z >= MIN_Z).slice(0, 20);
  for (const s of top) console.log(`- ${fmtSyn(s)}`);
  if (!top.length) console.log('- 沒有組合達到門檻，可以加大 --games 再跑');

  const lonely = new Set(orphans(r, MIN_Z).map((o) => o.id));
  const weak = Object.entries(r.generals)
    .filter(([, t]) => tier(t) === 'C' || tier(t) === 'D')
    .sort((a, b) => pct(a[1]) - pct(b[1]));
  console.log('\n### 偏弱武將的最佳搭檔\n');
  for (const [id, t] of weak) {
    const best = list.find((s) => s.a === id || s.b === id);
    const tag = lonely.has(id) ? '⚠ 沒有好搭檔' : '有好搭檔';
    console.log(`- ${nameOf(id)}（單獨 ${pct(t).toFixed(1)}%）${tag}${best ? `｜${fmtSyn(best)}` : ''}`);
  }
  if (!weak.length) console.log('- 沒有明顯偏弱的武將');
  console.log(`\n偏弱又沒有好搭檔（共 ${lonely.size} 名）：${[...lonely].map(nameOf).join('、') || '—'}`);
}

const summaries: Summary[] = [];
for (const rule of rules) {
  const t0 = performance.now();
  const result = simulate({ games, level, rule, seed });
  summaries.push(report(result));
  if (rules.length === 1) synergyReport(result);
  console.log(`- 耗時 ${((performance.now() - t0) / 1000).toFixed(0)} 秒`);
}
if (summaries.length > 1) {
  console.log('\n## 比較\n');
  console.log('| 規則 | 先攻勝率 | 武將標準差 | S 級 | D 級 | 最強 | 最弱 | 蜀・開局 | 群平均 |');
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const s of summaries) console.log(`| ${SCORE_RULES[s.rule]} | ${s.first.toFixed(1)}% | ${s.spread.toFixed(2)} | ${s.s} | ${s.d} | ${s.best} | ${s.worst} | ${s.shu.toFixed(1)}% | ${s.qun.toFixed(1)}% |`);
}

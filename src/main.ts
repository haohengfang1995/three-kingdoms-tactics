import './style.css';
import { CARDS, CARD_MAP, FACTION_NAME, PLAYER_NPCS, SOLDIER } from './engine/cards';
import { opposite, other } from './engine/board';
import { applyMove, baseStats, boardStat, createGame, openingBonusNotes, DECK_SIZE, handStat, legalCells, score, SIDES, viewFor } from './engine/engine';
import { isImplemented } from './engine/skills';
import { chooseMove, type Difficulty } from './engine/ai';
import type { CardDef, CardInstance, DeckEntry, Faction, FlipCompare, GameEvent, GameState, Player, Stats, Status } from './engine/types';
import { BONUS_MIN, BONUS_TEXT, bonusTitle, DRAW_FALLBACK_TEXT, factionBonus } from './engine/factions';
import { activeDeck, deckEntries, deckProblem, fillWithSoldiers, LocalProfileStore } from './profile/profile';
import { CARD_ART, PORTRAITS } from './ui/portraits';
import { applyBreakthrough, BREAKTHROUGH_COST, breakthroughProblem, buyBreakthrough, canClaimDaily, claimDaily, DAILY_GOLD, TUNE_RANGE, tuneInfo, upgradeCard, upgradeCost } from './profile/economy';
import { CHAPTERS, clearStage, deckLabel, entryOf, isCleared, isUnlocked, nextStage, STAGE_MAP, STAGES, type ClearResult, type Stage } from './profile/stages';
import { levelArtOf, levelOf, MAX_LEVEL, type LevelSkill } from './engine/levels';
import { DuelClient } from './duel/client';
import { skillCategories } from './engine/skill-categories';
import { categoryTags, openHelp } from './ui/help';
import { duelDeckProblem, DUEL_LEVEL, NAME_MAX, type EndReason, type ServerMsg } from './duel/protocol';

/** 畫面上的「我方」與「對手」：對電腦時固定是 0 和 1，好友對戰時依伺服器分配的座位 */
let me: Player = 0;
let foe: Player = 1;

const app = document.getElementById('app')!;

/** 這張牌的全身卡圖：高等級有專屬卡圖時用高等級的 */
const artOf = (card: CardInstance) => (card.level > 1 ? levelArtOf(card.defId, card.level)?.cardArt : undefined) ?? CARD_ART[card.defId];

/**
 * 手牌、牌組、列表用的小圖：依序找高等級頭像、基本頭像；都沒有時從卡圖裁出頭部（crop）。
 * NPC 與工事沒有頭像，直接縮小顯示整張卡圖（whole）。
 */
function headOf(card: CardInstance): { src?: string; cls: string } {
  const def = CARD_MAP[card.defId];
  if (def.npc || def.structure) return { src: CARD_ART[def.id], cls: ' full-body' };
  const lv = card.level > 1 ? levelArtOf(def.id, card.level) : null;
  if (lv?.portrait) return { src: lv.portrait, cls: '' };
  if (lv?.cardArt) return { src: lv.cardArt, cls: ' crop' };
  if (PORTRAITS[def.id]) return { src: PORTRAITS[def.id], cls: '' };
  return { src: CARD_ART[def.id], cls: ' crop' };
}

// ───────── 共用：卡片 HTML ─────────
const STATUS_LABEL: Record<Status['kind'], [string, string]> = {
  muliao: ['僚', '幕僚：有相鄰友軍時，擋下一次進攻造成的翻面，擋完就消失'],
  mulian: ['簾', '幕簾：有相鄰友軍時，擋下進攻造成的翻面，次數不限'],
  jushou: ['守', '據守：到期前不會被進攻翻面'],
  hongyan: ['紅', '紅顏：擋下進攻造成的翻面，次數用完就消失'],
  jinshui: ['水', '浸水：技能失效，身上的幕僚、幕簾、據守、紅顏也擋不住翻面'],
  yeyan: ['炎', '業炎：四邊各扣點，持有者每個回合開始時回復 1 點'],
  chain: ['鎖', '連鎖：被翻面後，替新的持有者進攻一次，然後消失'],
  silence: ['封', '技能失效（鎖定技仍有效），被翻面也不會解除'],
  noattack: ['止', '本回合不能進攻'],
  fangshu: ['術', '方術：抵消接下來的扣點'],
  buff: ['增', '暫時加點：四邊各加點，到期移除'],
  huwei: ['衛', '護衛：相鄰友軍被翻面時，進攻那張牌一次嘗試翻回來，用一次就消失'],
  hujia: ['駕', '護駕：相鄰友軍被翻面時，進攻那張牌一次嘗試翻回來，每回合一次'],
};
/** 狀態說明；業炎、紅顏、方術、暫時加點附上目前的數值 */
const STATUS_AMOUNT: Partial<Record<Status['kind'], string>> = { yeyan: '四邊各 −', hongyan: '剩 ', fangshu: '剩 ', buff: '四邊各 +' };
const STATUS_UNIT: Partial<Record<Status['kind'], string>> = { hongyan: ' 次', fangshu: ' 次' };
const statusText = (st: Status) => `${STATUS_LABEL[st.kind][1]}${STATUS_AMOUNT[st.kind] ? `（${STATUS_AMOUNT[st.kind]}${st.n}${STATUS_UNIT[st.kind] ?? ''}）` : ''}`;

function cardHtml(card: CardInstance, values: number[], extraClass = '', cardArt?: string, compareTo?: readonly number[], portraitOverride?: string): string {
  const def = CARD_MAP[card.defId];
  const base = compareTo ?? baseStats(card);
  const v = SIDES.map((sd) => {
    const d = values[sd] - base[sd];
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
    return `<span class="v v${sd} ${cls}">${values[sd] === 10 ? 'A' : values[sd]}</span>`;
  }).join('');
  return `<div class="card owner-${card.owner === me ? 0 : 1} ${def.structure ? 'structure' : `fac-${def.faction}`} ${extraClass}" data-uid="${card.uid}">
    ${v}
    ${portraitHtml(card, def.name, cardArt, portraitOverride)}
    <div class="name">${def.name}${card.token ? '（分身）' : ''}</div>
    <div class="seal">${def.structure ? '械' : FACTION_NAME[def.faction]}</div>
    ${card.level > 1 ? `<div class="lv-badge">Lv${card.level}</div>` : ''}
    ${card.statuses.length ? `<div class="statuses">${card.statuses.map((st) => `<span title="${esc(statusText(st))}">${STATUS_LABEL[st.kind][0]}</span>`).join('')}</div>` : ''}
  </div>`;
}

function portraitHtml(card: CardInstance, name: string, cardArt?: string, portraitOverride?: string): string {
  const { src, cls } = cardArt ? { src: cardArt, cls: ' full-body' } : portraitOverride ? { src: portraitOverride, cls: '' } : headOf(card);
  return `<div class="portrait${cls}">${src ? `<img src="${src}" alt="" loading="lazy" onerror="this.remove()" />` : ''}<span>${name[0]}</span></div>`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ───────── 個人檔案與模式 ─────────
/**
 * stage：關卡模式，依序挑戰 1-1～6-9，首次破關有獎勵。
 * practice：練習模式，只能用自己擁有的武將與士兵，沒有獎勵。
 * dev：開發者模式（只在 npm run dev 時出現），可用全部武將並自由設定等級，方便測試高等級技能。
 * duel：好友對戰（見 docs/friend-duel.md），全部武將一律 Lv5，與個人檔案隔離，對手是同一個 Wi-Fi 下的真人。
 */
type Mode = 'stage' | 'practice' | 'dev' | 'duel';
const MODE_LABEL: Record<Mode, string> = { stage: '關卡', practice: '練習', dev: '開發者', duel: '好友對戰' };
const DEV = import.meta.env.DEV;
const store = new LocalProfileStore();
let profile = store.load();
/** 網址帶著好友對戰房號（#/duel/房號）時，直接切到好友對戰並準備加入 */
let duelJoinCode = location.hash.match(/^#\/duel\/([A-Za-z0-9]{6})$/)?.[1]?.toUpperCase() ?? null;
let mode: Mode = duelJoinCode ? 'duel' : ((m) => (m === 'practice' || m === 'duel' || (DEV && m === 'dev') ? m : 'stage'))(localGet('mode'));
/** 用全部武將的模式（開發者、好友對戰） */
const allCardsMode = () => mode === 'dev' || mode === 'duel';
/** 關卡模式選中的關卡：預設為下一個該打的關卡 */
let stageId = nextStage(profile)?.id ?? STAGES[STAGES.length - 1].id;
/** 開發者模式的全體等級：雙方武將都用這個等級；個別武將可在詳情中另外指定（devLevels） */
let devLevel = Math.min(5, Math.max(1, Number(localGet('devLevel')) || 1));
let devLevels: Record<string, number> = loadJson('devLevels', {});

// ───────── 選牌畫面 ─────────
let chosen: string[] = loadDeck();
let difficulty: Difficulty = (localGet('difficulty') as Difficulty) || 'normal';

function loadJson<T>(k: string, fallback: T): T {
  try {
    return (JSON.parse(localGet(k) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

/** 這名武將在目前模式下的等級與突破調整 */
function levelFor(id: string): number {
  if (CARD_MAP[id]?.npc) return 1;
  if (mode === 'duel') return DUEL_LEVEL;
  return mode === 'dev' ? devLevels[id] ?? devLevel : profile.collection[id]?.level ?? 1;
}
function tuneFor(id: string): Stats | undefined {
  return allCardsMode() ? undefined : profile.collection[id]?.tune;
}
/** 列表中可選的武將：關卡與練習模式只有擁有的 */
const rosterCards = () => (allCardsMode() ? CARDS : CARDS.filter((c) => profile.collection[c.id]));

function saveDeck() {
  if (mode === 'duel') {
    localSet('duelDeck', JSON.stringify(chosen));
    // 準備後改了牌組就取消準備，要重新按準備才會用新牌組
    if (duelReady()) duel?.client.send({ t: 'unready' });
    return;
  }
  if (mode === 'dev') {
    localSet('devDeck', JSON.stringify(chosen));
    return;
  }
  activeDeck(profile).cards = [...chosen];
  store.save(profile);
}

function battleDeck(): DeckEntry[] {
  return mode === 'dev'
    ? chosen.map((id) => (id === SOLDIER ? id : { id, level: levelFor(id) }))
    : deckEntries(profile, chosen);
}

function switchMode(m: Mode) {
  if (mode === 'duel' && m !== 'duel') leaveDuel();
  mode = m;
  localSet('mode', m);
  chosen = loadDeck();
  rosterOpen = chosen.length < DECK_SIZE;
}

function localGet(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function localSet(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch { /* ignore */ }
}
function loadDeck(): string[] {
  if (mode === 'duel') {
    const d = loadJson<unknown>('duelDeck', []);
    return Array.isArray(d) ? [...new Set(d.filter((id) => CARDS.some((c) => c.id === id)))].slice(0, DECK_SIZE) : [];
  }
  if (mode !== 'dev') return [...activeDeck(profile).cards];
  const d = ((x) => (Array.isArray(x) ? x.map((id) => (id === 'jianu' ? SOLDIER : id)) : x))(loadJson<unknown>('devDeck', []));
  if (Array.isArray(d) && d.every((id) => id === SOLDIER || CARDS.some((c) => c.id === id))) return d.slice(0, DECK_SIZE);
  return [];
}
/** 電腦的陣容隨機抽 8 名，不重複；開發者模式下用全體等級 */
const randomDeck = (): DeckEntry[] =>
  [...CARDS].sort(() => Math.random() - 0.5).slice(0, DECK_SIZE).map((c) => (mode === 'dev' ? { id: c.id, level: devLevel } : c.id));

type FactionFilter = Faction | 'all';
let rosterOpen = chosen.length < DECK_SIZE;
let factionFilter: FactionFilter = 'all';

/** 畫面用的假卡：帶上目前模式下的等級與突破調整 */
function fakeCard(id: string, level = levelFor(id)): CardInstance {
  const card: CardInstance = { uid: 0, defId: id, level, owner: me, origin: me, mods: [0, 0, 0, 0], placedAt: -1, flipped: 0, marks: {}, statuses: [] };
  const tune = tuneFor(id);
  if (tune?.some((v) => v)) card.tune = tune;
  return card;
}

/** 技能的簡短說明：類型、名稱、未實作標示與效果 */
function skillLine(k: LevelSkill): string {
  const todo = isImplemented(k.id) ? '' : '<span class="tag todo">未實作</span>';
  return `${categoryTags(skillCategories(k.id))}<b>【${esc(k.name)}】</b>${todo}${esc(k.desc)}`;
}

function skillsSummary(id: string, level = 1): string {
  const skills = levelOf(id, level)?.skills ?? [];
  return skills.length ? skills.map((k) => `<div>${skillLine(k)}</div>`).join('') : '<div class="muted">無技能（白板）</div>';
}
const SIDE_LABEL = ['上', '右', '下', '左'];

function rosterRow(def: CardDef): string {
  const npc = !!def.npc;
  const on = !npc && chosen.includes(def.id);
  const full = !on && chosen.length >= DECK_SIZE;
  const card = fakeCard(def.id);
  const shown = baseStats(card);
  const stats = shown.map((v, i) => `<span>${SIDE_LABEL[i]}<b>${v === 10 ? 'A' : v}</b></span>`).join('');
  const total = shown.reduce((x, y) => x + y, 0);
  const count = npc ? chosen.filter((x) => x === def.id).length : 0;
  return `<div class="pick ${on ? 'on' : ''}">
    <button class="pick-open" ${npc ? '' : `data-open="${def.id}"`} aria-label="查看 ${def.name} 詳情">
      ${cardHtml(card, shown)}
      <div class="pick-text">
        <div class="pick-head"><b class="pick-name">${def.name}</b><span class="fac fac-${def.faction}">${FACTION_NAME[def.faction]}</span>${npc ? '' : `<span class="lv-tag">Lv${card.level}</span><span class="pick-more">詳情 ›</span>`}</div>
        <div class="pick-stats">${stats}<span class="sum">總和 ${total}</span></div>
        ${npc ? `<div class="muted">補位用的 NPC，沒有技能，可放多張${count ? `（已放 ${count} 張）` : ''}</div>` : skillsSummary(def.id, card.level)}
      </div>
    </button>
    <button class="pick-add ${on ? 'on' : ''}" data-id="${def.id}" ${full ? 'disabled' : ''} aria-pressed="${on}" title="${on ? '移出陣容' : full ? '陣容已滿' : '加入陣容'}">${on ? '✓' : '＋'}</button>
  </div>`;
}

// ───────── 武將詳情（等級瀏覽） ─────────
let detailId: string | null = null;
let detailLevel = 1;
/** 詳情中升級／突破的結果訊息 */
let detailMsg = '';

const sum = (xs: readonly number[]) => xs.reduce((x, y) => x + y, 0);
const fmt = (v: number) => (v === 10 ? 'A' : String(v));

function detailHtml(id: string): string {
  const def = CARD_MAP[id];
  const lv = detailLevel;
  const data = levelOf(id, lv);
  const prev = lv > 1 ? levelOf(id, lv - 1) : null;
  const on = chosen.includes(id);
  const full = !on && chosen.length >= DECK_SIZE;

  const dots = Array.from({ length: MAX_LEVEL }, (_, i) => {
    const l = i + 1;
    const set = !!levelOf(id, l);
    return `<button class="lv-dot ${l === lv ? 'on' : ''} ${set ? '' : 'unset'}" data-lv="${l}" aria-label="Lv${l}">Lv${l}</button>`;
  }).join('');

  let body: string;
  if (!data) {
    body = `<div class="detail-card"><div class="card-placeholder">Lv${lv}<br />尚未設定</div></div>
      <div class="detail-info"><p class="unset-note">這個等級的數值與技能還沒填寫（src/engine/levels.ts）。</p></div>`;
  } else {
    const art = levelArtOf(id, lv);
    const card = art
      ? cardHtml(fakeCard(id), data.stats, 'big', art.cardArt, prev?.stats ?? data.stats, art.portrait)
      : cardHtml(fakeCard(id), data.stats, 'big', CARD_ART[id], prev?.stats ?? data.stats);
    const statRow = data.stats.map((v, i) => {
      const d = prev ? v - prev.stats[i] : 0;
      const delta = d > 0 ? `<i class="up">▲${d}</i>` : d < 0 ? `<i class="down">▼${-d}</i>` : '';
      return `<span>${SIDE_LABEL[i]}<b>${fmt(v)}</b>${delta}</span>`;
    }).join('');
    const prevNames = new Set(prev?.skills.map((k) => k.name) ?? []);
    const skills = data.skills.length
      ? data.skills.map((k) => {
          const tag = k.upgraded ? '<span class="tag up">強化</span>' : prev && !prevNames.has(k.name) ? '<span class="tag new">NEW</span>' : '';
          const todo = isImplemented(k.id) ? '' : '<span class="tag todo">對戰未實作</span>';
          return `<li>${categoryTags(skillCategories(k.id))}<b>【${esc(k.name)}】</b>${tag}${todo}<div>${esc(k.desc)}</div></li>`;
        }).join('')
      : '<li class="muted">無技能</li>';
    body = `<div class="detail-card">${card}</div>
      <div class="detail-info">
        <div class="pick-stats detail-stats">${statRow}<span class="sum">總和 ${sum(data.stats)}</span></div>
        <ul class="skill-list">${skills}</ul>
      </div>`;
  }

  const table = Array.from({ length: MAX_LEVEL }, (_, i) => {
    const l = i + 1;
    const d = levelOf(id, l);
    const cells = d ? d.stats.map((v) => `<td>${fmt(v)}</td>`).join('') + `<td>${sum(d.stats)}</td><td>${d.skills.length}</td>` : '<td colspan="6" class="muted">尚未設定</td>';
    return `<tr class="${l === lv ? 'on' : ''}" data-lv="${l}"><th>Lv${l}</th>${cells}</tr>`;
  }).join('');

  return `<div class="overlay detail-overlay" id="detail-overlay">
    <div class="detail" role="dialog" aria-modal="true" aria-label="${def.name} 詳情">
      <div class="detail-top">
        <div><b class="pick-name">${def.name}</b> <span class="fac fac-${def.faction}">${FACTION_NAME[def.faction]}</span></div>
        <button class="ghost small" id="detail-close" aria-label="關閉">✕</button>
      </div>
      <div class="lv-nav">
        <button class="lv-arrow" id="lv-prev" ${lv <= 1 ? 'disabled' : ''} aria-label="上一級">‹</button>
        <div class="lv-dots">${dots}</div>
        <button class="lv-arrow" id="lv-next" ${lv >= MAX_LEVEL ? 'disabled' : ''} aria-label="下一級">›</button>
      </div>
      <div class="detail-body" id="detail-body">${body}</div>
      <div class="lv-table-wrap"><table class="lv-table">
        <thead><tr><th></th><th>上</th><th>右</th><th>下</th><th>左</th><th>總和</th><th>技能</th></tr></thead>
        <tbody>${table}</tbody>
      </table></div>
      <p class="battle-note">${mode === 'duel' ? `好友對戰：一律使用 Lv${DUEL_LEVEL}。` : mode === 'dev' ? `開發者模式：對戰使用 Lv${levelFor(id)}。` : `你的${def.name}目前是 Lv${levelFor(id)}，對戰使用這個等級。`}</p>
      ${growthHtml(id)}
      ${mode === 'dev' ? `<button class="ghost detail-pick" id="detail-setlv" ${levelFor(id) === lv ? 'disabled' : ''}>對戰改用 Lv${lv}</button>` : ''}
      <button class="primary detail-pick" id="detail-pick" data-id="${id}" ${full ? 'disabled' : ''}>${on ? '移出陣容' : full ? '陣容已滿' : '加入陣容'}</button>
    </div>
  </div>`;
}

/** 詳情下方的養成區：升級，Lv5 時改為突破。開發者模式與沒有擁有的武將不顯示 */
function growthHtml(id: string): string {
  const owned = profile.collection[id];
  if (allCardsMode() || !owned) return '';
  const msg = detailMsg ? `<p class="growth-msg">${esc(detailMsg)}</p>` : '';
  const info = tuneInfo(profile, id);
  if (!info) {
    const cost = upgradeCost(profile, id);
    if (cost === null) return '';
    const lack = profile.gold < cost;
    return `<div class="growth">
      ${msg}
      <button class="primary detail-pick" id="upgrade" ${lack ? 'disabled' : ''}>升級到 Lv${owned.level + 1}（${cost} 金幣）</button>
      <p class="battle-note">持有金幣 ${profile.gold}${lack ? `，還差 ${cost - profile.gold}` : ''}</p>
    </div>`;
  }
  const n = profile.inventory.breakthrough;
  const sides = info.current.map((v, i) => {
    const problem = breakthroughProblem(profile, id, i);
    const d = v - info.base[i];
    const delta = d > 0 ? `<i class="up">+${d}</i>` : d < 0 ? `<i class="down">−${-d}</i>` : '';
    return `<div class="tune-side">
      <span class="tune-label">${SIDE_LABEL[i]}</span><b>${fmt(v)}</b>${delta}
      <small>${fmt(info.min[i])}～${fmt(info.max[i])}</small>
      <button class="ghost small" data-tune="${i}" ${problem ? `disabled title="${problem}"` : ''}>＋1</button>
    </div>`;
  }).join('');
  return `<div class="growth">
    <h4>突破 <small>持有道具 ${n} 個 · 金幣 ${profile.gold}</small></h4>
    <p class="battle-note">選一邊加 1，其他三邊中還沒到下限的隨機一邊扣 1，四邊總和不變。每邊可調整到 Lv5 基礎值 ±${TUNE_RANGE}（限 1～10）。</p>
    <div class="tune-grid">${sides}</div>
    ${msg}
    <button class="ghost detail-pick" id="buy-bt" ${profile.gold < BREAKTHROUGH_COST ? 'disabled' : ''}>購買突破道具（${BREAKTHROUGH_COST} 金幣）</button>
  </div>`;
}

function setDetailLevel(l: number) {
  if (!detailId) return;
  detailLevel = Math.max(1, Math.min(MAX_LEVEL, l));
  renderMenu();
}

window.addEventListener('keydown', (e) => {
  if (!detailId) return;
  if (e.key === 'ArrowLeft') setDetailLevel(detailLevel - 1);
  else if (e.key === 'ArrowRight') setDetailLevel(detailLevel + 1);
  else if (e.key === 'Escape') { detailId = null; renderMenu(); }
});

function toggleChosen(id: string) {
  // 士兵每按一次就多放一張；其他武將切換加入或移出
  if (id !== SOLDIER && chosen.includes(id)) chosen = chosen.filter((x) => x !== id);
  else if (chosen.length < DECK_SIZE) chosen = [...chosen, id];
  else return;
  saveDeck();
}

const DIFF_LABEL: Record<Difficulty, string> = { easy: '簡單', normal: '普通', hard: '困難' };

/** 關卡選擇：各章 9 關，破過的打勾、還沒解鎖的鎖住；下方是選中關卡的說明 */
function stagePanel(): string {
  const s = STAGE_MAP[stageId];
  const ch = CHAPTERS[s.chapter - 1];
  const chapters = CHAPTERS.map((c) => {
    const stages = STAGES.filter((x) => x.chapter === c.no);
    if (!isUnlocked(profile, stages[0].id)) return `<div class="chapter locked"><span class="ch-name">第 ${c.no} 章　${c.title}</span><span class="ch-lock">未解鎖</span></div>`;
    const btns = stages.map((x) => {
      const cls = [x.id === stageId ? 'on' : '', isCleared(profile, x.id) ? 'cleared' : '', x.card ? 'gift' : ''].join(' ');
      return `<button data-stage="${x.id}" class="${cls}" ${isUnlocked(profile, x.id) ? '' : 'disabled'} title="${x.id}">${x.no}</button>`;
    }).join('');
    return `<div class="chapter"><span class="ch-name">第 ${c.no} 章　${c.title}</span><div class="ch-stages">${btns}</div></div>`;
  }).join('');
  const cleared = isCleared(profile, s.id);
  const reward = `金幣 ${s.gold}${s.card ? `、武將「${CARD_MAP[s.card].name}」` : ''}`;
  return `<section class="stages">
      ${chapters}
      <div class="stage-info">
        <h3>${s.id}<small>${ch.title} · ${DIFF_LABEL[s.difficulty]}</small></h3>
        <p>${esc(s.tip ?? ch.intro)}</p>
        <p class="stage-meta">對手：${esc(deckLabel(s.deck))}</p>
        ${((b) => (b ? `<p class="stage-meta">對手的陣營加成【${bonusTitle(b)}】：${BONUS_TEXT[b.faction][b.tier]}</p>` : ''))(factionBonus(s.deck.map((e) => entryOf(e).id)))}
        <p class="stage-meta">首次破關：${cleared ? `<s>${reward}</s>（已領取）` : reward}</p>
      </div>
    </section>`;
}

/** 選將畫面的陣營加成提示：已觸發的效果，或還差幾名 */
function bonusLine(): string {
  const counts = new Map<Faction, number>();
  for (const id of chosen) {
    const def = CARD_MAP[id];
    if (!def.npc && def.faction !== 'none') counts.set(def.faction, (counts.get(def.faction) ?? 0) + 1);
  }
  const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['none', 0];
  const b = chosen.length === DECK_SIZE ? factionBonus(chosen) : null;
  if (b) {
    const extra = b.faction === 'shu' ? `<small>（${DRAW_FALLBACK_TEXT}）</small>` : '';
    const hint = b.tier === 'opening' ? `<small>8 名全${FACTION_NAME[b.faction]}會改成終盤加成</small>` : '';
    return `<p class="bonus-line on">陣營加成【${bonusTitle(b)}】${BONUS_TEXT[b.faction][b.tier]}${extra}${hint}</p>`;
  }
  if (top === 'none' || !n) return `<p class="bonus-line">陣營加成：牌組有 ${BONUS_MIN} 名以上同陣營武將時發動（士兵不算）</p>`;
  const need = Math.max(0, BONUS_MIN - n);
  return `<p class="bonus-line">陣營加成：${FACTION_NAME[top]} ${n} 名${need ? `，再 ${need} 名${FACTION_NAME[top]}將發動` : '，湊滿 8 張後發動'}</p>`;
}

function renderMenu() {
  const slots = Array.from({ length: DECK_SIZE }, (_, i) => {
    const id = chosen[i];
    if (!id) return `<div class="deck-slot empty">${i + 1}</div>`;
    const card = fakeCard(id);
    return `<button class="deck-slot" data-remove-index="${i}" title="移除 ${CARD_MAP[id].name}">${cardHtml(card, baseStats(card))}<span class="x">×</span></button>`;
  }).join('');

  const filters: [FactionFilter, string][] = [['all', '全部'], ['wei', '魏'], ['shu', '蜀'], ['wu', '吳'], ['qun', '群']];
  const owned = rosterCards();
  const list = [...owned.filter((d) => factionFilter === 'all' || d.faction === factionFilter), ...(mode === 'duel' ? [] : PLAYER_NPCS)].map(rosterRow).join('');
  const problem = chosen.length < DECK_SIZE
    ? `還差 ${DECK_SIZE - chosen.length} 名`
    : mode === 'duel' ? duelDeckProblem(chosen) : mode !== 'dev' ? deckProblem(profile, chosen) : null;
  const modeTabs = `<div class="seg mode-tabs">${(DEV ? ['stage', 'practice', 'dev', 'duel'] as Mode[] : ['stage', 'practice', 'duel'] as Mode[]).map((m) => `<button data-mode="${m}" class="${m === mode ? 'on' : ''}">${MODE_LABEL[m]}</button>`).join('')}</div>`;
  const stage = STAGE_MAP[stageId];
  const info = mode === 'duel' ? duelPanel() : mode !== 'dev'
    ? `<p class="profile-bar">${esc(profile.name)} · 金幣 <b>${profile.gold}</b> · 收藏 <b>${owned.length}</b> / ${CARDS.length}${canClaimDaily(profile) ? ` <button class="ghost small" id="daily">領取每日金幣 +${DAILY_GOLD}</button>` : ''}</p>`
    : `<div class="profile-bar dev-level">全體等級（雙方）：<span class="seg">${[1, 2, 3, 4, 5].map((l) => `<button data-devlv="${l}" class="${l === devLevel ? 'on' : ''}">Lv${l}</button>`).join('')}</span>
        ${Object.keys(devLevels).length ? `<small>另有 ${Object.keys(devLevels).length} 名武將個別指定等級，點等級按鈕會清除</small>` : ''}</div>`;

  screen = 'menu';
  app.innerHTML = `
    <div class="menu">
      <header class="title">
        <h1>九宮三國</h1>
        <p class="sub">暫定名稱 · 原型 v0.2</p>
        <button class="ghost small help-open" id="help-open">遊戲說明</button>
      </header>
      ${modeTabs}
      ${info}
      ${mode === 'stage' ? stagePanel() : mode === 'duel' ? '' : `<div class="toolbar">
        <div class="seg">
          ${(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => `<button data-diff="${d}" class="${d === difficulty ? 'on' : ''}">${{ easy: '簡單', normal: '普通', hard: '困難' }[d]}</button>`).join('')}
        </div>
      </div>`}
      <p class="count">我的陣容（<b>${chosen.length}</b> / ${DECK_SIZE}）${chosen.length ? '<span class="hint">點卡片可移除</span>' : ''}${chosen.length < DECK_SIZE && mode !== 'duel' ? '<button class="ghost small" id="fill-soldier">以士兵補滿</button>' : ''}</p>
      ${bonusLine()}
      <div class="deck">${slots}</div>
      <div class="roster ${rosterOpen ? 'open' : ''}">
        <button class="roster-toggle" id="roster-toggle" aria-expanded="${rosterOpen}">
          <span>${allCardsMode() ? '武將一覽' : '我的武將'} <small>（${owned.length} 名）</small></span><span class="caret">▾</span>
        </button>
        ${rosterOpen ? `
        <div class="roster-panel">
          <div class="seg filters">${filters.map(([f, label]) => `<button data-fac="${f}" class="${f === factionFilter ? 'on' : ''}">${label}</button>`).join('')}</div>
          <div class="pick-list">${list}</div>
        </div>` : ''}
      </div>
      ${detailId ? detailHtml(detailId) : ''}
      <div class="start-bar">
        ${mode === 'duel' ? duelStartButton(problem) : `<button class="primary" id="start" ${problem ? 'disabled' : ''}>${problem ?? (mode === 'stage' ? `挑戰 ${stage.id}` : '出陣')}</button>`}
      </div>
    </div>`;

  const rerender = () => {
    const y = window.scrollY;
    renderMenu();
    window.scrollTo(0, y);
  };

  app.querySelectorAll<HTMLButtonElement>('.pick-add').forEach((b) =>
    b.addEventListener('click', () => {
      toggleChosen(b.dataset.id!);
      rerender();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) =>
    b.addEventListener('click', () => {
      detailId = b.dataset.open!;
      detailLevel = levelFor(detailId);
      detailMsg = '';
      rerender();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      switchMode(b.dataset.mode as Mode);
      rerender();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-devlv]').forEach((b) =>
    b.addEventListener('click', () => {
      devLevel = Number(b.dataset.devlv);
      devLevels = {};
      localSet('devLevel', String(devLevel));
      localSet('devLevels', '{}');
      rerender();
    }),
  );
  app.querySelector('#daily')?.addEventListener('click', () => {
    claimDaily(profile);
    store.save(profile);
    rerender();
  });
  app.querySelector('#fill-soldier')?.addEventListener('click', () => {
    chosen = fillWithSoldiers(chosen);
    saveDeck();
    rerender();
  });
  if (detailId) bindDetail(rerender);
  app.querySelectorAll<HTMLButtonElement>('[data-remove-index]').forEach((b) =>
    b.addEventListener('click', () => {
      chosen = chosen.filter((_, i) => i !== Number(b.dataset.removeIndex));
      saveDeck();
      rerender();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-fac]').forEach((b) =>
    b.addEventListener('click', () => {
      factionFilter = b.dataset.fac as FactionFilter;
      rerender();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) =>
    b.addEventListener('click', () => {
      difficulty = b.dataset.diff as Difficulty;
      localSet('difficulty', difficulty);
      rerender();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-stage]').forEach((b) =>
    b.addEventListener('click', () => {
      stageId = b.dataset.stage!;
      rerender();
    }),
  );
  app.querySelector('#roster-toggle')!.addEventListener('click', () => {
    rosterOpen = !rosterOpen;
    rerender();
  });
  app.querySelector('#start')?.addEventListener('click', () => {
    saveDeck();
    startGame();
  });
  if (mode === 'duel') bindDuelPanel(rerender);
  app.querySelector('#help-open')!.addEventListener('click', () => showHelp());
}

/** 打開遊戲說明；規則會依目前模式（好友對戰）調整 */
function showHelp() {
  openHelp({ duel: mode === 'duel', duelLevel: DUEL_LEVEL, statuses: Object.values(STATUS_LABEL) });
}

function bindDetail(rerender: () => void) {
  const overlay = app.querySelector<HTMLElement>('#detail-overlay')!;
  const close = () => { detailId = null; rerender(); };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  app.querySelector('#detail-close')!.addEventListener('click', close);
  app.querySelector('#lv-prev')!.addEventListener('click', () => setDetailLevel(detailLevel - 1));
  app.querySelector('#lv-next')!.addEventListener('click', () => setDetailLevel(detailLevel + 1));
  overlay.querySelectorAll<HTMLElement>('[data-lv]').forEach((el) =>
    el.addEventListener('click', () => setDetailLevel(Number(el.dataset.lv))),
  );
  app.querySelector('#detail-setlv')?.addEventListener('click', () => {
    devLevels = { ...devLevels, [detailId!]: detailLevel };
    localSet('devLevels', JSON.stringify(devLevels));
    rerender();
  });
  app.querySelector('#detail-pick')!.addEventListener('click', () => {
    toggleChosen(detailId!);
    rerender();
  });
  app.querySelector('#upgrade')?.addEventListener('click', () => {
    const r = upgradeCard(profile, detailId!);
    if ('error' in r) detailMsg = r.error;
    else {
      detailLevel = levelFor(detailId!);
      detailMsg = `升級到 Lv${detailLevel}，花費 ${r.cost} 金幣`;
      store.save(profile);
    }
    rerender();
  });
  app.querySelector('#buy-bt')?.addEventListener('click', () => {
    detailMsg = buyBreakthrough(profile) ? `買了 1 個突破道具，剩下 ${profile.gold} 金幣` : '金幣不足';
    store.save(profile);
    rerender();
  });
  app.querySelectorAll<HTMLButtonElement>('[data-tune]').forEach((b) =>
    b.addEventListener('click', () => {
      const side = Number(b.dataset.tune);
      const r = applyBreakthrough(profile, detailId!, side);
      if ('error' in r) detailMsg = r.error;
      else {
        detailMsg = `${SIDE_LABEL[side]} +1，${SIDE_LABEL[r.lowered]} −1`;
        store.save(profile);
      }
      rerender();
    }),
  );
  // 手機左右滑動切換等級
  const body = app.querySelector<HTMLElement>('#detail-body')!;
  let x0: number | null = null;
  body.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  body.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (dx > 40) setDetailLevel(detailLevel - 1);
    else if (dx < -40) setDetailLevel(detailLevel + 1);
  });
}

// ───────── 好友對戰：房間 ─────────
/** 目前顯示的畫面：伺服器訊息依此決定要重畫哪一個 */
let screen: 'menu' | 'game' = 'menu';
interface DuelSession {
  client: DuelClient;
  /** 伺服器所在電腦的區網位址（host:port），產生給朋友的連結用 */
  hosts: string[];
  room: Extract<ServerMsg, { t: 'room' }> | null;
  error: string;
}
let duel: DuelSession | null = null;
let duelName = localGet('duelName') ?? '';
/** 這局好友對戰的結束資訊；lost 表示和伺服器的連線中斷 */
let duelEnd: { winner: Player | null; reason: EndReason | 'lost' } | null = null;
let duelFoeName = '';

function ensureDuel(): DuelSession {
  duel ??= { client: new DuelClient(onDuelMessage, onDuelClose), hosts: [], room: null, error: '' };
  return duel;
}

const duelReady = () => !!duel?.room?.seats[duel.room.seat]?.ready;

function clearDuelHash() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

/** 離開房間並關閉連線（伺服器把斷線當成離開） */
function leaveDuel() {
  duel?.client.close();
  duel = null;
  duelJoinCode = null;
  duelEnd = null;
  clearDuelHash();
}

function refreshMenu() {
  const y = window.scrollY;
  renderMenu();
  window.scrollTo(0, y);
}

/** 給朋友的連結：自己用 localhost 開的時候換成區網位址，朋友才連得到 */
function duelLink(code: string): string {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const origin = local && duel?.hosts[0] ? `${location.protocol}//${duel.hosts[0]}` : location.origin;
  return `${origin}${location.pathname}#/duel/${code}`;
}

function duelPanel(): string {
  const d = duel;
  const err = d?.error ? `<p class="duel-error">${esc(d.error)}</p>` : '';
  const room = d?.room;
  if (!room) {
    const action = duelJoinCode
      ? `<button class="primary small" id="duel-join">加入房間 ${duelJoinCode}</button><button class="ghost small" id="duel-create">改為建立新房間</button>`
      : '<button class="primary small" id="duel-create">建立房間</button>';
    return `<section class="duel-panel">
      <div class="duel-row"><label>暱稱 <input id="duel-name" maxlength="${NAME_MAX}" value="${esc(duelName)}" placeholder="對手會看到這個名字" /></label>${action}</div>
      <p class="duel-note">建立房間後把連結傳給同一個 Wi-Fi 下的朋友。全部武將一律 Lv${DUEL_LEVEL}，不影響金幣、戰績與收藏。</p>
      ${err}
    </section>`;
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const seats = room.seats.map((st, i) => {
    if (!st) return '<li class="waiting">等待朋友加入…</li>';
    const you = i === room.seat ? '（你）' : '';
    return `<li><b>${esc(st.name)}</b>${you}<span class="ready ${st.ready ? 'on' : ''}">${st.ready ? '已準備' : '未準備'}</span></li>`;
  }).join('');
  return `<section class="duel-panel">
    <div class="duel-row">房號 <b class="duel-code">${room.code}</b>
      <input id="duel-link" readonly value="${esc(duelLink(room.code))}" />
      <button class="ghost small" id="duel-copy">複製連結</button>
      <button class="ghost small" id="duel-leave">離開房間</button>
    </div>
    ${local && !d.hosts.length ? '<p class="duel-error">找不到這台電腦的區網位址，朋友可能連不進來。請確認已連上 Wi-Fi。</p>' : ''}
    <ul class="duel-seats">${seats}</ul>
    <p class="duel-note">雙方都按「準備」後開打，先後攻隨機。準備後再改牌組會自動取消準備。</p>
    ${err}
  </section>`;
}

function duelStartButton(problem: string | null): string {
  if (!duel?.room) return '<button class="primary" disabled>先建立或加入房間</button>';
  if (duelReady()) return '<button class="ghost" id="duel-unready">取消準備（等待對方準備）</button>';
  return `<button class="primary" id="duel-ready" ${problem ? 'disabled' : ''}>${problem ?? '準備'}</button>`;
}

function bindDuelPanel(rerender: () => void) {
  const input = app.querySelector<HTMLInputElement>('#duel-name');
  input?.addEventListener('input', () => {
    duelName = input.value;
    localSet('duelName', duelName.trim());
  });
  const named = () => {
    if (duelName.trim()) return true;
    ensureDuel().error = '請先輸入暱稱';
    rerender();
    return false;
  };
  app.querySelector('#duel-create')?.addEventListener('click', () => {
    if (!named()) return;
    duelJoinCode = null;
    ensureDuel().client.send({ t: 'create', name: duelName });
  });
  app.querySelector('#duel-join')?.addEventListener('click', () => {
    if (!named() || !duelJoinCode) return;
    ensureDuel().client.send({ t: 'join', code: duelJoinCode, name: duelName });
  });
  app.querySelector('#duel-copy')?.addEventListener('click', (e) => {
    const link = app.querySelector<HTMLInputElement>('#duel-link')!;
    const btn = e.currentTarget as HTMLButtonElement;
    const done = () => { btn.textContent = '已複製'; };
    // 用區網 IP 開的 http 網頁沒有 clipboard API，改用選取後複製
    if (navigator.clipboard && window.isSecureContext) void navigator.clipboard.writeText(link.value).then(done);
    else {
      link.select();
      document.execCommand('copy');
      done();
    }
  });
  app.querySelector('#duel-leave')?.addEventListener('click', () => {
    leaveDuel();
    rerender();
  });
  app.querySelector('#duel-ready')?.addEventListener('click', () => {
    saveDeck();
    duel?.client.send({ t: 'ready', deck: chosen });
  });
  app.querySelector('#duel-unready')?.addEventListener('click', () => duel?.client.send({ t: 'unready' }));
}

function onDuelMessage(msg: ServerMsg) {
  const d = duel;
  if (!d) return;
  switch (msg.t) {
    case 'hello':
      d.hosts = msg.hosts;
      if (screen === 'menu') refreshMenu();
      return;
    case 'room':
      d.room = msg;
      d.error = '';
      duelJoinCode = null;
      if (location.hash !== `#/duel/${msg.code}`) history.replaceState(null, '', `#/duel/${msg.code}`);
      if (screen === 'menu' && mode === 'duel') refreshMenu();
      return;
    case 'start':
      return startDuelGame(msg.seat, msg.view, msg.notes);
    case 'update':
      showMove(state, msg.view, msg.events);
      busy = false;
      return renderGame();
    case 'end':
      duelEnd = { winner: msg.winner, reason: msg.reason };
      busy = false;
      if (msg.reason === 'left') {
        d.room = null;
        clearDuelHash();
      }
      return screen === 'game' ? renderGame() : refreshMenu();
    case 'error':
      if (screen === 'game') {
        infoText = esc(msg.message);
        busy = false;
        return renderGame();
      }
      d.error = msg.message;
      return refreshMenu();
  }
}

function onDuelClose() {
  const d = duel;
  if (!d) return;
  d.room = null;
  clearDuelHash();
  if (screen === 'game' && !duelEnd) {
    duelEnd = { winner: null, reason: 'lost' };
    busy = false;
    return renderGame();
  }
  d.error = '和伺服器的連線中斷了（伺服器可能已關閉）';
  if (screen === 'menu') refreshMenu();
}

function startDuelGame(seat: Player, view: GameState, notes: string[]) {
  gameId++;
  me = seat;
  foe = other(seat);
  battleStage = null;
  settled = null;
  duelEnd = null;
  duelFoeName = duel?.room?.seats[foe]?.name ?? '對手';
  state = view;
  selected = null;
  busy = false;
  aiPreview = null;
  logLines = [
    { text: state.turn === me ? '對局開始，你先攻。' : `對局開始，${duelFoeName}先攻。`, kind: 'note' },
    ...notes.map((text): LogEntry => ({ text, kind: 'skill' })),
  ];
  infoText = state.turn === me ? '點選手牌，再點棋盤空格出牌。' : `等待 ${esc(duelFoeName)} 出牌。`;
  clearAnim();
  renderGame();
}

/** 好友對戰中回到房間（選將畫面），可以換牌組再準備 */
function backToRoom() {
  gameId++;
  busy = false;
  duelEnd = null;
  me = 0;
  foe = 1;
  renderMenu();
  window.scrollTo(0, 0);
}

// ───────── 對戰畫面 ─────────
let state: GameState;
let selected: number | null = null;
let busy = false;
let infoText = '';
/** 戰報：每一手的過程，顯示在對戰畫面旁邊 */
interface LogEntry {
  text: string;
  /** 這行屬於哪一方（決定顏色） */
  who?: Player;
  kind?: 'move' | 'flip' | 'blocked' | 'skill' | 'note';
}
let logLines: LogEntry[] = [];
let anim: { placed?: number; flipped: Set<number>; blocked: Set<number> } = { flipped: new Set(), blocked: new Set() };
let aiPreview: number | null = null;
/** 這局挑戰的關卡（關卡模式以外為 null） */
let battleStage: Stage | null = null;
/** 這局的結算結果；關卡局結束時寫入，避免重複結算 */
let settled: { win: boolean; reward?: ClearResult } | null = null;
/** 目前對局的編號：開新局或離開對戰時遞增，讓還在等待的電腦回合作廢 */
let gameId = 0;

function leaveGame() {
  gameId++;
  busy = false;
  renderMenu();
}

function startGame() {
  gameId++;
  me = 0;
  foe = 1;
  duelEnd = null;
  const first = (Math.random() < 0.5 ? 0 : 1) as Player;
  battleStage = mode === 'stage' ? STAGE_MAP[stageId] : null;
  settled = null;
  state = createGame(battleDeck(), battleStage ? battleStage.deck : randomDeck(), first);
  selected = null;
  busy = false;
  logLines = [
    { text: first === me ? '對局開始，你先攻。' : '對局開始，電腦先攻。', kind: 'note' },
    ...openingBonusNotes(state).map((text): LogEntry => ({ text, kind: 'skill' })),
  ];
  infoText = '點選手牌，再點棋盤空格出牌。';
  anim = { flipped: new Set(), blocked: new Set() };
  renderGame();
  if (state.turn === foe) aiTurn();
}

const STRUCTURE_DESC: Record<string, string> = {
  tiejili: '敵軍從手牌打出、登場在相鄰格時，那張牌朝向鐵蒺藜的一邊 −1。不會主動進攻。',
  juma: '擋路用的工事，沒有其他效果。不會主動進攻。',
  daoche: '持有方回合結束時，若有相鄰敵軍，進攻一次。',
};

function describe(card: CardInstance): string {
  const def = CARD_MAP[card.defId];
  const sts = card.statuses.length ? `<div>狀態：${card.statuses.map((st) => esc(statusText(st))).join('、')}</div>` : '';
  if (def.structure) return `<b>${def.name}</b>（工事，不計分）<div>${esc(STRUCTURE_DESC[def.structure] ?? '')}</div>${sts}`;
  return `<b>${def.name}</b>（${FACTION_NAME[def.faction]}）Lv${card.level}${skillsSummary(card.defId, card.level)}${sts}`;
}

function pendingNote(p: Player): string {
  const fx = state.effects[p];
  const notes = [
    fx.nextCardDefects && '下一張牌會倒戈',
    fx.silenceNextBy && '下一張牌技能失效',
    fx.noAttackNearBy && '下一張牌若打在締約者的相鄰格，本回合不能進攻',
    fx.noAttackNextBy && '下一張牌本回合不能進攻',
    fx.tauntBy && '下一張牌必須打在嘲諷者的相鄰格',
  ].filter(Boolean);
  return notes.length ? `　<span class="warn">（${notes.join('；')}）</span>` : '';
}

function handRow(p: Player): string {
  return viewFor(state, me).hands[p]
    .map((c, i) => {
      if (c.hidden) {
        const cls = p === foe && aiPreview === i ? 'selected' : '';
        return `<button class="slot hand-${p}" data-hand="${i}" data-p="${p}"><div class="card back owner-${p} ${cls}"><span>?</span></div></button>`;
      }
      const vals = SIDES.map((sd) => handStat(c, sd));
      const cls = [p === me && selected === i ? 'selected' : '', p === foe && aiPreview === i ? 'selected' : ''].join(' ');
      return `<button class="slot hand-${p}" data-hand="${i}" data-p="${p}">${cardHtml(c, vals, cls)}</button>`;
    })
    .join('');
}

function renderGame() {
  screen = 'game';
  const s0 = score(state, me);
  const s1 = score(state, foe);
  const cells = state.board
    .map((c, i) => {
      if (!c) {
        const can = !busy && state.turn === me && selected !== null && legalCells(state).includes(i);
        return `<button class="cell ${can ? 'target' : ''}" data-cell="${i}"></button>`;
      }
      const vals = SIDES.map((sd) => boardStat(state, i, sd));
      const cls = [anim.placed === i ? 'placed' : '', anim.flipped.has(i) ? 'flip' : '', anim.blocked.has(i) ? 'blocked' : ''].join(' ');
      return `<button class="cell" data-cell="${i}">${cardHtml(c, vals, cls, artOf(c))}</button>`;
    })
    .join('');

  const isDuel = mode === 'duel';
  const over = state.finished || !!duelEnd;
  const turnLabel = over ? '對局結束' : state.turn === me ? '你的回合' : isDuel ? `${esc(duelFoeName)} 出牌中…` : '電腦思考中…';

  app.innerHTML = `
    <div class="game">
      <div class="bar top">
        <span class="bar-left"><button class="ghost small" id="back">${isDuel ? (over ? '← 房間' : '投降') : '← 選將'}</button><button class="ghost small" id="help-open" title="遊戲說明" aria-label="遊戲說明">？</button></span>
        ${isDuel ? '' : `<details class="decklist"><summary>電腦的牌組</summary>${state.decklists[foe].map((id) => CARD_MAP[id].name).join('、')}</details>`}
        <span class="who ai">${esc(foeLabel())} <b>${s1}</b><small>牌庫 ${state.piles[foe].length}</small></span>
      </div>
      <div class="hand ai-hand">${handRow(foe)}</div>
      <div class="turn ${state.turn === me ? 'mine' : 'theirs'}">${turnLabel}${pendingNote(me)}</div>
      <div class="board">${cells}</div>
      <div class="info">${infoText}</div>
      <div class="hand my-hand">${handRow(me)}</div>
      <div class="bar bottom">
        <span class="who me">你 <b>${s0}</b><small>牌庫 ${state.piles[me].length}</small></span>
      </div>
      ${battleLogHtml()}
      ${over ? resultOverlay(s0, s1) : ''}
    </div>`;

  const logEl = app.querySelector('#battle-log');
  if (logEl) logEl.scrollTop = logEl.scrollHeight;
  app.querySelector('#help-open')!.addEventListener('click', () => showHelp());
  app.querySelector('#back')!.addEventListener('click', () => {
    if (!isDuel) return leaveGame();
    if (over) return backToRoom();
    if (confirm('確定要投降嗎？對方會獲勝。')) duel?.client.send({ t: 'surrender' });
  });
  app.querySelectorAll<HTMLButtonElement>('.slot').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.hand);
      const p = Number(b.dataset.p) as Player;
      const card = viewFor(state, me).hands[p][i];
      infoText = card.hidden ? '對手的手牌，看不到內容。' : describe(card);
      if (p === me && !busy && state.turn === me) selected = selected === i ? null : i;
      clearAnim();
      renderGame();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('.cell').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.cell);
      const c = state.board[i];
      if (c) {
        infoText = describe(c);
        clearAnim();
        renderGame();
        return;
      }
      if (busy || state.turn !== me || selected === null) return;
      if (!legalCells(state).includes(i)) {
        infoText = '受【嘲諷】影響，這張牌必須打在嘲諷者的相鄰格。';
        renderGame();
        return;
      }
      doMove(selected, i);
    }),
  );
  app.querySelector('#again')?.addEventListener('click', () => {
    // 「再打一次」重打剛才那一關，而不是破關後自動跳到的下一關
    if (battleStage) stageId = battleStage.id;
    startGame();
  });
  app.querySelector('#next-stage')?.addEventListener('click', startGame);
  app.querySelector('#menu')?.addEventListener('click', leaveGame);
  app.querySelector('#duel-again')?.addEventListener('click', backToRoom);
  app.querySelector('#duel-exit')?.addEventListener('click', () => {
    leaveDuel();
    backToRoom();
  });
}

function clearAnim() {
  anim = { flipped: new Set(), blocked: new Set() };
}

/** 對局結束：關卡局獲勝時記錄破關並發放首次破關獎勵 */
function settle() {
  const win = score(state, me) > score(state, foe);
  settled = { win };
  if (!battleStage || !win) return;
  settled.reward = clearStage(profile, battleStage.id);
  store.save(profile);
  const next = nextStage(profile);
  if (next) stageId = next.id;
}

function rewardHtml(r: ClearResult): string {
  if (!r.first) return '<p class="reward">已破過的關卡，沒有獎勵。</p>';
  const lines = [`金幣 +${r.gold}`];
  if (r.card) lines.push(`獲得武將「${CARD_MAP[r.card].name}」`);
  if (r.duplicate) lines.push(`已擁有「${CARD_MAP[r.duplicate].name}」，改送金幣`);
  if (r.allCleared) lines.push(`54 關全破！解鎖全部武將${r.unlockedCards.length ? `（新增 ${r.unlockedCards.length} 名）` : ''}，開放玩家對戰`);
  return `<p class="reward">${lines.join('<br>')}</p>`;
}

function duelResultOverlay(s0: number, s1: number): string {
  const end = duelEnd;
  const winner = end ? end.winner : s0 > s1 ? me : s1 > s0 ? foe : null;
  const r = end?.reason === 'lost' ? ['斷', 'draw'] : winner === null ? ['和', 'draw'] : winner === me ? ['勝', 'win'] : ['敗', 'lose'];
  const name = esc(duelFoeName);
  const why = !end ? '' : end.reason === 'surrender' ? (winner === me ? `${name} 投降了` : '你投降了') : end.reason === 'left' ? `${name} 離開了房間` : end.reason === 'lost' ? '和伺服器的連線中斷了' : '';
  const again = duel?.room && end && end.reason !== 'left' && end.reason !== 'lost';
  return `<div class="overlay"><div class="result ${r[1]}">
    <p class="stage-tag">好友對戰</p>
    <div class="big">${r[0]}</div>
    <p>你 ${s0} : ${s1} ${name}</p>
    ${why ? `<p class="reward">${why}</p>` : ''}
    <div class="row">${again ? '<button class="primary" id="duel-again">再來一局</button>' : ''}<button class="${again ? 'ghost' : 'primary'}" id="duel-exit">離開房間</button></div>
  </div></div>`;
}

function resultOverlay(s0: number, s1: number): string {
  if (mode === 'duel') return duelResultOverlay(s0, s1);
  const r = s0 > s1 ? ['勝', 'win'] : s0 < s1 ? ['敗', 'lose'] : ['和', 'draw'];
  const st = battleStage;
  const next = st && settled?.win ? nextStage(profile) : null;
  const buttons = st
    ? `${next ? `<button class="primary" id="next-stage">下一關 ${next.id}</button>` : ''}<button class="${next ? 'ghost' : 'primary'}" id="again">${settled?.win ? '再打一次' : '重新挑戰'}</button><button class="ghost" id="menu">返回關卡</button>`
    : `<button class="primary" id="again">再來一局</button><button class="ghost" id="menu">換武將</button>`;
  return `<div class="overlay"><div class="result ${r[1]}">
    ${st ? `<p class="stage-tag">關卡 ${st.id}</p>` : ''}
    <div class="big">${r[0]}</div>
    <p>你 ${s0} : ${s1} 電腦</p>
    ${st && settled?.reward ? rewardHtml(settled.reward) : st && !settled?.win ? '<p class="reward">必須獲勝才算破關。</p>' : ''}
    <div class="row">${buttons}</div>
  </div></div>`;
}

const CELL_NAME = ['左上', '上方', '右上', '左方', '中央', '右方', '左下', '下方', '右下'];
const foeLabel = () => (mode === 'duel' ? duelFoeName : '電腦');
const whoName = (p: Player) => (p === me ? '你' : foeLabel());

/** 把一個事件寫成戰報；翻轉會附上比點的邊與點數，點數沒有比較大卻翻面時註明是技能造成的 */
function eventEntry(e: GameEvent, before: GameState, after: GameState): LogEntry | null {
  const cardAt = (cell: number) => after.board[cell] ?? before.board[cell];
  const nameAt = (cell: number) => {
    const c = cardAt(cell);
    return c ? CARD_MAP[c.defId].name : '？';
  };
  const findByUid = (uid: number) =>
    [...after.board, ...before.board, ...after.hands.flat(), ...before.hands.flat()].find((c) => c?.uid === uid) ?? null;
  switch (e.type) {
    case 'place': {
      const c = before.hands[e.player].find((h) => h.uid === e.uid);
      // 好友對戰中對手的手牌是看不到內容的牌，改用棋盤上的牌名
      return { text: `${whoName(e.player)}打出 ${c && !c.hidden ? CARD_MAP[c.defId].name : nameAt(e.cell)}，放在${CELL_NAME[e.cell]}`, who: e.player, kind: 'move' };
    }
    case 'flip': {
      const loser = other(e.to);
      const victim = `${whoName(loser)}的${nameAt(e.cell)}`;
      const by = cardAt(e.by);
      const attacker = by ? `${whoName(e.to)}的${nameAt(e.by)}` : whoName(e.to);
      if (e.combo || !e.cmp) {
        return { text: `${attacker} 以技能把 ${victim} 翻面`, who: e.to, kind: 'flip' };
      }
      return { text: `${attacker} 把 ${victim} 翻面（${compareText(e.cmp)}）`, who: e.to, kind: 'flip' };
    }
    case 'blocked': {
      const c = cardAt(e.cell);
      return { text: `${c ? `${whoName(c.owner)}的` : ''}${nameAt(e.cell)} 受【${e.reason}】保護，沒有被翻面`, who: c?.owner, kind: 'blocked' };
    }
    case 'skill': {
      if (e.player !== undefined) return { text: `${whoName(e.player)}${e.text}`, who: e.player, kind: 'skill' };
      const c = findByUid(e.uid);
      return { text: c ? `${whoName(c.owner)}的${e.text}` : e.text, who: c?.owner, kind: 'skill' };
    }
    case 'leave': return { text: `${e.name} 離場`, kind: 'skill' };
    case 'summon': return { text: `召喚了 ${e.name}`, kind: 'skill' };
    case 'move': return { text: `${nameAt(e.to)} 從${CELL_NAME[e.from]}移到${CELL_NAME[e.to]}`, kind: 'skill' };
    case 'discard': return { text: `${whoName(e.player)}棄掉 ${e.count} 張手牌`, who: e.player, kind: 'skill' };
    case 'draw': return { text: `${whoName(e.player)}從牌庫抽了 ${e.count} 張`, who: e.player, kind: 'skill' };
  }
}

/**
 * 比點翻轉的說明，用引擎記下的實際比較內容：
 * 一般是「右 8 > 左 4」；技能改了比較的邊或點數時附上技能名稱（例如點破改比對方最低的邊）。
 */
function compareText(c: FlipCompare): string {
  const tag = c.skills.length ? `。${c.skills.map((k) => `【${k.name}】${k.desc}`).join('；')}` : '';
  const atk = `${SIDE_LABEL[c.atkSide]} ${fmt(c.atk)}`;
  const facing = c.defSide === opposite(c.atkSide);
  const def = `${facing ? '' : '對方'}${SIDE_LABEL[c.defSide]}${facing ? '' : '邊'} ${fmt(c.def)}`;
  if (c.rule === 'lower') return `${atk} < ${def}，點數較低者勝${tag}`;
  if (c.rule === 'always') return `被進攻就一定會翻面${tag}`;
  if (c.rule === 'skillless') return `沒有技能（或技能失效）的牌一定會被翻面${tag}`;
  return `${atk} > ${def}${tag}`;
}

/** 戰報面板：寬螢幕時在棋盤右側，窄螢幕時在畫面下方 */
function battleLogHtml(): string {
  const rows = logLines
    .map((l) => `<li class="${l.kind ?? ''} ${l.who === undefined ? '' : l.who === me ? 'me' : 'ai'}">${esc(l.text)}</li>`)
    .join('');
  return `<aside class="battle-log"><h4>戰報</h4><ol id="battle-log">${rows}</ol></aside>`;
}

function doMove(handIndex: number, cell: number) {
  if (mode === 'duel') {
    // 好友對戰由伺服器結算，等伺服器送回更新
    busy = true;
    selected = null;
    infoText = '出牌中…';
    renderGame();
    duel?.client.send({ t: 'move', handIndex, cell });
    return;
  }
  const { state: next, events } = applyMove(state, { handIndex, cell });
  showMove(state, next, events);
  if (state.finished && !settled) settle();
  renderGame();
  if (!state.finished && state.turn === foe) aiTurn();
}

/** 把一步的結果套到畫面：更新局面、動畫與戰報 */
function showMove(before: GameState, next: GameState, events: GameEvent[]) {
  state = next;
  selected = null;
  aiPreview = null;
  const placed = events.find((e) => e.type === 'place');
  anim = { placed: placed?.type === 'place' ? placed.cell : undefined, flipped: new Set(), blocked: new Set() };
  for (const e of events) {
    if (e.type === 'flip') anim.flipped.add(e.cell);
    if (e.type === 'blocked') anim.blocked.add(e.cell);
  }
  const entries = events.map((e) => eventEntry(e, before, next)).filter((t): t is LogEntry => !!t);
  logLines.push(...entries);
  const texts = entries.map((l) => l.text);
  infoText = esc(texts.slice(1).join('；') || texts[0] || '');
}

function aiTurn() {
  const id = gameId;
  busy = true;
  renderGame();
  setTimeout(() => {
    if (id !== gameId) return;
    const move = chooseMove(state, battleStage?.difficulty ?? difficulty);
    aiPreview = move.handIndex;
    renderGame();
    setTimeout(() => {
      if (id !== gameId) return;
      busy = false;
      doMove(move.handIndex, move.cell);
    }, 450);
  }, 550);
}

renderMenu();

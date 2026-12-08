import type { Difficulty } from '../engine/ai';
import { CARD_MAP, CARDS, FACTION_NAME, PLAYER_NPCS } from '../engine/cards';
import { baseStats, DECK_SIZE } from '../engine/engine';
import { BONUS_MIN, BONUS_TEXT, bonusTitle, DRAW_FALLBACK_TEXT, factionBonus } from '../engine/factions';
import type { CardDef, Faction } from '../engine/types';
import { canClaimDaily, claimDaily, DAILY_GOLD } from '../profile/economy';
import { fillWithSoldiers } from '../profile/profile';
import { CHAPTERS, deckLabel, entryOf, isCleared, isUnlocked, STAGE_MAP, STAGES } from '../profile/stages';
import { app, nav, onAction, view } from './app';
import { startGame } from './battle';
import { cardHtml, skillsSummary } from './card-view';
import { detail, detailHtml, openDetail } from './detail';
import { duelPanel, duelStartButton } from './duel-session';
import { esc, localSet, SIDE_LABEL } from './html';
import { deck, deckIssue, fakeCard, MODE_TABS, MODES, rosterCards, rules, saveDeck, store, switchMode, toggleChosen, type Mode } from './modes';

/** 選將畫面：模式分頁、關卡、牌組與武將列表 */

type FactionFilter = Faction | 'all';
const FILTERS: [FactionFilter, string][] = [['all', '全部'], ['wei', '魏'], ['shu', '蜀'], ['wu', '吳'], ['qun', '群']];
const DIFF_LABEL: Record<Difficulty, string> = { easy: '簡單', normal: '普通', hard: '困難' };

const menu = {
  /** 武將列表是否展開；牌組沒滿時預設展開 */
  rosterOpen: deck.chosen.length < DECK_SIZE,
  faction: 'all' as FactionFilter,
};

function rosterRow(def: CardDef): string {
  const npc = !!def.npc;
  const on = !npc && deck.chosen.includes(def.id);
  const full = !on && deck.chosen.length >= DECK_SIZE;
  const card = fakeCard(def.id);
  const shown = baseStats(card);
  const stats = shown.map((v, i) => `<span>${SIDE_LABEL[i]}<b>${v === 10 ? 'A' : v}</b></span>`).join('');
  const total = shown.reduce((x, y) => x + y, 0);
  const count = npc ? deck.chosen.filter((x) => x === def.id).length : 0;
  return `<div class="pick ${on ? 'on' : ''}">
    <button class="pick-open" ${npc ? '' : `data-action="open-detail" data-open="${def.id}"`} aria-label="查看 ${def.name} 詳情">
      ${cardHtml(card, shown)}
      <div class="pick-text">
        <div class="pick-head"><b class="pick-name">${def.name}</b><span class="fac fac-${def.faction}">${FACTION_NAME[def.faction]}</span>${npc ? '' : `<span class="lv-tag">Lv${card.level}</span><span class="pick-more">詳情 ›</span>`}</div>
        <div class="pick-stats">${stats}<span class="sum">總和 ${total}</span></div>
        ${npc ? `<div class="muted">補位用的 NPC，沒有技能，可放多張${count ? `（已放 ${count} 張）` : ''}</div>` : skillsSummary(def.id, card.level)}
      </div>
    </button>
    <button class="pick-add ${on ? 'on' : ''}" data-action="toggle-card" data-id="${def.id}" ${full ? 'disabled' : ''} aria-pressed="${on}" title="${on ? '移出陣容' : full ? '陣容已滿' : '加入陣容'}">${on ? '✓' : '＋'}</button>
  </div>`;
}

/** 關卡選擇：各章 9 關，破過的打勾、還沒解鎖的鎖住；下方是選中關卡的說明 */
function stagePanel(): string {
  const { profile } = deck;
  const s = STAGE_MAP[deck.stageId];
  const ch = CHAPTERS[s.chapter - 1];
  const chapters = CHAPTERS.map((c) => {
    const stages = STAGES.filter((x) => x.chapter === c.no);
    if (!isUnlocked(profile, stages[0].id)) return `<div class="chapter locked"><span class="ch-name">第 ${c.no} 章　${c.title}</span><span class="ch-lock">未解鎖</span></div>`;
    const btns = stages.map((x) => {
      const cls = [x.id === deck.stageId ? 'on' : '', isCleared(profile, x.id) ? 'cleared' : '', x.card ? 'gift' : ''].join(' ');
      return `<button data-action="stage" data-stage="${x.id}" class="${cls}" ${isUnlocked(profile, x.id) ? '' : 'disabled'} title="${x.id}">${x.no}</button>`;
    }).join('');
    return `<div class="chapter"><span class="ch-name">第 ${c.no} 章　${c.title}</span><div class="ch-stages">${btns}</div></div>`;
  }).join('');
  const reward = `金幣 ${s.gold}${s.card ? `、武將「${CARD_MAP[s.card].name}」` : ''}`;
  const bonus = factionBonus(s.deck.map((e) => entryOf(e).id));
  return `<section class="stages">
      ${chapters}
      <div class="stage-info">
        <h3>${s.id}<small>${ch.title} · ${DIFF_LABEL[s.difficulty]}</small></h3>
        <p>${esc(s.tip ?? ch.intro)}</p>
        <p class="stage-meta">對手：${esc(deckLabel(s.deck))}</p>
        ${bonus ? `<p class="stage-meta">對手的陣營加成【${bonusTitle(bonus)}】：${BONUS_TEXT[bonus.faction][bonus.tier]}</p>` : ''}
        <p class="stage-meta">首次破關：${isCleared(profile, s.id) ? `<s>${reward}</s>（已領取）` : reward}</p>
      </div>
    </section>`;
}

/** 選將畫面的陣營加成提示：已觸發的效果，或還差幾名 */
function bonusLine(): string {
  const counts = new Map<Faction, number>();
  for (const id of deck.chosen) {
    const def = CARD_MAP[id];
    if (!def.npc && def.faction !== 'none') counts.set(def.faction, (counts.get(def.faction) ?? 0) + 1);
  }
  const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['none', 0];
  const b = deck.chosen.length === DECK_SIZE ? factionBonus(deck.chosen) : null;
  if (b) {
    const extra = b.faction === 'shu' ? `<small>（${DRAW_FALLBACK_TEXT}）</small>` : '';
    const hint = b.tier === 'opening' ? `<small>8 名全${FACTION_NAME[b.faction]}會改成終盤加成</small>` : '';
    return `<p class="bonus-line on">陣營加成【${bonusTitle(b)}】${BONUS_TEXT[b.faction][b.tier]}${extra}${hint}</p>`;
  }
  if (top === 'none' || !n) return `<p class="bonus-line">陣營加成：牌組有 ${BONUS_MIN} 名以上同陣營武將時發動（士兵不算）</p>`;
  const need = Math.max(0, BONUS_MIN - n);
  return `<p class="bonus-line">陣營加成：${FACTION_NAME[top]} ${n} 名${need ? `，再 ${need} 名${FACTION_NAME[top]}將發動` : '，湊滿 8 張後發動'}</p>`;
}

/** 模式分頁下方的資訊列：個人檔案、開發者等級或好友對戰的房間 */
function infoBar(owned: number): string {
  if (deck.mode === 'duel') return duelPanel();
  if (deck.mode === 'dev') {
    const lvs = [1, 2, 3, 4, 5].map((l) => `<button data-action="dev-level" data-devlv="${l}" class="${l === deck.devLevel ? 'on' : ''}">Lv${l}</button>`).join('');
    const custom = Object.keys(deck.devLevels).length;
    return `<div class="profile-bar dev-level">全體等級（雙方）：<span class="seg">${lvs}</span>
        ${custom ? `<small>另有 ${custom} 名武將個別指定等級，點等級按鈕會清除</small>` : ''}</div>`;
  }
  const { profile } = deck;
  const daily = canClaimDaily(profile) ? ` <button class="ghost small" id="daily" data-action="daily">領取每日金幣 +${DAILY_GOLD}</button>` : '';
  return `<p class="profile-bar">${esc(profile.name)} · 金幣 <b>${profile.gold}</b> · 收藏 <b>${owned}</b> / ${CARDS.length}${daily}</p>`;
}

/** 關卡面板或電腦難度 */
function toolbar(): string {
  if (deck.mode === 'stage') return stagePanel();
  if (deck.mode === 'duel') return '';
  const diffs = (['easy', 'normal', 'hard'] as Difficulty[]).map((d) => `<button data-action="difficulty" data-diff="${d}" class="${d === deck.difficulty ? 'on' : ''}">${DIFF_LABEL[d]}</button>`).join('');
  return `<div class="toolbar"><div class="seg">${diffs}</div></div>`;
}

function startButton(problem: string | null): string {
  if (deck.mode === 'duel') return duelStartButton(problem);
  const label = problem ?? (deck.mode === 'stage' ? `挑戰 ${deck.stageId}` : '出陣');
  return `<button class="primary" id="start" data-action="start" ${problem ? 'disabled' : ''}>${label}</button>`;
}

export function renderMenu() {
  view.screen = 'menu';
  const { chosen } = deck;
  const r = rules();
  const slots = Array.from({ length: DECK_SIZE }, (_, i) => {
    const id = chosen[i];
    if (!id) return `<div class="deck-slot empty">${i + 1}</div>`;
    const card = fakeCard(id);
    return `<button class="deck-slot" data-action="remove-card" data-remove-index="${i}" title="移除 ${CARD_MAP[id].name}">${cardHtml(card, baseStats(card))}<span class="x">×</span></button>`;
  }).join('');

  const owned = rosterCards();
  const list = [...owned.filter((d) => menu.faction === 'all' || d.faction === menu.faction), ...(r.soldiers ? PLAYER_NPCS : [])].map(rosterRow).join('');
  const tabs = MODE_TABS.map((m) => `<button data-action="mode" data-mode="${m}" class="${m === deck.mode ? 'on' : ''}">${MODES[m].label}</button>`).join('');
  const filters = FILTERS.map(([f, label]) => `<button data-action="faction" data-fac="${f}" class="${f === menu.faction ? 'on' : ''}">${label}</button>`).join('');

  app.innerHTML = `
    <div class="menu">
      <header class="title">
        <h1>九宮三國</h1>
        <p class="sub">暫定名稱 · 原型 v0.2</p>
        <button class="ghost small help-open" id="help-open" data-action="help">遊戲說明</button>
      </header>
      <div class="seg mode-tabs">${tabs}</div>
      ${infoBar(owned.length)}
      ${toolbar()}
      <p class="count">我的陣容（<b>${chosen.length}</b> / ${DECK_SIZE}）${chosen.length ? '<span class="hint">點卡片可移除</span>' : ''}${chosen.length < DECK_SIZE && r.soldiers ? '<button class="ghost small" id="fill-soldier" data-action="fill-soldier">以士兵補滿</button>' : ''}</p>
      ${bonusLine()}
      <div class="deck">${slots}</div>
      <div class="roster ${menu.rosterOpen ? 'open' : ''}">
        <button class="roster-toggle" id="roster-toggle" data-action="roster-toggle" aria-expanded="${menu.rosterOpen}">
          <span>${r.allCards ? '武將一覽' : '我的武將'} <small>（${owned.length} 名）</small></span><span class="caret">▾</span>
        </button>
        ${menu.rosterOpen ? `
        <div class="roster-panel">
          <div class="seg filters">${filters}</div>
          <div class="pick-list">${list}</div>
        </div>` : ''}
      </div>
      ${detail.id ? detailHtml(detail.id) : ''}
      <div class="start-bar">${startButton(deckIssue())}</div>
    </div>`;
}

/** 重畫並保留捲動位置（選將畫面內的操作都用這個） */
function refreshMenu() {
  const y = window.scrollY;
  renderMenu();
  window.scrollTo(0, y);
}

nav.menu = () => {
  renderMenu();
  window.scrollTo(0, 0);
};
nav.refreshMenu = refreshMenu;

// ───────── 操作 ─────────

onAction('toggle-card', (el) => {
  toggleChosen(el.dataset.id!);
  refreshMenu();
});
onAction('open-detail', (el) => {
  openDetail(el.dataset.open!);
  refreshMenu();
});
onAction('remove-card', (el) => {
  deck.chosen = deck.chosen.filter((_, i) => i !== Number(el.dataset.removeIndex));
  saveDeck();
  refreshMenu();
});
onAction('fill-soldier', () => {
  deck.chosen = fillWithSoldiers(deck.chosen);
  saveDeck();
  refreshMenu();
});
onAction('mode', (el) => {
  switchMode(el.dataset.mode as Mode);
  menu.rosterOpen = deck.chosen.length < DECK_SIZE;
  refreshMenu();
});
onAction('dev-level', (el) => {
  deck.devLevel = Number(el.dataset.devlv);
  deck.devLevels = {};
  localSet('devLevel', String(deck.devLevel));
  localSet('devLevels', '{}');
  refreshMenu();
});
onAction('daily', () => {
  claimDaily(deck.profile);
  store.save(deck.profile);
  refreshMenu();
});
onAction('faction', (el) => {
  menu.faction = el.dataset.fac as FactionFilter;
  refreshMenu();
});
onAction('difficulty', (el) => {
  deck.difficulty = el.dataset.diff as Difficulty;
  localSet('difficulty', deck.difficulty);
  refreshMenu();
});
onAction('stage', (el) => {
  deck.stageId = el.dataset.stage!;
  refreshMenu();
});
onAction('roster-toggle', () => {
  menu.rosterOpen = !menu.rosterOpen;
  refreshMenu();
});
onAction('start', () => {
  saveDeck();
  startGame();
});

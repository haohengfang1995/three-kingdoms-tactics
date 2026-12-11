import { chooseMove } from '../engine/ai';
import { CARD_MAP, FACTION_NAME } from '../engine/cards';
import { applyMove, boardStat, createGame, handStat, legalCells, openingBonusNotes, score, SIDES, viewFor } from '../engine/engine';
import type { CardInstance, GameEvent, GameState, Player } from '../engine/types';
import { clearStage, nextStage, STAGE_MAP, type ClearResult, type Stage } from '../profile/stages';
import { app, nav, onAction, setSeat, view } from './app';
import { eventEntry, type LogEntry } from './battle-log';
import { artOf, cardHtml, skillsSummary, statusText } from './card-view';
import { duelGame, duelResultOverlay, isDuel, onDuelBattleBack, sendDuelMove } from './duel-session';
import { esc } from './html';
import { battleDeck, deck, randomDeck, store } from './modes';

/** 對戰畫面：對電腦（關卡、練習、開發者）由本機結算；好友對戰由伺服器結算（見 duel-session.ts） */

export const battle = {
  state: null as unknown as GameState,
  /** 選中的手牌 */
  selected: null as number | null,
  /** 等待電腦或伺服器時不能操作 */
  busy: false,
  /** 棋盤下方的說明（HTML） */
  infoText: '',
  log: [] as LogEntry[],
  anim: { flipped: new Set<number>(), blocked: new Set<number>() } as { placed?: number; flipped: Set<number>; blocked: Set<number> },
  /** 電腦準備打出的手牌（先亮一下再出） */
  aiPreview: null as number | null,
  /** 這局挑戰的關卡（關卡模式以外為 null） */
  stage: null as Stage | null,
  /** 這局的結算結果；關卡局結束時寫入，避免重複結算 */
  settled: null as { win: boolean; reward?: ClearResult } | null,
  /** 目前對局的編號：開新局或離開對戰時遞增，讓還在等待的電腦回合作廢 */
  gameId: 0,
  /** 對局結束後收起結果視窗，留在棋盤與戰報上復盤 */
  reviewing: false,
};

const STRUCTURE_DESC: Record<string, string> = {
  tiejili: '敵軍從手牌打出、登場在相鄰格時，那張牌朝向鐵蒺藜的一邊 −1。不會主動進攻。',
  juma: '擋路用的工事，沒有其他效果。不會主動進攻。',
  daoche: '持有方回合結束時，若有相鄰敵軍，進攻一次。',
};

export const foeLabel = () => (isDuel() ? duelGame.foeName : '電腦');
export const whoName = (p: Player) => (p === view.me ? '你' : foeLabel());

/** 開始一局：重設畫面狀態並畫出對戰畫面 */
export function beginBattle(state: GameState, log: LogEntry[], info: string) {
  battle.gameId++;
  battle.state = state;
  battle.selected = null;
  battle.busy = false;
  battle.aiPreview = null;
  battle.reviewing = false;
  battle.log = log;
  battle.infoText = info;
  clearAnim();
  renderGame();
}

/** 對電腦開新局 */
export function startGame() {
  setSeat(0);
  duelGame.end = null;
  const first = (Math.random() < 0.5 ? 0 : 1) as Player;
  battle.stage = deck.mode === 'stage' ? STAGE_MAP[deck.stageId] : null;
  battle.settled = null;
  const state = createGame(battleDeck(), battle.stage ? battle.stage.deck : randomDeck(), first);
  beginBattle(
    state,
    [
      { text: first === view.me ? '對局開始，你先攻。' : '對局開始，電腦先攻。', kind: 'note' },
      ...openingBonusNotes(state).map((text): LogEntry => ({ text, kind: 'skill' })),
    ],
    '點選手牌，再點棋盤空格出牌。',
  );
  if (state.turn === view.foe) aiTurn();
}

/** 離開對戰：讓還在等待的電腦回合作廢 */
export function stopBattle() {
  battle.gameId++;
  battle.busy = false;
}

function describe(card: CardInstance): string {
  const def = CARD_MAP[card.defId];
  const sts = card.statuses.length ? `<div>狀態：${card.statuses.map((st) => esc(statusText(st))).join('、')}</div>` : '';
  if (def.structure) return `<b>${def.name}</b>（工事，不計分）<div>${esc(STRUCTURE_DESC[def.structure] ?? '')}</div>${sts}`;
  return `<b>${def.name}</b>（${FACTION_NAME[def.faction]}）Lv${card.level}${skillsSummary(card.defId, card.level)}${sts}`;
}

function pendingNote(p: Player): string {
  const fx = battle.state.effects[p];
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
  const { me, foe } = view;
  return viewFor(battle.state, me).hands[p]
    .map((c, i) => {
      const attrs = `class="slot hand-${p}" data-action="hand" data-hand="${i}" data-p="${p}"`;
      if (c.hidden) {
        const cls = p === foe && battle.aiPreview === i ? 'selected' : '';
        return `<button ${attrs}><div class="card back owner-${p === me ? 0 : 1} ${cls}"><span>?</span></div></button>`;
      }
      const vals = SIDES.map((sd) => handStat(c, sd));
      const cls = [p === me && battle.selected === i ? 'selected' : '', p === foe && battle.aiPreview === i ? 'selected' : ''].join(' ');
      return `<button ${attrs}>${cardHtml(c, vals, cls)}</button>`;
    })
    .join('');
}

function battleLogHtml(): string {
  const rows = battle.log
    .map((l) => `<li class="${l.kind ?? ''} ${l.who === undefined ? '' : l.who === view.me ? 'me' : 'ai'}">${esc(l.text)}</li>`)
    .join('');
  return `<aside class="battle-log"><h4>戰報</h4><ol id="battle-log">${rows}</ol></aside>`;
}

export function renderGame() {
  view.screen = 'game';
  const { state, anim } = battle;
  const { me, foe } = view;
  const s0 = score(state, me);
  const s1 = score(state, foe);
  const cells = state.board
    .map((c, i) => {
      if (!c) {
        const can = !battle.busy && state.turn === me && battle.selected !== null && legalCells(state).includes(i);
        return `<button class="cell ${can ? 'target' : ''}" data-action="cell" data-cell="${i}"></button>`;
      }
      const vals = SIDES.map((sd) => boardStat(state, i, sd));
      const cls = [anim.placed === i ? 'placed' : '', anim.flipped.has(i) ? 'flip' : '', anim.blocked.has(i) ? 'blocked' : ''].join(' ');
      return `<button class="cell" data-action="cell" data-cell="${i}">${cardHtml(c, vals, cls, artOf(c))}</button>`;
    })
    .join('');

  const duel = isDuel();
  const over = state.finished || !!duelGame.end;
  const turnLabel = over ? `對局結束　你 ${s0} : ${s1} ${esc(foeLabel())}${battle.reviewing ? '<button class="ghost small review-back" data-action="show-result">看結果</button>' : ''}` : state.turn === me ? '你的回合' : duel ? `${esc(duelGame.foeName)} 出牌中…` : '電腦思考中…';

  app.innerHTML = `
    <div class="game">
      <div class="bar top">
        <span class="bar-left"><button class="ghost small" id="back" data-action="battle-back">${duel ? (over ? '← 房間' : '投降') : '← 選將'}</button><button class="ghost small" id="help-open" data-action="help" title="遊戲說明" aria-label="遊戲說明">？</button></span>
        ${duel ? '' : `<details class="decklist"><summary>電腦的牌組</summary>${state.decklists[foe].map((id) => CARD_MAP[id].name).join('、')}</details>`}
        <span class="who ai">${esc(foeLabel())} <b>${s1}</b><small>牌庫 ${state.piles[foe].length}</small></span>
      </div>
      <div class="hand ai-hand">${handRow(foe)}</div>
      <div class="turn ${state.turn === me ? 'mine' : 'theirs'}">${turnLabel}${pendingNote(me)}</div>
      <div class="board">${cells}</div>
      <div class="info">${battle.infoText}</div>
      <div class="hand my-hand">${handRow(me)}</div>
      <div class="bar bottom">
        <span class="who me">你 <b>${s0}</b><small>牌庫 ${state.piles[me].length}</small></span>
      </div>
      ${battleLogHtml()}
      ${over && !battle.reviewing ? (duel ? duelResultOverlay(s0, s1) : resultOverlay(s0, s1)) : ''}
    </div>`;

  const logEl = app.querySelector('#battle-log');
  if (logEl) logEl.scrollTop = logEl.scrollHeight;
}

function clearAnim() {
  battle.anim = { flipped: new Set(), blocked: new Set() };
}

/** 對局結束：關卡局獲勝時記錄破關並發放首次破關獎勵 */
function settle() {
  const { state, stage } = battle;
  const win = score(state, view.me) > score(state, view.foe);
  battle.settled = { win };
  if (!stage || !win) return;
  battle.settled.reward = clearStage(deck.profile, stage.id);
  store.save(deck.profile);
  const next = nextStage(deck.profile);
  if (next) deck.stageId = next.id;
}

function rewardHtml(r: ClearResult): string {
  if (!r.first) return '<p class="reward">已破過的關卡，沒有獎勵。</p>';
  const lines = [`金幣 +${r.gold}`];
  if (r.card) lines.push(`獲得武將「${CARD_MAP[r.card].name}」`);
  if (r.duplicate) lines.push(`已擁有「${CARD_MAP[r.duplicate].name}」，改送金幣`);
  if (r.allCleared) lines.push(`54 關全破！解鎖全部武將${r.unlockedCards.length ? `（新增 ${r.unlockedCards.length} 名）` : ''}，開放玩家對戰`);
  return `<p class="reward">${lines.join('<br>')}</p>`;
}

/** 結果視窗裡的「查看戰報」：收起視窗，留在棋盤上復盤 */
export const REVIEW_BUTTON = '<button class="link review" data-action="review">查看棋盤與戰報（復盤）</button>';

function resultOverlay(s0: number, s1: number): string {
  const r = s0 > s1 ? ['勝', 'win'] : s0 < s1 ? ['敗', 'lose'] : ['和', 'draw'];
  const st = battle.stage;
  const settled = battle.settled;
  const next = st && settled?.win ? nextStage(deck.profile) : null;
  const buttons = st
    ? `${next ? `<button class="primary" id="next-stage" data-action="next-stage">下一關 ${next.id}</button>` : ''}<button class="${next ? 'ghost' : 'primary'}" id="again" data-action="again">${settled?.win ? '再打一次' : '重新挑戰'}</button><button class="ghost" id="menu" data-action="leave-game">返回關卡</button>`
    : `<button class="primary" id="again" data-action="again">再來一局</button><button class="ghost" id="menu" data-action="leave-game">換武將</button>`;
  return `<div class="overlay"><div class="result ${r[1]}">
    ${st ? `<p class="stage-tag">關卡 ${st.id}</p>` : ''}
    <div class="big">${r[0]}</div>
    <p>你 ${s0} : ${s1} 電腦</p>
    ${st && settled?.reward ? rewardHtml(settled.reward) : st && !settled?.win ? '<p class="reward">必須獲勝才算破關。</p>' : ''}
    <div class="row">${buttons}</div>
    ${REVIEW_BUTTON}
  </div></div>`;
}

function doMove(handIndex: number, cell: number) {
  if (isDuel()) {
    // 好友對戰由伺服器結算，等伺服器送回更新
    battle.busy = true;
    battle.selected = null;
    battle.infoText = '出牌中…';
    renderGame();
    sendDuelMove(handIndex, cell);
    return;
  }
  const { state: next, events } = applyMove(battle.state, { handIndex, cell });
  showMove(battle.state, next, events);
  if (battle.state.finished && !battle.settled) settle();
  renderGame();
  if (!battle.state.finished && battle.state.turn === view.foe) aiTurn();
}

/** 把一步的結果套到畫面：更新局面、動畫與戰報 */
export function showMove(before: GameState, next: GameState, events: GameEvent[]) {
  battle.state = next;
  battle.selected = null;
  battle.aiPreview = null;
  const placed = events.find((e) => e.type === 'place');
  battle.anim = { placed: placed?.type === 'place' ? placed.cell : undefined, flipped: new Set(), blocked: new Set() };
  for (const e of events) {
    if (e.type === 'flip') battle.anim.flipped.add(e.cell);
    if (e.type === 'blocked') battle.anim.blocked.add(e.cell);
  }
  const entries = events.map((e) => eventEntry(e, before, next, whoName)).filter((t): t is LogEntry => !!t);
  battle.log.push(...entries);
  const texts = entries.map((l) => l.text);
  battle.infoText = esc(texts.slice(1).join('；') || texts[0] || '');
}

function aiTurn() {
  const id = battle.gameId;
  battle.busy = true;
  renderGame();
  setTimeout(() => {
    if (id !== battle.gameId) return;
    const move = chooseMove(battle.state, battle.stage?.difficulty ?? deck.difficulty);
    battle.aiPreview = move.handIndex;
    renderGame();
    setTimeout(() => {
      if (id !== battle.gameId) return;
      battle.busy = false;
      doMove(move.handIndex, move.cell);
    }, 450);
  }, 550);
}

// ───────── 操作 ─────────

nav.game = renderGame;

function leaveGame() {
  stopBattle();
  nav.menu();
}

onAction('battle-back', () => {
  if (isDuel()) return onDuelBattleBack();
  leaveGame();
});
onAction('leave-game', leaveGame);
onAction('again', () => {
  // 「再打一次」重打剛才那一關，而不是破關後自動跳到的下一關
  if (battle.stage) deck.stageId = battle.stage.id;
  startGame();
});
onAction('next-stage', startGame);
// 復盤：收起結果視窗看棋盤與戰報，再按「看結果」叫回來
onAction('review', () => {
  battle.reviewing = true;
  renderGame();
});
onAction('show-result', () => {
  battle.reviewing = false;
  renderGame();
});

onAction('hand', (el) => {
  const i = Number(el.dataset.hand);
  const p = Number(el.dataset.p) as Player;
  const card = viewFor(battle.state, view.me).hands[p][i];
  battle.infoText = card.hidden ? '對手的手牌，看不到內容。' : describe(card);
  if (p === view.me && !battle.busy && battle.state.turn === view.me) battle.selected = battle.selected === i ? null : i;
  clearAnim();
  renderGame();
});

onAction('cell', (el) => {
  const i = Number(el.dataset.cell);
  const { state } = battle;
  const c = state.board[i];
  if (c) {
    battle.infoText = describe(c);
    clearAnim();
    renderGame();
    return;
  }
  if (battle.busy || state.turn !== view.me || battle.selected === null) return;
  if (!legalCells(state).includes(i)) {
    battle.infoText = '受【嘲諷】影響，這張牌必須打在嘲諷者的相鄰格。';
    renderGame();
    return;
  }
  doMove(battle.selected, i);
});

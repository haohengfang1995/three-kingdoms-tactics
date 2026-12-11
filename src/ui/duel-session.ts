import type { GameState, Player } from '../engine/types';
import { DuelClient } from '../duel/client';
import { DUEL_LEVEL, NAME_MAX, type EndReason, type ServerMsg } from '../duel/protocol';
import { app, nav, onAction, onInput, setSeat, view } from './app';
import { battle, beginBattle, renderGame, REVIEW_BUTTON, showMove, stopBattle } from './battle';
import type { LogEntry } from './battle-log';
import { esc, localGet, localSet } from './html';
import { deck, deckHooks, saveDeck } from './modes';

/** 好友對戰：房間面板、連線，以及對戰畫面中只屬於好友對戰的部分（見 docs/friend-duel.md） */

interface DuelSession {
  client: DuelClient;
  /** 伺服器所在電腦的區網位址（host:port），產生給朋友的連結用 */
  hosts: string[];
  room: Extract<ServerMsg, { t: 'room' }> | null;
  error: string;
}
let session: DuelSession | null = null;
let duelName = localGet('duelName') ?? '';

/** 這局好友對戰的資訊；end 為 lost 表示和伺服器的連線中斷 */
export const duelGame = {
  end: null as { winner: Player | null; reason: EndReason | 'lost' } | null,
  foeName: '',
};

export const isDuel = () => deck.mode === 'duel';

function ensureSession(): DuelSession {
  session ??= { client: new DuelClient(onMessage, onClose), hosts: [], room: null, error: '' };
  return session;
}

const isReady = () => !!session?.room?.seats[session.room.seat]?.ready;

function clearHash() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

/** 離開房間並關閉連線（伺服器把斷線當成離開） */
function leaveRoom() {
  session?.client.close();
  session = null;
  deck.joinCode = null;
  duelGame.end = null;
  clearHash();
}

// 準備後改了牌組就取消準備，要重新按準備才會用新牌組；切到其他模式時離開房間
deckHooks.changed = () => {
  if (isDuel() && isReady()) session?.client.send({ t: 'unready' });
};
deckHooks.leavingMode = (from) => {
  if (from === 'duel') leaveRoom();
};

const isLocalhost = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

/** 給朋友的連結：自己用 localhost 開的時候換成區網位址，朋友才連得到 */
function roomLink(code: string): string {
  const origin = isLocalhost() && session?.hosts[0] ? `${location.protocol}//${session.hosts[0]}` : location.origin;
  return `${origin}${location.pathname}#/duel/${code}`;
}

/** 選將畫面上方的房間面板 */
export function duelPanel(): string {
  const err = session?.error ? `<p class="duel-error">${esc(session.error)}</p>` : '';
  const room = session?.room;
  if (!room) {
    const action = deck.joinCode
      ? `<button class="primary small" id="duel-join" data-action="duel-join">加入房間 ${deck.joinCode}</button><button class="ghost small" id="duel-create" data-action="duel-create">改為建立新房間</button>`
      : '<button class="primary small" id="duel-create" data-action="duel-create">建立房間</button>';
    return `<section class="duel-panel">
      <div class="duel-row"><label>暱稱 <input id="duel-name" data-input="duel-name" maxlength="${NAME_MAX}" value="${esc(duelName)}" placeholder="對手會看到這個名字" /></label>${action}</div>
      <p class="duel-note">建立房間後把連結傳給同一個 Wi-Fi 下的朋友。全部武將一律 Lv${DUEL_LEVEL}，不影響金幣、戰績與收藏。</p>
      ${err}
    </section>`;
  }
  const seats = room.seats.map((st, i) => {
    if (!st) return '<li class="waiting">等待朋友加入…</li>';
    const you = i === room.seat ? '（你）' : '';
    return `<li><b>${esc(st.name)}</b>${you}<span class="ready ${st.ready ? 'on' : ''}">${st.ready ? '已準備' : '未準備'}</span></li>`;
  }).join('');
  return `<section class="duel-panel">
    <div class="duel-row">房號 <b class="duel-code">${room.code}</b>
      <input id="duel-link" readonly value="${esc(roomLink(room.code))}" />
      <button class="ghost small" id="duel-copy" data-action="duel-copy">複製連結</button>
      <button class="ghost small" id="duel-leave" data-action="duel-leave">離開房間</button>
    </div>
    ${isLocalhost() && !session!.hosts.length ? '<p class="duel-error">找不到這台電腦的區網位址，朋友可能連不進來。請確認已連上 Wi-Fi。</p>' : ''}
    <ul class="duel-seats">${seats}</ul>
    <p class="duel-note">雙方都按「準備」後開打，先後攻隨機。準備後再改牌組會自動取消準備。</p>
    ${err}
  </section>`;
}

/** 選將畫面下方的按鈕：準備、取消準備 */
export function duelStartButton(problem: string | null): string {
  if (!session?.room) return '<button class="primary" disabled>先建立或加入房間</button>';
  if (isReady()) return '<button class="ghost" id="duel-unready" data-action="duel-unready">取消準備（等待對方準備）</button>';
  return `<button class="primary" id="duel-ready" data-action="duel-ready" ${problem ? 'disabled' : ''}>${problem ?? '準備'}</button>`;
}

// ───────── 伺服器訊息 ─────────

function onMessage(msg: ServerMsg) {
  const s = session;
  if (!s) return;
  switch (msg.t) {
    case 'hello':
      s.hosts = msg.hosts;
      if (view.screen === 'menu') nav.refreshMenu();
      return;
    case 'room':
      s.room = msg;
      s.error = '';
      deck.joinCode = null;
      if (location.hash !== `#/duel/${msg.code}`) history.replaceState(null, '', `#/duel/${msg.code}`);
      if (view.screen === 'menu' && isDuel()) nav.refreshMenu();
      return;
    case 'start':
      return startDuelGame(msg.seat, msg.view, msg.notes);
    case 'update':
      showMove(battle.state, msg.view, msg.events);
      battle.busy = false;
      return renderGame();
    case 'end':
      duelGame.end = { winner: msg.winner, reason: msg.reason };
      battle.busy = false;
      if (msg.reason === 'left') {
        s.room = null;
        clearHash();
      }
      return view.screen === 'game' ? renderGame() : nav.refreshMenu();
    case 'error':
      if (view.screen === 'game') {
        battle.infoText = esc(msg.message);
        battle.busy = false;
        return renderGame();
      }
      s.error = msg.message;
      return nav.refreshMenu();
  }
}

function onClose() {
  const s = session;
  if (!s) return;
  s.room = null;
  clearHash();
  if (view.screen === 'game' && !duelGame.end) {
    duelGame.end = { winner: null, reason: 'lost' };
    battle.busy = false;
    return renderGame();
  }
  s.error = '和伺服器的連線中斷了（伺服器可能已關閉）';
  if (view.screen === 'menu') nav.refreshMenu();
}

function startDuelGame(seat: Player, state: GameState, notes: string[]) {
  setSeat(seat);
  battle.stage = null;
  battle.settled = null;
  duelGame.end = null;
  duelGame.foeName = session?.room?.seats[view.foe]?.name ?? '對手';
  const name = duelGame.foeName;
  beginBattle(
    state,
    [
      { text: state.turn === view.me ? '對局開始，你先攻。' : `對局開始，${name}先攻。`, kind: 'note' },
      ...notes.map((text): LogEntry => ({ text, kind: 'skill' })),
    ],
    state.turn === view.me ? '點選手牌，再點棋盤空格出牌。' : `等待 ${esc(name)} 出牌。`,
  );
}

// ───────── 對戰畫面中好友對戰專用的部分 ─────────

export const sendDuelMove = (handIndex: number, cell: number) => session?.client.send({ t: 'move', handIndex, cell });

/** 左上角按鈕：對戰中是投降，結束後回到房間 */
export function onDuelBattleBack() {
  if (battle.state.finished || duelGame.end) return backToRoom();
  if (confirm('確定要投降嗎？對方會獲勝。')) session?.client.send({ t: 'surrender' });
}

/** 回到房間（選將畫面），可以換牌組再準備 */
function backToRoom() {
  stopBattle();
  duelGame.end = null;
  setSeat(0);
  nav.menu();
}

export function duelResultOverlay(s0: number, s1: number): string {
  const { me, foe } = view;
  const end = duelGame.end;
  const winner = end ? end.winner : s0 > s1 ? me : s1 > s0 ? foe : null;
  const r = end?.reason === 'lost' ? ['斷', 'draw'] : winner === null ? ['和', 'draw'] : winner === me ? ['勝', 'win'] : ['敗', 'lose'];
  const name = esc(duelGame.foeName);
  const why = !end ? '' : end.reason === 'surrender' ? (winner === me ? `${name} 投降了` : '你投降了') : end.reason === 'left' ? `${name} 離開了房間` : end.reason === 'lost' ? '和伺服器的連線中斷了' : '';
  const again = session?.room && end && end.reason !== 'left' && end.reason !== 'lost';
  return `<div class="overlay"><div class="result ${r[1]}">
    <p class="stage-tag">好友對戰</p>
    <div class="big">${r[0]}</div>
    <p>你 ${s0} : ${s1} ${name}</p>
    ${why ? `<p class="reward">${why}</p>` : ''}
    <div class="row">${again ? '<button class="primary" id="duel-again" data-action="duel-again">再來一局</button>' : ''}<button class="${again ? 'ghost' : 'primary'}" id="duel-exit" data-action="duel-exit">離開房間</button></div>
    ${REVIEW_BUTTON}
  </div></div>`;
}

// ───────── 操作 ─────────

onInput('duel-name', (el) => {
  duelName = el.value;
  localSet('duelName', duelName.trim());
});

/** 沒有暱稱時提示並回傳 false */
function named(): boolean {
  if (duelName.trim()) return true;
  ensureSession().error = '請先輸入暱稱';
  nav.refreshMenu();
  return false;
}

onAction('duel-create', () => {
  if (!named()) return;
  deck.joinCode = null;
  ensureSession().client.send({ t: 'create', name: duelName });
});
onAction('duel-join', () => {
  if (!named() || !deck.joinCode) return;
  ensureSession().client.send({ t: 'join', code: deck.joinCode, name: duelName });
});
onAction('duel-copy', (el) => {
  const link = app.querySelector<HTMLInputElement>('#duel-link')!;
  const done = () => { el.textContent = '已複製'; };
  // 用區網 IP 開的 http 網頁沒有 clipboard API，改用選取後複製
  if (navigator.clipboard && window.isSecureContext) void navigator.clipboard.writeText(link.value).then(done);
  else {
    link.select();
    document.execCommand('copy');
    done();
  }
});
onAction('duel-leave', () => {
  leaveRoom();
  nav.refreshMenu();
});
onAction('duel-ready', () => {
  saveDeck();
  session?.client.send({ t: 'ready', deck: deck.chosen });
});
onAction('duel-unready', () => session?.client.send({ t: 'unready' }));
onAction('duel-again', backToRoom);
onAction('duel-exit', () => {
  leaveRoom();
  backToRoom();
});

import { CARD_MAP, FACTION_NAME } from './cards';
import { BONUS_TEXT, ENDGAME_EMPTY, factionBonus, type FactionBonus } from './factions';
import { adjacentCells, neighbor, opposite, other, SIDES } from './board';
import { levelOf, type LevelData } from './levels';
import { SKILLS, type Attack, type SkillContext, type SkillHandler } from './skills';
import type { CardInstance, CloneVanish, DeckEntry, FlipCompare, GameEvent, GameState, Move, Player, PlayerEffects, Side, Stats, Status, StatusKind } from './types';

/*
 * 規則引擎：純函式、不碰 DOM，之後做線上對戰時可以直接搬到伺服器端。
 * 卡片的點數與技能依等級從 levels.ts 的 levelOf(id, level) 取得，技能效果見 skills/（依分類分檔）。
 *
 * 一步的結算順序：
 *   1. 出牌玩家的回合開始：到期狀態移除、業炎回復、回合開始技能
 *   2. 牌放上棋盤（結姻：這張牌倒戈；禁聲：技能失效；締約：不能攻擊）
 *   3. 其他牌對「有牌進場」的反應（先登、飛矢；飛矢攔截成功則跳過 4、5）
 *   4. 登場技能
 *   5. 登場比點 → 同時翻面 → 被翻面、友軍被翻面、戰後、協同等技能
 *   6. 出牌玩家的回合結束技能（依棋盤格 0→8），再移除到期狀態
 *
 * 狀態：翻面時清除身上的狀態（技能失效除外）。抵抗翻面的狀態只擋比點造成的翻面，
 * 不擋倒戈（結姻、反骨、叛亂）。
 *
 * 離場：牌離開棋盤後不回手牌、不計分，格子重新變空。分身在任何翻面前消失。
 * 牌組：8 張，開局隨機發 5 張為手牌，其餘為牌庫。不自動抽牌，只能靠技能抽；手牌上限 5 張，
 * 手牌滿時抽牌不生效，牌留在牌庫。牌組名單公開，手牌與牌庫內容不公開（viewFor）。
 * 結束：9 格填滿，或雙方都沒有手牌。只有一方沒手牌時，由另一方連續出牌。結束前發動終局技能（登殿）。
 * 亂數：GameState.rng 帶種子，同一個狀態與出牌必定得到同樣結果。
 */

export { SIDES, neighbor, opposite, other };

/** 點數範圍 1～13，10 以上顯示為 A、J、Q、K（2026-12-11 起；原本上限 10）。突破調整仍限制在 1～10 */
export const STAT_MIN = 1;
export const STAT_MAX = 13;
const clamp = (v: number) => Math.max(STAT_MIN, Math.min(STAT_MAX, v));

// ───────── 卡片等級資料 ─────────

const levelCache = new Map<string, LevelData>();
function levelData(card: CardInstance): LevelData {
  const key = `${card.defId}:${card.level}`;
  let data = levelCache.get(key);
  if (!data) {
    const def = CARD_MAP[card.defId];
    data = def.structure
      ? { stats: def.stats, skills: [{ id: def.structure, name: def.name, desc: '' }] }
      : def.npc
        ? { stats: def.stats, skills: [] }
        : levelOf(card.defId, card.level) ?? levelOf(card.defId, 1)!;
    levelCache.set(key, data);
  }
  return data;
}

/** 這張牌在目前等級的技能 ID（含未實作） */
export function skillIdsOf(card: CardInstance): string[] {
  const ids = levelData(card).skills.map((k) => k.id).filter((id): id is string => !!id);
  // 技能可以在對局中被去掉（marks「off:ID」，礪艱）或取得（marks「gain:ID」，礪戰、化身）
  const gained = Object.keys(card.marks).filter((k) => k.startsWith('gain:')).map((k) => k.slice(5));
  return [...ids, ...gained.filter((id) => !ids.includes(id))].filter((id) => !card.marks[`off:${id}`]);
}

export const hasStatus = (card: CardInstance, kind: StatusKind) => card.statuses.some((st) => st.kind === kind);
const statusN = (card: CardInstance, kind: StatusKind) => card.statuses.find((st) => st.kind === kind)?.n ?? 0;

/** 技能失效中（定數、潛襲、禁聲、浸水） */
export const isSilenced = (card: CardInstance) => hasStatus(card, 'silence') || hasStatus(card, 'jinshui');

/** 這張牌目前會發動的技能（已實作；技能失效時只剩鎖定技） */
function handlersOf(card: CardInstance): [string, SkillHandler][] {
  const silenced = isSilenced(card);
  return skillIdsOf(card).flatMap((id) => {
    const h = SKILLS[id];
    return h && (!silenced || h.locked) ? [[id, h] as [string, SkillHandler]] : [];
  });
}

function skillName(card: CardInstance, id: string): string {
  const name = levelData(card).skills.find((k) => k.id === id)?.name ?? SKILLS[id]?.name ?? id;
  return name.replace(/（ID \d+）$/, '');
}

/** 這張牌在目前等級、未經技能增減的四邊點數（含突破調整） */
export function baseStats(card: CardInstance): Stats {
  const stats = levelData(card).stats;
  return card.tune ? (stats.map((v, i) => v + card.tune![i]) as Stats) : stats;
}

// ───────── 建立對局 ─────────

let uidSeq = 1;
export function makeCard(defId: string, owner: Player, level = 1, tune?: Stats): CardInstance {
  const card: CardInstance = { uid: uidSeq++, defId, level, owner, origin: owner, mods: [0, 0, 0, 0], placedAt: -1, flipped: 0, marks: {}, statuses: [] };
  if (tune && tune.some((v) => v)) card.tune = [...tune] as Stats;
  return card;
}

const noEffects = (): PlayerEffects => ({ nextCardDefects: false, silenceNextBy: 0, silenceNextForever: false, noAttackNearBy: 0, nextCardBonus: 0, lastPlayedUid: 0, lostAt: 0, noAttackNextBy: 0, tauntBy: 0, extraTurn: false, bonusUsed: false });

/** 把牌恢復成剛從牌組拿出來的樣子（收回手牌、變身時使用） */
function resetCard(card: CardInstance) {
  card.mods = [0, 0, 0, 0];
  card.marks = {};
  card.statuses = [];
  card.placedAt = -1;
  card.flipped = 0;
}

/** mulberry32：回傳 [0, 1) 的亂數並推進 s.rng */
export function nextRandom(s: GameState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const DECK_SIZE = 8;
export const HAND_SIZE = 5;
export const HAND_LIMIT = 5;

/**
 * 建立對局。牌組超過 5 張時洗牌後發 5 張，其餘進牌庫；5 張以下全部當手牌並保留順序。
 */
export function createGame(deck0: DeckEntry[], deck1: DeckEntry[], first: Player, seed = Math.floor(Math.random() * 2 ** 31)): GameState {
  const entry = (e: DeckEntry) => (typeof e === 'string' ? { id: e } : e);
  const s: GameState = {
    rng: seed,
    board: Array(9).fill(null),
    hands: [[], []],
    piles: [[], []],
    decklists: [deck0.map((e) => entry(e).id), deck1.map((e) => entry(e).id)],
    turn: first,
    turnNo: 0,
    effects: [noEffects(), noEffects()],
    finished: false,
  };
  ([deck0, deck1] as const).forEach((deck, p) => {
    const cards = deck.map((e) => {
      const { id, level, tune } = entry(e);
      return makeCard(id, p as Player, level ?? 1, tune);
    });
    if (cards.length > HAND_SIZE) {
      for (let i = cards.length - 1; i > 0; i--) {
        const j = Math.floor(nextRandom(s) * (i + 1));
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
    }
    s.hands[p] = cards.slice(0, HAND_SIZE);
    s.piles[p] = cards.slice(HAND_SIZE);
  });
  // 陣營加成・魏開局：隨機一張手牌四邊 +1
  for (const p of [0, 1] as Player[]) {
    const b = factionBonus(s.decklists[p]);
    if (b?.faction !== 'wei' || b.tier !== 'opening' || !s.hands[p].length) continue;
    const c = s.hands[p][Math.floor(nextRandom(s) * s.hands[p].length)];
    c.mods = c.mods.map((m) => m + 1) as Stats;
    s.effects[p].bonusUsed = true;
  }
  return s;
}

/** 對局開始時已發動的陣營加成（魏開局），給畫面顯示；nameOf 決定怎麼稱呼雙方 */
export function openingBonusNotes(s: GameState, nameOf: (p: Player) => string = (p) => (p === 0 ? '你' : '電腦')): string[] {
  return ([0, 1] as Player[]).flatMap((p) => {
    const b = factionBonus(s.decklists[p]);
    return b?.faction === 'wei' && b.tier === 'opening' && s.effects[p].bonusUsed ? [`${nameOf(p)}的${FACTION_NAME.wei}陣營加成：${BONUS_TEXT.wei.opening}`] : [];
  });
}

const isGeneral = (card: CardInstance) => {
  const def = CARD_MAP[card.defId];
  return !def.npc && !def.structure;
};

const HIDDEN = (uid: number, owner: Player): CardInstance => ({
  uid, defId: '', level: 1, owner, origin: owner, mods: [0, 0, 0, 0], placedAt: -1, flipped: 0, marks: {}, statuses: [], hidden: true,
});

/**
 * 玩家 p 看得到的狀態：對手手牌（除非被占星看見）與雙方牌庫換成看不到內容的牌，亂數種子歸零。
 * 線上對戰時伺服器只送這份給玩家。
 */
export function viewFor(s: GameState, p: Player): GameState {
  const v = cloneState(s);
  const foe = other(p);
  const seen = (c: CardInstance, owner: Player) => (c.seenBy?.includes(p) ? c : HIDDEN(c.uid, owner));
  v.hands[foe] = v.hands[foe].map((c) => seen(c, foe));
  v.piles = [v.piles[0].map((c) => seen(c, 0)), v.piles[1].map((c) => seen(c, 1))];
  v.rng = 0;
  return v;
}

export function cloneState(s: GameState): GameState {
  const cc = (c: CardInstance): CardInstance => ({
    ...c,
    mods: [...c.mods] as Stats,
    marks: { ...c.marks },
    // until 也要複製：expire() 會直接改 until.count，共用的話 AI 試算會扣到真正的局面
    statuses: c.statuses.map((st) => ({ ...st, until: st.until && { ...st.until } })),
  });
  return {
    board: s.board.map((c) => (c ? cc(c) : null)),
    hands: [s.hands[0].map(cc), s.hands[1].map(cc)],
    piles: [s.piles[0].map(cc), s.piles[1].map(cc)],
    decklists: [[...s.decklists[0]], [...s.decklists[1]]],
    turn: s.turn,
    turnNo: s.turnNo,
    effects: [{ ...s.effects[0] }, { ...s.effects[1] }],
    rng: s.rng,
    finished: s.finished,
  };
}

// ───────── 點數 ─────────

/** 手牌上的點數 */
export function handStat(card: CardInstance, side: Side): number {
  return clamp(baseStats(card)[side] + card.mods[side] + statusN(card, 'buff'));
}

/** 場上卡某一邊的實際點數（含業炎） */
export function boardStat(s: GameState, cell: number, side: Side): number {
  const card = s.board[cell]!;
  return clamp(baseStats(card)[side] + card.mods[side] + statusN(card, 'buff') - statusN(card, 'yeyan'));
}

const totalStat = (s: GameState, cell: number) => SIDES.reduce<number>((acc, sd) => acc + boardStat(s, cell, sd), 0);

// ───────── 結算 ─────────

type Reach = 'adjacent' | NonNullable<SkillHandler['reach']>;
/** 多種攻擊範圍同時存在時，取排在前面的 */
const REACH_ORDER: Reach[] = ['line', 'arrowThrough', 'arrow', 'pierce'];

class Resolver implements SkillContext {
  constructor(readonly s: GameState, readonly events: GameEvent[]) {}

  /**
   * 登場技能結算期間觸發的「失去技能」反應（剛猛、剛烈）先排隊，
   * 等登場的牌把自己的登場技能全部結算完、比點之前再發動。
   * 例如司馬懿【定論】讓夏侯惇失效時，【剛烈】要等司馬懿拿到【據守1】、【陣列】加完點才進攻。
   */
  private silencedQueue: CardInstance[] | null = null;

  /** 在 fn 結算期間延後失去技能的反應，結束後依序發動 */
  deferSilenced(fn: () => void) {
    const queue: CardInstance[] = [];
    this.silencedQueue = queue;
    try {
      fn();
    } finally {
      this.silencedQueue = null;
    }
    for (const card of queue) {
      const cell = this.s.board.indexOf(card);
      // 排隊期間離場或又恢復技能（例如被翻面解除失效）就不再發動
      if (cell >= 0 && isSilenced(card)) this.each(cell, (h) => h.onSilenced?.(this, cell));
    }
  }

  stat(cell: number, side: Side) {
    return boardStat(this.s, cell, side);
  }

  total(cell: number) {
    return totalStat(this.s, cell);
  }

  base(card: CardInstance): Stats {
    return baseStats(card);
  }

  handSide(card: CardInstance, side: Side) {
    return handStat(card, side);
  }

  handTotal(card: CardInstance) {
    return SIDES.reduce<number>((acc, sd) => acc + handStat(card, sd), 0);
  }

  /** 天香、國色等光環對一次點數調整的影響 */
  private aura(card: CardInstance, delta: number): number {
    let d = delta;
    for (const holder of this.s.board) {
      if (!holder) continue;
      for (const [, h] of handlersOf(holder)) if (h.adjustAura) d = h.adjustAura(holder, card, d);
    }
    return d;
  }

  /** 方術：抵消一次扣點 */
  private absorb(card: CardInstance, d: number): number {
    if (d >= 0) return d;
    const st = card.statuses.find((x) => x.kind === 'fangshu');
    if (!st) return d;
    if (--st.n <= 0) card.statuses = card.statuses.filter((x) => x !== st);
    return 0;
  }

  /**
   * 加減點。所見即所得：加減後的點數當下就限制在 1～13，超出的部分作廢，
   * 不會留下看不見的點數（例如 K 再 +2 仍是 K，之後 −1 就變成 Q）
   */
  adjust(card: CardInstance, delta: number, sides: readonly Side[] = SIDES) {
    const d = this.absorb(card, this.aura(card, delta));
    if (!d) return;
    const base = baseStats(card);
    for (const sd of sides) card.mods[sd] = clamp(base[sd] + card.mods[sd] + d) - base[sd];
  }

  addStatus(card: CardInstance, status: Status): boolean {
    for (const holder of this.s.board) {
      if (!holder) continue;
      for (const [, h] of handlersOf(holder)) if (h.blocksStatus?.(holder, card, status.kind)) return false;
    }
    const wasSilenced = isSilenced(card);
    let st = { ...status, until: status.until && { ...status.until } };
    if (st.kind === 'yeyan') {
      // 業炎是扣點，同樣受天香、國色影響
      st.n = -this.absorb(card, this.aura(card, -st.n));
      if (st.n <= 0) return false;
    }
    const cur = card.statuses.find((x) => x.kind === st.kind);
    if (cur) {
      cur.n = Math.max(cur.n, st.n);
      if (!st.until) delete cur.until;
      else if (cur.until) cur.until = st.until;
      if (!st.source) delete cur.source;
    } else card.statuses.push(st);
    // 剛猛、剛烈：只在「從有技能變成失去技能」的那一刻觸發，避免互相連鎖
    if ((st.kind === 'silence' || st.kind === 'jinshui') && !wasSilenced) {
      const cell = this.s.board.indexOf(card);
      if (this.silencedQueue) this.silencedQueue.push(card);
      else if (cell >= 0) this.each(cell, (h) => h.onSilenced?.(this, cell));
    }
    return true;
  }

  /** 某張牌倒戈或離場時，解除它給予的狀態 */
  private dropSourced(uid: number) {
    for (const c of [...this.s.board, ...this.s.hands[0], ...this.s.hands[1]]) {
      if (c?.statuses.some((st) => st.source === uid)) c.statuses = c.statuses.filter((st) => st.source !== uid);
    }
  }

  /** 護衛、護駕狀態：相鄰友軍被翻走時嘗試把它攻回來 */
  private guard(flippedCell: number, prev: Player) {
    for (const n of adjacentCells(flippedCell)) {
      const g = this.s.board[n];
      if (!g || g.owner !== prev || this.s.board[flippedCell]?.owner === prev) continue;
      const huwei = g.statuses.find((st) => st.kind === 'huwei');
      const hujia = g.statuses.find((st) => st.kind === 'hujia');
      let name = '';
      if (huwei) {
        g.statuses = g.statuses.filter((st) => st !== huwei);
        name = '護衛';
      } else if (hujia && g.marks['hujia:turn'] !== this.s.turnNo + 1) {
        g.marks['hujia:turn'] = this.s.turnNo + 1;
        name = '護駕';
      }
      if (!name) continue;
      this.events.push({ type: 'skill', uid: g.uid, owner: g.owner, text: `${CARD_MAP[g.defId].name}【${name}】：反攻，嘗試把友軍翻回` });
      this.attack(n, { only: flippedCell, reportMiss: true });
    }
  }

  hasStatus(card: CardInstance, kind: StatusKind) {
    return hasStatus(card, kind);
  }

  /** 移除到期狀態（場上與手牌） */
  expire(player: Player, phase: 'start' | 'end') {
    for (const card of [...this.s.board, ...this.s.hands[0], ...this.s.hands[1]]) {
      if (!card) continue;
      card.statuses = card.statuses.filter((st) => {
        const u = st.until;
        if (!u || u.player !== player || u.phase !== phase) return true;
        if ((u.count ?? 1) > 1) {
          u.count = (u.count ?? 1) - 1;
          return true;
        }
        return false;
      });
    }
  }

  /** 抵抗翻面：回傳擋下的狀態名稱，沒擋下回傳 null */
  /** 這張牌現在被比點翻面時，會不會被抵抗翻面的狀態擋下（只檢查，不消耗次數） */
  shielded(cell: number): boolean {
    return this.s.board[cell] ? this.protect(cell, false) !== null : false;
  }

  /** 抵抗翻面的狀態：回傳擋下的原因；consume 為 true 時消耗幕僚、紅顏的次數 */
  private protect(cell: number, consume = true): string | null {
    const card = this.s.board[cell]!;
    if (hasStatus(card, 'jinshui')) return null;
    const ally = adjacentCells(cell).some((n) => this.s.board[n]?.owner === card.owner);
    if (hasStatus(card, 'jushou')) return '據守';
    if (ally && hasStatus(card, 'mulian')) return '幕簾';
    const use = (kind: StatusKind) => {
      if (!consume) return;
      const st = card.statuses.find((x) => x.kind === kind)!;
      if (--st.n <= 0) card.statuses = card.statuses.filter((x) => x !== st);
    };
    if (ally && hasStatus(card, 'muliao')) { use('muliao'); return '幕僚'; }
    if (hasStatus(card, 'hongyan')) { use('hongyan'); return '紅顏'; }
    return null;
  }

  random(n: number): number {
    return Math.floor(nextRandom(this.s) * n);
  }

  pick<T>(items: readonly T[]): T | undefined {
    return items.length ? items[this.random(items.length)] : undefined;
  }

  leave(cell: number, clone?: CloneVanish) {
    const card = this.s.board[cell];
    if (!card) return;
    this.s.board[cell] = null;
    this.events.push({ type: 'leave', cell, uid: card.uid, name: CARD_MAP[card.defId].name, ...(clone ? { clone } : {}) });
    this.dropSourced(card.uid);
    for (let i = 0; i < 9; i++) this.each(i, (h) => h.onAnyLeave?.(this, i, card));
  }

  discard(player: Player, card: CardInstance) {
    const hand = this.s.hands[player];
    const i = hand.indexOf(card);
    if (i < 0) return;
    hand.splice(i, 1);
    this.events.push({ type: 'discard', player, count: 1 });
  }

  /** 在場的牌是否阻止 player 抽牌 */
  private drawBlocked(player: Player): boolean {
    return this.s.board.some((c) => c && handlersOf(c).some(([, h]) => h.blocksDraw?.(this, c, player)));
  }

  /** player 現在抽不到牌的原因（給戰報）；抽得到時回傳 null */
  noDrawReason(player: Player): string | null {
    for (const c of this.s.board) {
      const hit = c && handlersOf(c).find(([, h]) => h.blocksDraw?.(this, c, player));
      if (hit) return `受${CARD_MAP[c.defId].name}的【${skillName(c, hit[0])}】影響不能抽牌`;
    }
    if (this.s.hands[player].length >= HAND_LIMIT) return '手牌已滿';
    if (!this.s.piles[player].length) return '牌庫空了';
    return null;
  }

  summon(cell: number, defId: string, owner: Player, level: number, token: boolean): CardInstance | null {
    if (this.s.board[cell]) return null;
    const card = makeCard(defId, owner, level);
    card.placedAt = this.s.turnNo;
    if (token) card.token = true;
    this.s.board[cell] = card;
    this.events.push({ type: 'summon', cell, uid: card.uid, name: CARD_MAP[defId].name });
    this.nonHandEnter(card);
    return card;
  }

  /** 治軍等：有牌不是從手牌打出而進場 */
  private nonHandEnter(card: CardInstance) {
    for (let i = 0; i < 9; i++) {
      const at = this.s.board.indexOf(card);
      if (at < 0) return;
      if (i !== at) this.each(i, (h) => h.onNonHandEnter?.(this, i, at));
    }
  }

  transform(card: CardInstance, defId: string, level: number, opts: { heir?: boolean } = {}) {
    resetCard(card);
    delete card.tune;
    card.defId = defId;
    card.level = level;
    card.placedAt = this.s.turnNo;
    delete card.token;
    if (!opts.heir) return;
    const at = this.s.board.indexOf(card);
    if (at >= 0) this.each(at, (h) => h.onHeir?.(this, at));
  }

  /** 從牌庫抽牌，手牌滿了就停；filter 指定只抽符合的牌。回傳抽到的張數 */
  draw(player: Player, n: number, filter?: (card: CardInstance) => boolean): number {
    return this.drawCards(player, n, filter).length;
  }

  /** 抽牌並回傳抽到的牌。抽完會觸發國士、典論等技能，手牌可能又被棄掉，所以呼叫端要用回傳的牌，不要用手牌最後一張 */
  drawCards(player: Player, n: number, filter?: (card: CardInstance) => boolean): CardInstance[] {
    const pile = this.s.piles[player];
    const drawn: CardInstance[] = [];
    if (this.drawBlocked(player)) return drawn;
    while (drawn.length < n && this.s.hands[player].length < HAND_LIMIT) {
      const i = filter ? pile.findIndex(filter) : 0;
      if (i < 0 || i >= pile.length) break;
      const [card] = pile.splice(i, 1);
      card.owner = player;
      this.s.hands[player].push(card);
      drawn.push(card);
    }
    if (drawn.length) {
      const count = drawn.length;
      this.events.push({ type: 'draw', player, count });
      for (let i = 0; i < 9; i++) this.each(i, (h) => h.onCardsDrawn?.(this, i, player, count));
    }
    return drawn;
  }

  /** 把場上的牌移到空格並重新入場：登場技能與登場比點。回傳翻轉的格子 */
  /** 嚴整在場時，棋盤上的單位一律不能移位 */
  canMove(): boolean {
    return !this.moveBlocked();
  }

  private moveBlocked(): boolean {
    return this.s.board.some((c) => c && handlersOf(c).some(([, h]) => h.blocksMove));
  }

  /** 移動後的反應：移動者自己的技能（奮迅），再來是全場觀察移動的技能（絆索、飛索、奮勇） */
  private afterMove(card: CardInstance, from: number) {
    const to = this.s.board.indexOf(card);
    if (to < 0) return;
    this.each(to, (h) => h.onMoved?.(this, to, from));
    for (let i = 0; i < 9; i++) {
      const at = this.s.board.indexOf(card);
      if (at < 0) return;
      if (i !== at) this.each(i, (h) => h.onUnitMoved?.(this, i, at, from));
    }
  }

  move(from: number, to: number): boolean {
    const card = this.s.board[from];
    if (!card || from === to || this.s.board[to] || this.moveBlocked()) return false;
    this.s.board[from] = null;
    this.s.board[to] = card;
    this.events.push({ type: 'move', from, to, uid: card.uid });
    this.afterMove(card, from);
    return true;
  }

  swap(a: number, b: number): boolean {
    const ca = this.s.board[a], cb = this.s.board[b];
    if (!ca || !cb || a === b || this.moveBlocked()) return false;
    this.s.board[a] = cb;
    this.s.board[b] = ca;
    this.events.push({ type: 'move', from: a, to: b, uid: ca.uid }, { type: 'move', from: b, to: a, uid: cb.uid });
    this.afterMove(ca, a);
    this.afterMove(cb, b);
    return true;
  }

  reenter(from: number, to: number): number[] {
    const card = this.s.board[from];
    if (!card) return [];
    if (from !== to && !this.move(from, to)) return [];
    this.nonHandEnter(card);
    const at = this.s.board.indexOf(card);
    if (at < 0) return [];
    card.placedAt = this.s.turnNo;
    let skip = false;
    this.each(at, (h) => {
      if (h.onEnter?.(this, at) === 'skipAttack') skip = true;
    });
    const now = this.s.board.indexOf(card);
    return skip || now < 0 ? [] : this.attack(now, { entering: true });
  }

  /**
   * 把場上的牌送回手牌。也算離場：解除它給的狀態、觸發「有單位離場」的技能（離場時仍以場上的持有者判斷）。
   * 送回的牌不受手牌上限限制，手牌可以暫時超過 5 張。
   */
  returnToHand(cell: number, player: Player) {
    const card = this.s.board[cell];
    if (!card) return;
    this.s.board[cell] = null;
    this.dropSourced(card.uid);
    for (let i = 0; i < 9; i++) this.each(i, (h) => h.onAnyLeave?.(this, i, card));
    resetCard(card);
    card.owner = player;
    this.s.hands[player].push(card);
  }

  say(card: CardInstance, skillId: string, text: string) {
    this.events.push({ type: 'skill', uid: card.uid, owner: card.owner, text: `${CARD_MAP[card.defId].name}【${skillName(card, skillId)}】：${text}` });
  }

  /** 這名玩家還沒用過的陣營加成 */
  bonusOf(p: Player, faction: FactionBonus['faction'], tier: FactionBonus['tier']): FactionBonus | null {
    if (this.s.effects[p].bonusUsed) return null;
    const b = factionBonus(this.s.decklists[p]);
    return b && b.faction === faction && b.tier === tier ? b : null;
  }

  /** 記錄陣營加成已發動 */
  useBonus(p: Player, b: FactionBonus, uid: number, text: string) {
    this.s.effects[p].bonusUsed = true;
    this.events.push({ type: 'skill', uid, owner: p, text: `【${FACTION_NAME[b.faction]}陣營・${b.tier === 'opening' ? '開局' : '終盤'}】${text}`, player: p });
  }

  /** 蜀的陣營加成：抽 1 張；抽不到時改為手牌加點，手上也沒牌時改為場上的牌加點 */
  bonusDraw(p: Player): { uid: number; text: string } {
    const [drawn] = this.drawCards(p, 1);
    // 抽到的牌可能馬上被典論棄掉
    if (drawn) return { uid: drawn.uid, text: this.s.hands[p].includes(drawn) ? '從牌庫抽 1 張' : '從牌庫抽 1 張，但馬上被棄掉' };
    const hand = this.s.hands[p];
    const why = this.noDrawReason(p) ?? '牌庫空了';
    if (hand.length) {
      const c = hand[this.random(hand.length)];
      this.adjust(c, 1);
      return { uid: c.uid, text: `${why}，改為手牌 ${CARD_MAP[c.defId].name} 四邊各 +1` };
    }
    const mine = this.s.board.flatMap((c, i) => (c && c.owner === p ? [i] : []));
    if (!mine.length) return { uid: 0, text: `${why}，也沒有可加點的牌` };
    const cell = mine[this.random(mine.length)];
    const side = SIDES.reduce((a, b) => (this.stat(cell, b) < this.stat(cell, a) ? b : a));
    this.adjust(this.s.board[cell]!, 1, [side]);
    return { uid: this.s.board[cell]!.uid, text: `${why}，改為場上 ${CARD_MAP[this.s.board[cell]!.defId].name} 最弱的一邊 +1` };
  }

  /** 終盤（棋盤剩 3 格以下）的陣營加成，在己方回合開始時檢查 */
  endgameBonus(p: Player) {
    if (this.s.board.filter((c) => !c).length > ENDGAME_EMPTY) return;
    const hand = this.s.hands[p];
    const lowestHand = () => hand.reduce((a, b) => (this.handTotal(b) < this.handTotal(a) ? b : a));
    const wei = this.bonusOf(p, 'wei', 'full');
    if (wei && hand.length) {
      const c = lowestHand();
      this.adjust(c, 1);
      this.useBonus(p, wei, c.uid, `手牌 ${CARD_MAP[c.defId].name} 四邊各 +1`);
    }
    const shu = this.bonusOf(p, 'shu', 'full');
    if (shu) {
      const count = (q: Player) => this.s.board.filter((c) => c && c.owner === q && !CARD_MAP[c.defId].structure).length;
      if (count(p) < count(other(p))) {
        const r = this.bonusDraw(p);
        this.useBonus(p, shu, r.uid, `場上的牌比對手少，${r.text}`);
      }
    }
    const qun = this.bonusOf(p, 'qun', 'full');
    if (qun) {
      const mine = this.s.board.flatMap((c, i) => (c && c.owner === p && isGeneral(c) && CARD_MAP[c.defId].faction === 'qun' ? [i] : []));
      if (mine.length) {
        const cell = mine.reduce((a, b) => (this.total(b) < this.total(a) ? b : a));
        this.adjust(this.s.board[cell]!, 1);
        this.useBonus(p, qun, this.s.board[cell]!.uid, `場上 ${CARD_MAP[this.s.board[cell]!.defId].name} 四邊各 +1`);
      } else if (hand.length) {
        const c = lowestHand();
        this.adjust(c, 1);
        this.useBonus(p, qun, c.uid, `場上沒有群雄，改為手牌 ${CARD_MAP[c.defId].name} 四邊各 +1`);
      }
    }
  }

  /** 對 cell 上的每個技能呼叫 fn */
  each(cell: number, fn: (h: SkillHandler, card: CardInstance) => void) {
    const card = this.s.board[cell];
    if (!card) return;
    // 技能可能讓這張牌離場、移動或換將；之後的技能就不再對這格發動
    for (const [, h] of handlersOf(card)) if (this.s.board[cell] === card) fn(h, card);
  }

  flip(cell: number, to: Player, by: number, opts: { attack?: boolean; combo?: boolean; cmp?: FlipCompare } = {}): boolean {
    const card = this.s.board[cell];
    if (!card || card.owner === to) return false;
    // 分身：翻面前消失。被比點翻面時先經過鬼道等抵抗翻面的技能，沒擋下才消失；倒戈等其他翻面直接消失
    const vanish = () => {
      const attacker = by !== cell ? this.s.board[by] : null;
      this.leave(cell, {
        owner: card.owner,
        ...(attacker ? { byName: CARD_MAP[attacker.defId].name, byOwner: attacker.owner } : {}),
        ...(opts.attack && !opts.combo && opts.cmp ? { cmp: opts.cmp } : {}),
      });
      return false;
    };
    if (card.token && !opts.attack) return vanish();
    if (opts.attack) {
      let reason: string | null = null;
      this.each(cell, (h) => {
        if (!reason && this.s.board[cell] === card) reason = h.beforeFlipped?.(this, cell, by) ?? null;
      });
      if (this.s.board[cell] !== card) return false;
      reason ??= this.protect(cell);
      if (reason) {
        this.events.push({ type: 'blocked', cell, by, reason, owner: card.owner, name: `${CARD_MAP[card.defId].name}${card.token ? '（分身）' : ''}` });
        return false;
      }
    }
    if (card.token) return vanish();
    const prev = card.owner;
    const chained = hasStatus(card, 'chain');
    card.owner = to;
    card.flipped++;
    card.statuses = card.statuses.filter((st) => st.kind === 'silence');
    const attacker = this.s.board[by];
    this.events.push({
      type: 'flip', cell, by, combo: opts.combo ?? !opts.attack, to, name: CARD_MAP[card.defId].name,
      ...(attacker ? { byName: CARD_MAP[attacker.defId].name } : {}), ...(opts.cmp ? { cmp: opts.cmp } : {}),
      // 被迫進攻友軍（離間）：進攻的牌不屬於拿到牌的一方
      ...(attacker && attacker.owner !== to ? { byOwner: attacker.owner } : {}),
    });
    this.s.effects[prev].lostAt = this.s.turnNo + 1;
    this.dropSourced(card.uid);
    this.each(cell, (h) => h.onFlipped?.(this, cell, prev, by));
    for (const n of adjacentCells(cell)) {
      if (this.s.board[n]?.owner === prev) this.each(n, (h) => h.onAllyFlipped?.(this, n, cell, to));
    }
    for (let n = 0; n < 9; n++) if (n !== cell) this.each(n, (h) => h.onAnyFlipped?.(this, n, cell, prev));
    if (this.s.board[cell] === card && card.owner === to) this.guard(cell, prev);
    // 陣營加成・蜀開局：第一次有己方武將被翻面
    const shu = isGeneral(card) ? this.bonusOf(prev, 'shu', 'opening') : null;
    if (shu) {
      const r = this.bonusDraw(prev);
      this.useBonus(prev, shu, r.uid, `${CARD_MAP[card.defId].name} 被翻面，${r.text}`);
    }
    if (chained && this.s.board[cell]?.owner === to) {
      this.events.push({ type: 'skill', uid: card.uid, owner: card.owner, text: `${CARD_MAP[card.defId].name}【連鎖】：翻面後進攻` });
      this.attack(cell);
    }
    return true;
  }

  /**
   * 攻擊範圍：相鄰、屬於 victim 的牌。
   * reach 'arrow'（箭矢）可穿過空格，打到直線上第一張牌；'arrowThrough'（貫矢）連己方牌也能穿過；
   * 'line'（雷擊）可打到同一直線上的任何牌；'pierce'（無雙）打相鄰敵牌與同方向緊接在後的敵牌。
   */
  private targets(cell: number, entering: boolean, victim: Player, reach: Reach): Attack[] {
    const list: Attack[] = [];
    for (const side of SIDES) {
      let adjacent = true;
      let hits = 0;
      for (let n = neighbor(cell, side); n !== null; n = neighbor(n, side)) {
        const t = this.s.board[n];
        if (t?.owner === victim) {
          const defSide = opposite(side);
          list.push({ from: cell, target: n, atkSide: side, defSide, atk: this.stat(cell, side), def: this.stat(n, defSide), entering, adjacent });
          hits++;
        }
        adjacent = false;
        if (reach === 'adjacent') break;
        if (reach === 'arrow' && t) break;
        if (reach === 'arrowThrough' && t?.owner === victim) break;
        if (reach === 'pierce' && (!t || t.owner !== victim || hits >= 2)) break;
      }
    }
    return list;
  }

  /**
   * 讓 cell 上的牌比點。only：只攻擊那一格。forcedTo：被迫攻擊自己的友軍，翻過去的牌歸 forcedTo（離心），
   * 這種攻擊不觸發戰後與協同。
   */
  attack(cell: number, opts: { only?: number; entering?: boolean; forcedTo?: Player; reach?: 'arrow'; reportMiss?: boolean } = {}): number[] {
    const me = this.s.board[cell];
    if (!me || hasStatus(me, 'noattack')) return [];
    const mine = handlersOf(me).map(([, h]) => h);
    if (CARD_MAP[me.defId].structure && !mine.some((h) => h.armed)) return [];
    const entering = opts.entering ?? false;
    const forced = opts.forcedTo !== undefined;
    const attacker = forced ? opts.forcedTo! : me.owner;
    const reach = opts.reach ?? REACH_ORDER.find((r) => mine.some((h) => h.reach === r)) ?? 'adjacent';
    const victim = forced ? me.owner : other(me.owner);
    const attacks = this.targets(cell, entering, victim, forced ? 'adjacent' : reach).filter((a) => opts.only === undefined || a.target === opts.only);
    if (!attacks.length) return [];

    const wins: Attack[] = [];
    const compares = new Map<Attack, FlipCompare>();
    let reversedBy: number | null = null;
    for (const a of attacks) {
      // 比點時的技能可能引發其他攻擊（黃天讓目標失效 → 剛烈全體進攻），使攻擊方或之後的目標被翻走、移動或離場
      if (!forced && (this.s.board[cell] !== me || me.owner !== attacker)) return [];
      const targetCard = this.s.board[a.target];
      if (!targetCard || targetCard.owner !== victim) continue;
      const theirPairs = handlersOf(targetCard);
      const theirs = theirPairs.map(([, h]) => h);
      if (reversedBy === null && theirs.some((h) => h.interceptAttack?.(this, a.target, a))) {
        reversedBy = a.target;
        continue;
      }
      // 記下哪些技能改了這次比點（給戰報說明）
      const touched: { name: string; desc: string }[] = [];
      const skillInfo = (card: CardInstance, id: string) => ({ name: skillName(card, id), desc: levelData(card).skills.find((k) => k.id === id)?.desc ?? '' });
      const snap = () => `${a.atk}/${a.def}/${a.atkSide}/${a.defSide}`;
      const track = (card: CardInstance, id: string, fn: () => void) => {
        const s0 = snap();
        fn();
        if (snap() !== s0) touched.push(skillInfo(card, id));
      };
      for (const [id, h] of handlersOf(me)) if (h.modifyAttack) track(me, id, () => h.modifyAttack!(this, a));
      for (const [id, h] of theirPairs) if (h.modifyDefense) track(targetCard, id, () => h.modifyDefense!(this, a));
      // 比點時的技能引發連鎖（狙擊讓目標失效 → 剛烈 → 自己被翻、悲歌離場）後，這次比點不再算數
      if (!forced && (this.s.board[cell] !== me || me.owner !== attacker)) return [];
      if (this.s.board[a.target] !== targetCard || targetCard.owner !== victim) continue;
      // 陣營加成・群開局：第一次被攻擊的群雄防守邊 +1
      const def = this.s.board[a.target]!;
      const qun = isGeneral(def) && CARD_MAP[def.defId].faction === 'qun' ? this.bonusOf(def.owner, 'qun', 'opening') : null;
      if (qun) {
        a.def += 1;
        this.useBonus(def.owner, qun, def.uid, `${CARD_MAP[def.defId].name} 這次防守的邊 +1`);
        touched.push({ name: '群陣營加成', desc: '第一次被進攻的群雄，這次防守的邊 +1' });
      }
      // 這次比點的加成（煙隙、壓道等）也不超過 K
      a.atk = clamp(a.atk);
      a.def = clamp(a.def);
      const lowerWins =mine.some((h) => h.lowerWins) || theirs.some((h) => h.lowerWins);
      // 集智：持有方在場時，沒有技能的敵牌可被任意攻擊翻面
      const skillless = !theirs.length && this.s.board.some((c) => c?.owner === attacker && handlersOf(c).some(([, h]) => h.skilllessFall));
      // 必定翻面：先看抖M這類無條件的，再看詐降這類有條件的；記下實際決定的技能給戰報
      const loseBy = theirPairs.find(([, h]) => h.alwaysFlipped) ?? theirPairs.find(([, h]) => h.losesTo?.(this, a.target, a));
      const loses = !!loseBy;
      const win = skillless || loses || (lowerWins ? a.atk < a.def : a.atk > a.def);
      if (win) {
        wins.push(a);
        const rule = skillless ? 'skillless' : loses ? 'always' : lowerWins ? 'lower' : undefined;
        if (rule === 'always') touched.push(skillInfo(targetCard, loseBy![0]));
        if (rule === 'lower') {
          const isLower = ([, h]: [string, SkillHandler]) => !!h.lowerWins;
          const mineRule = handlersOf(me).find(isLower);
          const theirRule = theirPairs.find(isLower);
          if (mineRule) touched.push(skillInfo(me, mineRule[0]));
          else if (theirRule) touched.push(skillInfo(targetCard, theirRule[0]));
        }
        if (rule === 'skillless') touched.push({ name: '集智', desc: '己方任何牌進攻沒有技能（或技能失效）的敵軍時，一定能翻面' });
        // 打到不相鄰的牌：寫出是哪個技能讓這次進攻打得到（雷擊、箭矢等），否則戰報看起來像隔空翻面
        if (!a.adjacent) {
          const reacher = handlersOf(me).find(([, h]) => h.reach === reach);
          if (reacher) touched.unshift(skillInfo(me, reacher[0]));
        }
        const skills = touched.filter((k, i) => touched.findIndex((x) => x.name === k.name) === i);
        compares.set(a, { atkSide: a.atkSide, defSide: a.defSide, atk: a.atk, def: a.def, skills, rule });
      } else if (forced || opts.reportMiss) {
        // 一般進攻失敗不記；被迫進攻與護衛、護駕反攻要讓玩家看到「誰打了誰、為什麼沒翻」
        this.events.push({
          type: 'miss', cell: a.target, by: cell, owner: me.owner, ...(forced ? {} : { targetOwner: targetCard.owner }),
          name: CARD_MAP[targetCard.defId].name, byName: CARD_MAP[me.defId].name,
          atkSide: a.atkSide, defSide: a.defSide, atk: a.atk, def: a.def, lower: lowerWins || undefined,
        });
      }
    }
    // 雷擊：從贏得了的目標中隨機挑一名
    if (!forced && mine.some((h) => h.pickOne) && wins.length > 1) wins.splice(0, wins.length, this.pick(wins)!);

    // 同時翻面（斬除：改成讓目標離場；斬襲：比點過的目標都離場）
    const flipped: number[] = [];
    const sides: Side[] = [];
    const removeWins = !forced && mine.some((h) => h.removeInsteadOfFlip);
    const removeAll = !forced && mine.some((h) => h.removeAttacked);
    if (removeWins || removeAll) {
      for (const a of removeAll ? attacks : wins) if (a.target !== reversedBy) this.leave(a.target);
      if (reversedBy !== null && this.s.board[reversedBy]) this.flip(cell, this.s.board[reversedBy]!.owner, reversedBy, { attack: true, combo: true });
      return [];
    }
    const flippedCards: CardInstance[] = [];
    for (const a of wins) {
      const target = this.s.board[a.target];
      if (!target || target.owner !== victim) continue;
      if (this.flip(a.target, attacker, cell, { attack: true, cmp: compares.get(a) })) {
        flipped.push(a.target);
        sides.push(a.atkSide);
        flippedCards.push(target);
      }
    }
    // 翻面引發的技能可能讓牌離場、收回手牌或被替換（詐屍），只保留原本那張牌仍在場、仍屬攻擊方的格子
    for (let i = flipped.length - 1; i >= 0; i--) {
      const c = this.s.board[flipped[i]];
      if (c !== flippedCards[i] || c.owner !== attacker) {
        flippedCards.splice(i, 1);
        flipped.splice(i, 1);
        sides.splice(i, 1);
      }
    }
    if (reversedBy !== null && this.s.board[reversedBy]) this.flip(cell, this.s.board[reversedBy]!.owner, reversedBy, { attack: true, combo: true });
    // 業報等：被攻擊後仍沒被翻走的牌
    for (const a of attacks) {
      if (a.target !== reversedBy && this.s.board[a.target]?.owner === victim) this.each(a.target, (h) => h.onAttacked?.(this, a.target, cell));
    }
    if (forced) return flipped;

    // 戰後：仍是自己的牌才發動
    if (this.s.board[cell]?.owner === attacker) {
      const hit = attacks.map((a) => a.target);
      const me = this.s.board[cell];
      // 和 each() 一樣：前一個戰後技能讓這張牌移動、離場或換邊（例如武聖後退）之後，其餘的就不再發動。
      // 原格重新登場（雁鶴）時牌仍在原位，這裡不會中斷
      for (const h of mine) {
        if (this.s.board[cell] !== me || me.owner !== attacker) break;
        h.afterAttack?.(this, cell, flipped, sides, entering, hit);
      }
    }
    // 協同：相鄰友軍翻轉其他牌之後；協戰：任一友軍翻轉其他牌之後
    if (flipped.length) {
      for (const n of adjacentCells(cell)) {
        if (this.s.board[n]?.owner === attacker) this.each(n, (h) => h.onAllyFlips?.(this, n, cell));
      }
      for (let n = 0; n < 9; n++) {
        if (n !== cell && this.s.board[n]?.owner === attacker) this.each(n, (h) => h.onFriendlyFlips?.(this, n, cell));
      }
    }
    return flipped;
  }
}

/** 可以出牌的格子：受【嘲諷】影響時，只要嘲諷者旁邊還有空格，就只能放在它旁邊 */
export function legalCells(s: GameState): number[] {
  const empty = [...Array(9).keys()].filter((c) => !s.board[c]);
  const by = s.effects[s.turn].tauntBy;
  const at = by ? s.board.findIndex((c) => c?.uid === by) : -1;
  if (at < 0) return empty;
  const near = empty.filter((c) => adjacentCells(at).includes(c));
  return near.length ? near : empty;
}

export function legalMoves(s: GameState): Move[] {
  if (s.finished) return [];
  const moves: Move[] = [];
  const hand = s.hands[s.turn];
  const cells = legalCells(s);
  for (let h = 0; h < hand.length; h++) for (const c of cells) moves.push({ handIndex: h, cell: c });
  return moves;
}

/** 執行一步，回傳新狀態與事件（不修改原狀態） */
export function applyMove(prev: GameState, move: Move): { state: GameState; events: GameEvent[] } {
  const s = cloneState(prev);
  const events: GameEvent[] = [];
  const r = new Resolver(s, events);
  const p = s.turn;
  if (s.finished) throw new Error('遊戲已結束');
  if (s.board[move.cell]) throw new Error('這格已經有卡');
  if (!legalCells(s).includes(move.cell)) throw new Error('受【嘲諷】影響，必須打在嘲諷者的相鄰格');
  const card = s.hands[p][move.handIndex];
  if (!card) throw new Error('手牌不存在');

  // 1. 回合開始已在上一手結束時處理（beginTurn），玩家選牌前就看得到結果

  // 2. 出牌
  s.hands[p].splice(move.handIndex, 1);
  card.owner = p;
  card.placedAt = s.turnNo;
  s.board[move.cell] = card;
  events.push({ type: 'place', player: p, cell: move.cell, uid: card.uid });
  if (s.effects[p].nextCardDefects) {
    s.effects[p].nextCardDefects = false;
    card.owner = other(p);
    events.push({ type: 'skill', uid: card.uid, owner: card.owner, text: `${CARD_MAP[card.defId].name} 受【結姻】影響，登場即倒戈` });
  }
  const fx = s.effects[p];
  if (fx.nextCardBonus) {
    const n = fx.nextCardBonus;
    fx.nextCardBonus = 0;
    r.adjust(card, n);
    events.push({ type: 'skill', uid: card.uid, owner: card.owner, text: `${CARD_MAP[card.defId].name} 受【悲憤】影響，四邊各 +${n}` });
  }
  if (fx.silenceNextBy) {
    const forever = fx.silenceNextForever;
    fx.silenceNextBy = 0;
    fx.silenceNextForever = false;
    r.addStatus(card, forever ? { kind: 'silence', n: 1 } : { kind: 'silence', n: 1, until: { player: p, phase: 'end' } });
    events.push({ type: 'skill', uid: card.uid, owner: card.owner, text: `${CARD_MAP[card.defId].name} 受【${forever ? '禁言' : '禁聲'}】影響，${forever ? '' : '本回合'}技能失效` });
  }
  // 陣營加成・吳：開局是第一張登場的吳將，終盤是最後一張手牌
  if (card.owner === p) {
    const wuOpen = isGeneral(card) && CARD_MAP[card.defId].faction === 'wu' ? r.bonusOf(p, 'wu', 'opening') : null;
    const wuFull = !s.hands[p].length ? r.bonusOf(p, 'wu', 'full') : null;
    const wu = wuOpen ?? wuFull;
    if (wu) {
      r.adjust(card, 1);
      r.useBonus(p, wu, card.uid, `${CARD_MAP[card.defId].name} 四邊各 +1`);
    }
  }
  fx.tauntBy = 0;
  if (fx.noAttackNextBy) {
    fx.noAttackNextBy = 0;
    r.addStatus(card, { kind: 'noattack', n: 1, until: { player: p, phase: 'end' } });
    events.push({ type: 'skill', uid: card.uid, owner: card.owner, text: `${CARD_MAP[card.defId].name} 受【締盟】影響，本回合不能進攻` });
  }
  if (fx.noAttackNearBy) {
    const by = fx.noAttackNearBy;
    fx.noAttackNearBy = 0;
    if (adjacentCells(move.cell).some((n) => s.board[n]?.uid === by)) {
      r.addStatus(card, { kind: 'noattack', n: 1, until: { player: p, phase: 'end' } });
      events.push({ type: 'skill', uid: card.uid, owner: card.owner, text: `${CARD_MAP[card.defId].name} 受【締約】影響，本回合不能進攻` });
    }
  }

  // 3. 其他牌的反應
  let intercepted = false;
  // 進場的牌可能被反應技能換位（機進），所以每次都重新找它的位置；被移走（離場、收回）就不再有後續
  const where = () => s.board.indexOf(card);
  const others = s.board.filter((c): c is CardInstance => !!c && c !== card);
  for (const other of others) {
    if (intercepted || where() < 0) break;
    const cell = s.board.indexOf(other);
    if (cell < 0) continue;
    r.each(cell, (h) => {
      if (intercepted) return;
      if (h.onOtherEnter?.(r, cell, where()) || where() < 0) intercepted = true;
    });
  }

  // 4、5. 登場技能與比點（登場技能可能讓這張牌移動，例如奇襲、衝陣）
  if (!intercepted && where() >= 0) {
    let skipAttack = false;
    r.deferSilenced(() =>
      r.each(where(), (h) => {
        if (h.onEnter?.(r, where()) === 'skipAttack') skipAttack = true;
      }),
    );
    if (!skipAttack && where() >= 0) r.attack(where(), { entering: true });
  }

  // 6. 回合結束
  for (let cell = 0; cell < 9; cell++) {
    if (s.board[cell]?.owner === p) r.each(cell, (h) => h.onTurnEnd?.(r, cell));
  }
  for (let cell = 0; cell < 9; cell++) {
    if (s.board[cell]?.owner === other(p)) r.each(cell, (h) => h.onOpponentTurnEnd?.(r, cell));
  }
  r.expire(p, 'end');
  fx.lastPlayedUid = card.uid;

  s.turnNo++;
  // 只有一方沒有手牌時，由另一方繼續出牌；洛神讓出牌方再出一次
  const extra = fx.extraTurn && s.hands[p].length > 0;
  fx.extraTurn = false;
  s.turn = extra ? p : s.hands[other(p)].length ? other(p) : p;
  nextTurn(r);
  return { state: s, events };
}

/**
 * 整局步數上限。技能把牌送回手牌（例如護援）可能讓對局永遠打不完，到上限就照當下盤面計分。
 * 2026-12-11 以隨機牌組、隨機等級、隨機出牌模擬 5000 局，正常對局最長 14 步，上限取兩倍以上。
 */
export const MAX_TURNS = 30;

/** 對局是否結束：棋盤填滿、雙方都沒有手牌，或到了步數上限 */
const isOver = (s: GameState) =>
  s.board.every((c) => c !== null) || (!s.hands[0].length && !s.hands[1].length) || s.turnNo >= MAX_TURNS;

/**
 * 進入 s.turn 的回合：先檢查是否結束，再處理回合開始的效果。
 * 回合開始的技能可能棄掉、抽進手牌或改變棋盤，所以在玩家選牌之前處理，
 * 出牌時的手牌編號與格子才會對應到玩家看到的局面。
 * 回合開始後出牌方沒有手牌時（例如被棄光），改由對方出牌並處理對方的回合開始。
 */
function nextTurn(r: Resolver) {
  const s = r.s;
  for (let tries = 0; tries < 2; tries++) {
    s.finished = isOver(s);
    if (s.finished) break;
    if (!s.hands[s.turn].length) s.turn = other(s.turn);
    beginTurn(r, s.turn);
    s.finished = isOver(s);
    if (s.finished || s.hands[s.turn].length) break;
  }
  if (!s.finished && !s.hands[s.turn].length) s.turn = other(s.turn);
  if (s.finished) {
    // 因步數上限結束（棋盤沒滿、還有手牌）時寫進戰報
    if (s.turnNo >= MAX_TURNS && s.board.some((c) => c === null) && (s.hands[0].length || s.hands[1].length))
      r.events.push({ type: 'turnLimit', limit: MAX_TURNS });
    for (let cell = 0; cell < 9; cell++) if (s.board[cell]) r.each(cell, (h) => h.onGameEnd?.(r, cell));
  }
}

/** 回合開始：狀態到期、對手的敵回合起始技能、業炎倒數、己方的回合開始技能、終盤陣營加成 */
function beginTurn(r: Resolver, p: Player) {
  const s = r.s;
  r.expire(p, 'start');
  for (let cell = 0; cell < 9; cell++) {
    if (s.board[cell]?.owner === other(p)) r.each(cell, (h) => h.onOpponentTurnStart?.(r, cell));
  }
  for (const c of s.board) {
    const fire = c?.owner === p ? c.statuses.find((st) => st.kind === 'yeyan') : undefined;
    if (fire && --fire.n <= 0) c!.statuses = c!.statuses.filter((st) => st !== fire);
  }
  for (let cell = 0; cell < 9; cell++) {
    if (s.board[cell]?.owner === p) r.each(cell, (h) => h.onTurnStart?.(r, cell));
  }
  r.endgameBonus(p);
}

/** 分數 = 場上自己的牌（不含工事）+ 手上剩下的牌 */
export function score(s: GameState, p: Player): number {
  return s.board.filter((c) => c && c.owner === p && !CARD_MAP[c.defId].structure).length + s.hands[p].length;
}

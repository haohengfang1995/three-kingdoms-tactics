import { CARD_MAP, FACTION_NAME } from '../engine/cards';
import { DECK_SIZE } from '../engine/engine';
import { levelArtOf, levelOf, MAX_LEVEL } from '../engine/levels';
import { skillCategories } from '../engine/skill-categories';
import { isImplemented } from '../engine/skills';
import { DUEL_LEVEL } from '../duel/protocol';
import { applyBreakthrough, BREAKTHROUGH_COST, breakthroughProblem, buyBreakthrough, TUNE_RANGE, tuneInfo, upgradeCard, upgradeCost } from '../profile/economy';
import { app, nav, onAction } from './app';
import { cardHtml, categoryTags } from './card-view';
import { esc, fmt, localSet, SIDE_LABEL, sum } from './html';
import { deck, fakeCard, levelFor, rules, store, toggleChosen } from './modes';
import { CARD_ART } from './portraits';

/** 武將詳情：各等級的點數與技能、升級與突破。疊在選將畫面上 */

export const detail = {
  /** 打開中的武將；null 表示沒有打開 */
  id: null as string | null,
  level: 1,
  /** 升級、突破的結果訊息 */
  msg: '',
};

export function openDetail(id: string) {
  detail.id = id;
  detail.level = levelFor(id);
  detail.msg = '';
}

export function detailHtml(id: string): string {
  const def = CARD_MAP[id];
  const lv = detail.level;
  const data = levelOf(id, lv);
  const prev = lv > 1 ? levelOf(id, lv - 1) : null;
  const on = deck.chosen.includes(id);
  const full = !on && deck.chosen.length >= DECK_SIZE;

  const dots = Array.from({ length: MAX_LEVEL }, (_, i) => {
    const l = i + 1;
    const set = !!levelOf(id, l);
    return `<button class="lv-dot ${l === lv ? 'on' : ''} ${set ? '' : 'unset'}" data-action="detail-level" data-lv="${l}" aria-label="Lv${l}">Lv${l}</button>`;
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
    return `<tr class="${l === lv ? 'on' : ''}" data-action="detail-level" data-lv="${l}"><th>Lv${l}</th>${cells}</tr>`;
  }).join('');

  const note = deck.mode === 'duel'
    ? `好友對戰：一律使用 Lv${DUEL_LEVEL}。`
    : deck.mode === 'dev' ? `開發者模式：對戰使用 Lv${levelFor(id)}。` : `你的${def.name}目前是 Lv${levelFor(id)}，對戰使用這個等級。`;

  return `<div class="overlay detail-overlay" id="detail-overlay" data-action="detail-backdrop">
    <div class="detail" role="dialog" aria-modal="true" aria-label="${def.name} 詳情">
      <div class="detail-top">
        <div><b class="pick-name">${def.name}</b> <span class="fac fac-${def.faction}">${FACTION_NAME[def.faction]}</span></div>
        <button class="ghost small" id="detail-close" data-action="detail-close" aria-label="關閉">✕</button>
      </div>
      <div class="lv-nav">
        <button class="lv-arrow" id="lv-prev" data-action="detail-level" data-lv="${lv - 1}" ${lv <= 1 ? 'disabled' : ''} aria-label="上一級">‹</button>
        <div class="lv-dots">${dots}</div>
        <button class="lv-arrow" id="lv-next" data-action="detail-level" data-lv="${lv + 1}" ${lv >= MAX_LEVEL ? 'disabled' : ''} aria-label="下一級">›</button>
      </div>
      <div class="detail-body" id="detail-body">${body}</div>
      <div class="lv-table-wrap"><table class="lv-table">
        <thead><tr><th></th><th>上</th><th>右</th><th>下</th><th>左</th><th>總和</th><th>技能</th></tr></thead>
        <tbody>${table}</tbody>
      </table></div>
      <p class="battle-note">${note}</p>
      ${growthHtml(id)}
      ${deck.mode === 'dev' ? `<button class="ghost detail-pick" id="detail-setlv" data-action="detail-setlv" ${levelFor(id) === lv ? 'disabled' : ''}>對戰改用 Lv${lv}</button>` : ''}
      <button class="primary detail-pick" id="detail-pick" data-action="detail-pick" ${full ? 'disabled' : ''}>${on ? '移出陣容' : full ? '陣容已滿' : '加入陣容'}</button>
    </div>
  </div>`;
}

/** 詳情下方的養成區：升級，Lv5 時改為突破。用全部武將的模式與沒有擁有的武將不顯示 */
function growthHtml(id: string): string {
  const { profile } = deck;
  const owned = profile.collection[id];
  if (rules().allCards || !owned) return '';
  const msg = detail.msg ? `<p class="growth-msg">${esc(detail.msg)}</p>` : '';
  const info = tuneInfo(profile, id);
  if (!info) {
    const cost = upgradeCost(profile, id);
    if (cost === null) return '';
    const lack = profile.gold < cost;
    return `<div class="growth">
      ${msg}
      <button class="primary detail-pick" id="upgrade" data-action="upgrade" ${lack ? 'disabled' : ''}>升級到 Lv${owned.level + 1}（${cost} 金幣）</button>
      <p class="battle-note">持有金幣 ${profile.gold}${lack ? `，還差 ${cost - profile.gold}` : ''}</p>
    </div>`;
  }
  const sides = info.current.map((v, i) => {
    const problem = breakthroughProblem(profile, id, i);
    const d = v - info.base[i];
    const delta = d > 0 ? `<i class="up">+${d}</i>` : d < 0 ? `<i class="down">−${-d}</i>` : '';
    return `<div class="tune-side">
      <span class="tune-label">${SIDE_LABEL[i]}</span><b>${fmt(v)}</b>${delta}
      <small>${fmt(info.min[i])}～${fmt(info.max[i])}</small>
      <button class="ghost small" data-action="tune" data-tune="${i}" ${problem ? `disabled title="${problem}"` : ''}>＋1</button>
    </div>`;
  }).join('');
  return `<div class="growth">
    <h4>突破 <small>持有道具 ${profile.inventory.breakthrough} 個 · 金幣 ${profile.gold}</small></h4>
    <p class="battle-note">選一邊加 1，其他三邊中還沒到下限的隨機一邊扣 1，四邊總和不變。每邊可調整到 Lv5 基礎值 ±${TUNE_RANGE}（限 1～10）。</p>
    <div class="tune-grid">${sides}</div>
    ${msg}
    <button class="ghost detail-pick" id="buy-bt" data-action="buy-breakthrough" ${profile.gold < BREAKTHROUGH_COST ? 'disabled' : ''}>購買突破道具（${BREAKTHROUGH_COST} 金幣）</button>
  </div>`;
}

// ───────── 操作 ─────────

function setLevel(l: number) {
  if (!detail.id) return;
  detail.level = Math.max(1, Math.min(MAX_LEVEL, l));
  nav.refreshMenu();
}

function close() {
  detail.id = null;
  nav.refreshMenu();
}

onAction('detail-backdrop', (el, ev) => {
  // 只有點在對話框外面（遮罩本身）才關閉
  if (ev.target === el) close();
});
onAction('detail-close', close);
onAction('detail-level', (el) => setLevel(Number(el.dataset.lv)));
onAction('detail-setlv', () => {
  deck.devLevels = { ...deck.devLevels, [detail.id!]: detail.level };
  localSet('devLevels', JSON.stringify(deck.devLevels));
  nav.refreshMenu();
});
onAction('detail-pick', () => {
  toggleChosen(detail.id!);
  nav.refreshMenu();
});
onAction('upgrade', () => {
  const r = upgradeCard(deck.profile, detail.id!);
  if ('error' in r) detail.msg = r.error;
  else {
    detail.level = levelFor(detail.id!);
    detail.msg = `升級到 Lv${detail.level}，花費 ${r.cost} 金幣`;
    store.save(deck.profile);
  }
  nav.refreshMenu();
});
onAction('buy-breakthrough', () => {
  detail.msg = buyBreakthrough(deck.profile) ? `買了 1 個突破道具，剩下 ${deck.profile.gold} 金幣` : '金幣不足';
  store.save(deck.profile);
  nav.refreshMenu();
});
onAction('tune', (el) => {
  const side = Number(el.dataset.tune);
  const r = applyBreakthrough(deck.profile, detail.id!, side);
  if ('error' in r) detail.msg = r.error;
  else {
    detail.msg = `${SIDE_LABEL[side]} +1，${SIDE_LABEL[r.lowered]} −1`;
    store.save(deck.profile);
  }
  nav.refreshMenu();
});

window.addEventListener('keydown', (e) => {
  if (!detail.id) return;
  if (e.key === 'ArrowLeft') setLevel(detail.level - 1);
  else if (e.key === 'ArrowRight') setLevel(detail.level + 1);
  else if (e.key === 'Escape') close();
});

// 手機左右滑動切換等級
let x0: number | null = null;
app.addEventListener('touchstart', (e) => {
  x0 = (e.target as Element).closest('#detail-body') ? e.touches[0].clientX : null;
}, { passive: true });
app.addEventListener('touchend', (e) => {
  if (x0 === null) return;
  const dx = e.changedTouches[0].clientX - x0;
  x0 = null;
  if (dx > 40) setLevel(detail.level - 1);
  else if (dx < -40) setLevel(detail.level + 1);
});

import { CARDS, FACTION_NAME } from '../engine/cards';
import { BONUS_MIN, BONUS_TEXT, DRAW_FALLBACK_TEXT } from '../engine/factions';
import { levelOf } from '../engine/levels';
import { SKILL_CATEGORIES, skillEntries, type SkillCategory, type SkillEntry } from '../engine/skill-categories';

/**
 * 遊戲說明視窗：規則、技能分類（全部技能清單，可搜尋）、狀態圖示。
 * 畫在 #app 外面的獨立容器，選將與對戰畫面重畫時不會被關掉。
 */
export type HelpTab = 'rules' | 'skills' | 'status';

export interface HelpContext {
  /** 好友對戰：規則改寫成好友對戰的版本 */
  duel: boolean;
  duelLevel: number;
  /** 狀態圖示：縮寫與說明 */
  statuses: [string, string][];
}

const TABS: [HelpTab, string][] = [['rules', '規則'], ['skills', '技能'], ['status', '狀態圖示']];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const categoryTags = (cats: readonly SkillCategory[]) => cats.map((c) => `<span class="stype">${c}</span>`).join('');

let root: HTMLElement | null = null;
let tab: HelpTab = 'rules';
let ctx: HelpContext;
let entries: SkillEntry[] | null = null;

export function openHelp(context: HelpContext, start: HelpTab = tab) {
  ctx = context;
  tab = start;
  if (!root) {
    root = document.createElement('div');
    document.body.appendChild(root);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && root?.innerHTML) closeHelp();
    });
  }
  render();
}

export function closeHelp() {
  if (root) root.innerHTML = '';
}

export const helpOpen = () => !!root?.innerHTML;

function rulesHtml(): string {
  const deck = ctx.duel
    ? `每人帶 8 名武將，同一名武將只能放一張，一律 Lv${ctx.duelLevel}。`
    : '每人帶 8 名武將，不足時可放「士兵」補位。';
  const info = ctx.duel ? '對手的牌組名單和手牌都看不到。' : '對手的牌組名單公開，手牌看不到。';
  const factions = (['wei', 'shu', 'wu', 'qun'] as const).map((f) => `<tr>
      <th>${FACTION_NAME[f]}</th>
      <td>${esc(BONUS_TEXT[f].opening)}</td>
      <td>${esc(BONUS_TEXT[f].full)}${f === 'shu' ? `<small>（${esc(DRAW_FALLBACK_TEXT)}）</small>` : ''}</td>
    </tr>`).join('');
  return `<div class="help-rules">
    <h4>牌組與手牌</h4>
    <p>${deck}開局隨機拿 5 張當手牌，其餘 3 張是牌庫，只能靠技能抽。${info}</p>
    <h4>出牌與翻面</h4>
    <p>雙方輪流把一張手牌放進 3×3 棋盤的空格。新放下的卡會和上下左右的敵卡比點數，<b>朝向對方的那一邊點數較大，就把對方翻成自己的</b>。卡片四邊的數字就是點數，A 代表 10。</p>
    <p>技能可能改變比點的方式，例如改比最弱的邊、點數低的一方勝，或攻擊不相鄰的格子。各技能何時發動，請看「技能」分頁。</p>
    <h4>勝負</h4>
    <p>棋盤填滿，或雙方都沒牌可出時結束。場上自己的卡（工事不算）加上手上剩的卡，比較多的一方獲勝。</p>
    <h4>陣營加成</h4>
    <p>牌組有 ${BONUS_MIN}～7 名同陣營武將時發動「開局」效果；8 名全同陣營時改成「終盤」效果，兩者不疊加，每局只發動一次。士兵不算陣營。</p>
    <table class="help-table"><thead><tr><th></th><th>開局（${BONUS_MIN}～7 名）</th><th>終盤（8 名）</th></tr></thead><tbody>${factions}</tbody></table>
  </div>`;
}

function skillsHtml(): string {
  entries ??= skillEntries(CARDS, (id, lv) => levelOf(id, lv)?.skills ?? []);
  const cats = SKILL_CATEGORIES.map((c) => {
    const list = entries!
      .filter((e) => e.categories.includes(c.name))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'))
      .map((e) => {
        const others = e.categories.filter((x) => x !== c.name);
        const search = `${e.name} ${e.owners.join(' ')} ${e.desc}`.toLowerCase();
        return `<li data-search="${esc(search)}"><details>
          <summary><b>【${esc(e.name)}】</b><small>${esc(e.owners.join('、'))}</small></summary>
          <div class="help-skill-desc">${others.length ? `也屬於 ${categoryTags(others)}<br>` : ''}${esc(e.desc)}</div>
        </details></li>`;
      }).join('');
    return `<details class="help-cat">
      <summary><span class="stype">${c.name}</span>${esc(c.desc)}<small class="help-count">${entries!.filter((e) => e.categories.includes(c.name)).length}</small></summary>
      <ul>${list}</ul>
    </details>`;
  }).join('');
  return `<p class="help-note">技能依「什麼時候發動」分類，一個技能可能屬於好幾類。分類看的是發動時機，不是效果，例如【據守】是登場時取得抵抗翻面的狀態，所以歸在「登場」。</p>
    <input type="search" id="help-search" placeholder="搜尋技能、武將或效果" autocomplete="off" />
    <p class="help-note" id="help-result" hidden></p>
    <div class="help-cats">${cats}</div>`;
}

function statusHtml(): string {
  const rows = ctx.statuses.map(([short, desc]) => `<li><span class="help-status">${esc(short)}</span>${esc(desc)}</li>`).join('');
  return `<p class="help-note">卡片右上角的小字是目前身上的狀態。對戰中點一下卡片，下方會顯示完整說明。</p><ul class="help-statuses">${rows}</ul>`;
}

function render() {
  if (!root) return;
  const body = tab === 'rules' ? rulesHtml() : tab === 'skills' ? skillsHtml() : statusHtml();
  root.innerHTML = `<div class="overlay detail-overlay help-overlay" id="help-overlay">
    <div class="detail help" role="dialog" aria-modal="true" aria-label="遊戲說明">
      <div class="detail-top"><b class="pick-name">遊戲說明</b><button class="ghost small" id="help-close" aria-label="關閉">✕</button></div>
      <div class="seg help-tabs">${TABS.map(([t, label]) => `<button data-help-tab="${t}" class="${t === tab ? 'on' : ''}">${label}</button>`).join('')}</div>
      <div class="help-body">${body}</div>
    </div>
  </div>`;
  const overlay = root.querySelector<HTMLElement>('#help-overlay')!;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeHelp(); });
  root.querySelector('#help-close')!.addEventListener('click', closeHelp);
  root.querySelectorAll<HTMLButtonElement>('[data-help-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset.helpTab as HelpTab;
      render();
    }),
  );
  const search = root.querySelector<HTMLInputElement>('#help-search');
  search?.addEventListener('input', () => filterSkills(search.value));
}

/** 搜尋只隱藏不符合的項目，不重畫，輸入框才不會失去焦點 */
function filterSkills(raw: string) {
  const q = raw.trim().toLowerCase();
  let total = 0;
  root!.querySelectorAll<HTMLDetailsElement>('.help-cat').forEach((cat) => {
    let shown = 0;
    cat.querySelectorAll<HTMLLIElement>('li[data-search]').forEach((li) => {
      const hit = !q || li.dataset.search!.includes(q);
      li.hidden = !hit;
      if (hit) shown++;
    });
    cat.hidden = !!q && !shown;
    cat.open = !!q && shown > 0;
    cat.querySelector('.help-count')!.textContent = String(shown);
    total += shown;
  });
  const result = root!.querySelector<HTMLElement>('#help-result')!;
  result.hidden = !q;
  result.textContent = total ? `找到 ${total} 筆（同一技能屬於多類時會重複計算）` : '找不到符合的技能';
}

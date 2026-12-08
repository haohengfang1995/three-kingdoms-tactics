import type { Player } from '../engine/types';

/**
 * 畫面的骨架：根節點、目前的畫面與視角、事件委派。
 *
 * 畫面用 innerHTML 整段重畫，事件不綁在個別元素上，而是在 #app 上各綁一次：
 * 元素用 data-action 標示動作（data-input 標示輸入框），由 onAction／onInput 登記的處理函式執行。
 */
export const app = document.getElementById('app')!;

export const view = {
  /** 目前顯示的畫面：伺服器訊息依此決定要重畫哪一個 */
  screen: 'menu' as 'menu' | 'game',
  /** 畫面上的「我方」與「對手」：對電腦時固定是 0 和 1，好友對戰時依伺服器分配的座位 */
  me: 0 as Player,
  foe: 1 as Player,
};

export function setSeat(me: Player) {
  view.me = me;
  view.foe = (1 - me) as Player;
}

/**
 * 畫面切換。各畫面模組在載入時填入實作，模組之間不必互相 import 就能切換畫面。
 * menu：重畫選將畫面（捲到頂端）；refreshMenu：重畫並保留捲動位置；game：重畫對戰畫面。
 */
export const nav = {
  menu: () => {},
  refreshMenu: () => {},
  game: () => {},
};

type ActionHandler = (el: HTMLElement, ev: Event) => void;
const actions = new Map<string, ActionHandler>();
const inputs = new Map<string, (el: HTMLInputElement) => void>();

export function onAction(name: string, fn: ActionHandler) {
  if (actions.has(name)) throw new Error(`重複登記的動作：${name}`);
  actions.set(name, fn);
}
export function onInput(name: string, fn: (el: HTMLInputElement) => void) {
  inputs.set(name, fn);
}

app.addEventListener('click', (ev) => {
  const el = (ev.target as Element).closest<HTMLElement>('[data-action]');
  if (!el || !app.contains(el) || (el as HTMLButtonElement).disabled) return;
  actions.get(el.dataset.action!)?.(el, ev);
});
app.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.dataset.input) inputs.get(el.dataset.input)?.(el);
});

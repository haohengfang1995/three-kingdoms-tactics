/** 畫面共用的小工具：HTML 跳脫、點數格式、本機儲存 */

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 四邊名稱，順序與 Side（上右下左）相同 */
export const SIDE_LABEL = ['上', '右', '下', '左'];
/** 棋盤九格的名稱 */
export const CELL_NAME = ['左上', '上方', '右上', '左方', '中央', '右方', '左下', '下方', '右下'];

/** 點數顯示：10～13 顯示為 A、J、Q、K（上限 13） */
const FACE: Record<number, string> = { 10: 'A', 11: 'J', 12: 'Q', 13: 'K' };
export const fmt = (v: number) => FACE[v] ?? String(v);
export const sum = (xs: readonly number[]) => xs.reduce((x, y) => x + y, 0);

/** localStorage 不能用時（私密瀏覽等）不報錯 */
export function localGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
export function localSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
}
export function loadJson<T>(k: string, fallback: T): T {
  try {
    return (JSON.parse(localGet(k) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

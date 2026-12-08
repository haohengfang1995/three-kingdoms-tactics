import { CARD_MAP } from '../engine/cards';
import { levelOf, MAX_LEVEL } from '../engine/levels';
import type { Stats } from '../engine/types';
import type { Level, PlayerProfile } from './profile';

/*
 * 金幣用途：升級、突破道具、每日登入。設計見 docs/progression-design.md。
 * 數值都是草案，集中在這裡方便調整。所有函式直接修改 profile，由呼叫端存檔。
 */

/** 升級價格（草案）：key 為目前等級，例如 UPGRADE_COST[1] 是 Lv1→Lv2 */
export const UPGRADE_COST: Record<number, number> = { 1: 200, 2: 400, 3: 800, 4: 1500 };
/** 突破道具單價（草案） */
export const BREAKTHROUGH_COST = 300;
/** 每日登入金幣（草案） */
export const DAILY_GOLD = 100;
/** 突破時每一邊可偏離 Lv5 基礎值的範圍 */
export const TUNE_RANGE = 2;

/** 升到下一級的價格；已是 Lv5 或沒有擁有時回傳 null */
export function upgradeCost(p: PlayerProfile, id: string): number | null {
  const owned = p.collection[id];
  if (!owned || owned.level >= MAX_LEVEL) return null;
  return UPGRADE_COST[owned.level] ?? null;
}

/** 升級一次；成功回傳花費的金幣，否則回傳原因 */
export function upgradeCard(p: PlayerProfile, id: string): { cost: number } | { error: string } {
  const owned = p.collection[id];
  if (!owned) return { error: `尚未擁有 ${CARD_MAP[id]?.name ?? id}` };
  const cost = upgradeCost(p, id);
  if (cost === null) return { error: '已經是最高等級' };
  if (!levelOf(id, owned.level + 1)) return { error: `Lv${owned.level + 1} 的資料還沒設定` };
  if (p.gold < cost) return { error: `金幣不足（需要 ${cost}）` };
  p.gold -= cost;
  owned.level = (owned.level + 1) as Level;
  return { cost };
}

/** 購買突破道具；成功回傳 true */
export function buyBreakthrough(p: PlayerProfile, count = 1): boolean {
  const cost = BREAKTHROUGH_COST * count;
  if (count < 1 || p.gold < cost) return false;
  p.gold -= cost;
  p.inventory.breakthrough += count;
  return true;
}

/** 突破的資訊：Lv5 基礎值、目前值與每一邊的上下限；不是擁有的 Lv5 武將回傳 null */
export function tuneInfo(p: PlayerProfile, id: string): { base: Stats; current: Stats; min: Stats; max: Stats } | null {
  const owned = p.collection[id];
  const lv5 = levelOf(id, MAX_LEVEL);
  if (!owned || owned.level !== MAX_LEVEL || !lv5) return null;
  const base = lv5.stats;
  const map = (f: (v: number, i: number) => number) => base.map(f) as Stats;
  return {
    base,
    current: map((v, i) => v + owned.tune[i]),
    min: map((v) => Math.max(1, v - TUNE_RANGE)),
    max: map((v) => Math.min(10, v + TUNE_RANGE)),
  };
}

/** 這一邊現在能不能加點；可以回傳 null，否則回傳原因 */
export function breakthroughProblem(p: PlayerProfile, id: string, side: number): string | null {
  const info = tuneInfo(p, id);
  if (!info) return '只能用在 Lv5 的武將';
  if (p.inventory.breakthrough < 1) return '沒有突破道具';
  if (info.current[side] >= info.max[side]) return '這一邊已到上限';
  if (!info.current.some((v, i) => i !== side && v > info.min[i])) return '其他三邊都已到下限';
  return null;
}

/**
 * 使用一次突破道具：選定的一邊 +1，其他三邊中還沒到下限的隨機一邊 −1。
 * 成功回傳被扣點的邊，否則回傳原因（不消耗道具）。
 */
export function applyBreakthrough(p: PlayerProfile, id: string, side: number, rng = Math.random): { lowered: number } | { error: string } {
  const problem = breakthroughProblem(p, id, side);
  if (problem) return { error: problem };
  const info = tuneInfo(p, id)!;
  const candidates = [0, 1, 2, 3].filter((i) => i !== side && info.current[i] > info.min[i]);
  const lowered = candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))];
  const tune = [...p.collection[id].tune] as Stats;
  tune[side] += 1;
  tune[lowered] -= 1;
  p.collection[id].tune = tune;
  p.inventory.breakthrough -= 1;
  return { lowered };
}

/** 本地時間的日期字串 YYYY-MM-DD */
export function localDate(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const canClaimDaily = (p: PlayerProfile, now = new Date()) => p.lastDaily !== localDate(now);

/** 領取每日登入金幣；今天已領過回傳 0 */
export function claimDaily(p: PlayerProfile, now = new Date()): number {
  if (!canClaimDaily(p, now)) return 0;
  p.lastDaily = localDate(now);
  p.gold += DAILY_GOLD;
  return DAILY_GOLD;
}

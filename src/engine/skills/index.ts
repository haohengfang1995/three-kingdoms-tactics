import type { SkillHandler } from '../skill-kit';
import { ENTER_SKILLS } from './enter';
import { ATTACK_SKILLS } from './attack';
import { AFTER_ATTACK_SKILLS } from './after-attack';
import { DEFENSE_SKILLS } from './defense';
import { FLIPPED_SKILLS } from './flipped';
import { TURN_SKILLS } from './turn';
import { OTHERS_ENTER_SKILLS } from './others-enter';
import { OTHERS_FLIPPED_SKILLS } from './others-flipped';
import { BOARD_EVENTS_SKILLS } from './board-events';
import { PASSIVE_SKILLS } from './passive';

export type { Attack, SkillContext, SkillHandler } from '../skill-kit';

/*
 * 技能註冊表：以參考技能 ID（docs/allskills.md、level-skill-supplements.ts）對應效果。
 * 武將某等級擁有哪些技能由 levels.ts 的 levelOf(id, level) 決定，引擎在各個時機呼叫這裡的處理函式。
 * 註冊表沒有的 ID 視為未實作，在對戰中不發動，畫面會標示「未實作」。
 *
 * 技能依分類分檔（enter.ts、attack.ts……），共用的產生函式在 factories.ts，型別與小工具在 ../skill-kit.ts。
 * 點數用語：「加 N 點／扣 N 點」指四邊各 ±N；只動某些邊時會寫明是哪幾邊。
 */
export const SKILLS: Record<string, SkillHandler> = {
  ...ENTER_SKILLS,
  ...ATTACK_SKILLS,
  ...AFTER_ATTACK_SKILLS,
  ...DEFENSE_SKILLS,
  ...FLIPPED_SKILLS,
  ...TURN_SKILLS,
  ...OTHERS_ENTER_SKILLS,
  ...OTHERS_FLIPPED_SKILLS,
  ...BOARD_EVENTS_SKILLS,
  ...PASSIVE_SKILLS,
};

export const isImplemented = (id: string | undefined): boolean => !!id && id in SKILLS;

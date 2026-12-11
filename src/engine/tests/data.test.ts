import { describe, expect, it } from 'vitest';
import { makeCard, skillIdsOf } from '../engine';
import { CARDS } from '../cards';
import { levelOf, MAX_LEVEL } from '../levels';
import { CARD_SKILL_SUPPLEMENTS } from '../level-skill-supplements';
import { isImplemented, SKILLS } from '../skills';

/* 技能與等級資料的完整性 */

describe('資料', () => {
  it('Lv1 點數與技能取自參考資料', () => {
    expect(levelOf('caocao', 1)!.stats).toEqual([5, 4, 6, 4]);
    expect(skillIdsOf(makeCard('caocao', 0))).toEqual(['1521']);
    expect(skillIdsOf(makeCard('zhangliao', 0))).toEqual(['1061', '1062']);
  });

  it('Lv1 沒有技能的武將是白板', () => {
    expect(levelOf('guanyu', 1)!.skills).toEqual([]);
  });

  it('公孫瓚不在參考表中，技能借用其他武將：協同 → 加陣勢1 → 加鐵騎', () => {
    const names = (l: number) => levelOf('gongsunzan', l)!.skills.map((k) => k.name);
    expect(names(1)).toEqual(['協同']);
    expect(names(2)).toEqual(['協同']);
    expect(names(3)).toEqual(['協同', '陣勢1']);
    expect(names(4)).toEqual(['協同', '陣勢1']);
    expect(names(5)).toEqual(['協同', '陣勢1', '鐵騎']);
    expect(skillIdsOf(makeCard('gongsunzan', 0))).toEqual(['1115']);
    expect(skillIdsOf(makeCard('gongsunzan', 0, 5))).toEqual(['1115', '1131', '1143']);
  });

  it('關興、張苞使用原創技能：Lv1 承志／承矛 → Lv3 加雪恥／爭鋒 → Lv5 再加奪刀、繼刃／破陣、繼矛', () => {
    const names = (id: string, l: number) => levelOf(id, l)!.skills.map((k) => k.name);
    expect([1, 2, 3, 4, 5].map((l) => names('guanxing', l))).toEqual([
      ['承志'], ['承志'], ['承志', '雪恥'], ['承志', '雪恥'], ['承志', '雪恥', '奪刀', '繼刃'],
    ]);
    expect([1, 2, 3, 4, 5].map((l) => names('zhangbao', l))).toEqual([
      ['承矛'], ['承矛'], ['承矛', '爭鋒'], ['承矛', '爭鋒'], ['承矛', '爭鋒', '破陣', '繼矛'],
    ]);
    expect(levelOf('guanxing', 5)!.skills.find((k) => k.id === '9003')?.upgraded).toBe(true);
    for (const id of ['9001', '9002', '9003', '9004', '9005', '9011', '9012', '9013', '9014']) expect(isImplemented(id), id).toBe(true);
  });

  it('大喬、小喬拿掉傾城、傾國：Lv1 加助戰／琴心，Lv3 起加凋謝', () => {
    const names = (id: string, l: number) => levelOf(id, l)!.skills.map((k) => k.name);
    expect([1, 2, 3, 4, 5].map((l) => names('daqiao', l))).toEqual([
      ['國色', '助戰'], ['國色', '助戰', '紅顏1'], ['國色', '助戰', '紅顏1', '凋謝'], ['國色', '助戰', '紅顏1', '凋謝'], ['國色', '助戰', '紅顏2', '凋謝'],
    ]);
    expect([1, 2, 3, 4, 5].map((l) => names('xiaoqiao', l))).toEqual([
      ['天香', '琴心'], ['天香', '琴心', '紅顏1'], ['天香', '琴心', '紅顏1', '凋謝'], ['天香', '琴心', '紅顏1', '凋謝'], ['天香', '琴心', '紅顏2', '凋謝'],
    ]);
  });

  it('註冊表的技能 ID 都出現在等級資料中', () => {
    const known = new Set<string>();
    for (const c of CARDS)
      for (let l = 1; l <= MAX_LEVEL; l++) for (const k of levelOf(c.id, l)?.skills ?? []) if (k.id) known.add(k.id);
    expect(Object.keys(SKILLS).filter((id) => /^\d+$/.test(id) && !known.has(id))).toEqual([]);
  });

    // 非數字的 ID 是工事自帶的效果（例如鐵蒺藜），不在等級資料中
  it('輸出全等級技能覆蓋率', () => {
    const ids = new Set<string>();
    for (const c of CARDS) for (let l = 1; l <= MAX_LEVEL; l++) for (const k of levelOf(c.id, l)?.skills ?? []) if (k.id) ids.add(k.id);
    console.info(`全等級技能覆蓋率：${[...ids].filter(isImplemented).length}/${ids.size}`);
  });

  it('輸出 Lv1 技能覆蓋率', () => {
    const ids = new Set(CARDS.flatMap((c) => skillIdsOf(makeCard(c.id, 0))));
    const done = [...ids].filter(isImplemented);
    console.info(`Lv1 技能覆蓋率：${done.length}/${ids.size}`);
    expect(done.length).toBeGreaterThan(0);
  });
});

describe('依武將分開的補案', () => {
  it('每名武將各有自己的技能，都已實作；畫面不顯示 ID 與「原創補案」', () => {
    for (const [ref, byCard] of Object.entries(CARD_SKILL_SUPPLEMENTS))
      for (const [card, sup] of Object.entries(byCard)) {
        const found = [1, 2, 3, 4, 5].flatMap((l) => levelOf(card, l)?.skills ?? []).find((k) => k.id === `${ref}-${card}`);
        expect(found?.name, `${card} ${ref}`).toBe(sup.name);
        expect(isImplemented(`${ref}-${card}`)).toBe(true);
      }
    for (const c of CARDS)
      for (let l = 1; l <= MAX_LEVEL; l++)
        for (const k of levelOf(c.id, l)?.skills ?? []) {
          expect(k.name).not.toMatch(/ID/);
          expect(k.desc).not.toMatch(/原創補案/);
          expect(['1192', '1195', '1403']).not.toContain(k.id);
        }
    expect(levelOf('zhanghe', 5)!.skills.map((k) => k.name)).toContain('橫陣');
  });
});

import { describe, expect, it } from 'vitest';
import { CARDS } from './cards';
import { levelOf } from './levels';
import { levelRange, SKILL_CATEGORIES, skillCategories, skillEntries } from './skill-categories';
import { SKILLS } from './skills';

describe('技能分類', () => {
  it('依引擎的發動時機自動分類', () => {
    expect(skillCategories('1195-jiaxu')).toEqual(['戰後']); // 毒計：登場翻轉敵牌後
    expect(skillCategories('1195-xunyu')).toEqual(['登場']); // 王佐
    expect(skillCategories('1169')).toEqual(['他牌登場']); // 治軍
    expect(skillCategories('nope')).toEqual([]);
  });

  it('除了沒有效果的若愚與工事，每個已實作的技能都有分類', () => {
    const none = Object.keys(SKILLS).filter((id) => !skillCategories(id).length);
    expect(none.sort()).toEqual(['1208', '1209', 'juma']);
  });

  it('每個引擎時機只屬於一個分類', () => {
    const hooks = SKILL_CATEGORIES.flatMap((c) => c.hooks);
    expect(new Set(hooks).size).toBe(hooks.length);
  });

  it('等級寫成區間', () => {
    expect(levelRange([3, 1, 2, 5])).toBe('Lv1～3、Lv5');
    expect(levelRange([4])).toBe('Lv4');
  });

  it('技能清單合併相同技能並列出擁有者', () => {
    const entries = skillEntries(CARDS, (id, lv) => levelOf(id, lv)?.skills ?? []);
    const wangzuo = entries.find((e) => e.id === '1195-xunyu')!;
    expect(wangzuo.owners).toEqual([expect.stringMatching(/^荀彧 Lv/)]);
    expect(entries.every((e) => e.categories.length && e.owners.length)).toBe(true);
    expect(new Set(entries.map((e) => `${e.id}|${e.name}|${e.desc}`)).size).toBe(entries.length);
  });
});

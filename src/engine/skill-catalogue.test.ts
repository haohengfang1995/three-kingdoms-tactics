import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { catalogueModule, parseSkillCatalogue } from './skill-catalogue';
import { SKILL_CATALOGUE } from './skill-catalogue.data';

describe('參考技能索引', () => {
  const markdown = readFileSync(new URL('../../docs/allskills.md', import.meta.url), 'utf8');

  it('skill-catalogue.data.ts 與 allskills.md 一致（不一致時執行 npm run gen:catalogue）', () => {
    const generated = readFileSync(new URL('./skill-catalogue.data.ts', import.meta.url), 'utf8');
    expect(generated).toBe(catalogueModule(parseSkillCatalogue(markdown)));
  });

  it('每個參考技能都有 ID，畫面說明才能對應到 skill-text.ts', () => {
    const noId = Object.entries(SKILL_CATALOGUE).flatMap(([name, levels]) =>
      Object.entries(levels).flatMap(([lv, skills]) => skills.filter((k) => !k.id).map((k) => `${name} Lv${lv} ${'name' in k ? k.name : ''}`)),
    );
    expect(noId).toEqual([]);
  });
});

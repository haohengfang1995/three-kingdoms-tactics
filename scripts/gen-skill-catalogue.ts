/**
 * 把參考技能表 docs/allskills.md 轉成網頁使用的精簡資料 src/engine/skill-catalogue.data.ts。
 * 執行：npm run gen:catalogue
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { catalogueModule, parseSkillCatalogue } from '../src/engine/skill-catalogue.ts';

const root = new URL('..', import.meta.url);
const markdown = readFileSync(new URL('docs/allskills.md', root), 'utf8');
const data = parseSkillCatalogue(markdown);
writeFileSync(new URL('src/engine/skill-catalogue.data.ts', root), catalogueModule(data));
console.log(`已產生 ${Object.keys(data).length} 名武將的技能索引`);

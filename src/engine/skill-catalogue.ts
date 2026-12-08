/**
 * 參考技能表（docs/allskills.md）的解析程式。
 *
 * 只給產生腳本（scripts/gen-skill-catalogue.ts）與測試使用，不會打包進網頁：
 * 網頁讀的是產生出來的 skill-catalogue.data.ts，裡面只有每位武將各等級的技能 ID 與名稱。
 * 技能說明不從這裡取，畫面一律顯示 skill-text.ts 依實際效果重寫的說明。
 */

/** 參考表中的一個技能；unknown 為參考表查不到說明的 ID（由原創補案補上） */
export type CatalogueSkill = { id?: string; name: string } | { id: string; unknown: true };

/** 武將名稱 → 等級 → 技能 */
export type SkillCatalogue = Record<string, Record<number, CatalogueSkill[]>>;

/** 同名武將取卡牌 ID 最小的那一張；同一張卡的同一等級只取第一列 */
export function parseSkillCatalogue(markdown: string): SkillCatalogue {
  const cardIds = new Map<string, number>();
  const out: SkillCatalogue = {};
  for (const line of markdown.split(/\r?\n/)) {
    if (!/^\| [^|]+ \| \d+ \| \d+ \|/.test(line)) continue;
    const [, name, cardIdText, levelText, , , , , labels, explanations] =
      line.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
    const cardId = Number(cardIdText);
    const level = Number(levelText);
    if (!name || !labels || !explanations) continue;
    const current = cardIds.get(name);
    if (current !== undefined && current < cardId) continue;
    if (current !== cardId) {
      cardIds.set(name, cardId);
      out[name] = {};
    }
    if (out[name][level]) continue;
    out[name][level] = labels === '—' ? [] : labels.split('、').map((label): CatalogueSkill => {
      const unknown = label.match(/🔴 ID (\d+)/);
      if (unknown) return { id: unknown[1], unknown: true };
      const id = label.match(/ \((\d+)\)$/)?.[1];
      const skillName = label.replace(/ \(\d+\)$/, '');
      return id ? { id, name: skillName } : { name: skillName };
    });
  }
  return out;
}

/** 產生 skill-catalogue.data.ts 的內容 */
export function catalogueModule(data: SkillCatalogue): string {
  return `// 由 scripts/gen-skill-catalogue.ts 從 docs/allskills.md 產生，請勿手動修改。
// 修改 allskills.md 後執行 npm run gen:catalogue（測試會檢查兩者一致）。
import type { SkillCatalogue } from './skill-catalogue';

export const SKILL_CATALOGUE: SkillCatalogue = {
${Object.entries(data).map(([name, levels]) => `  ${JSON.stringify(name)}: ${JSON.stringify(levels)},`).join('\n')}
};
`;
}

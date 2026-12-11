import { describe, expect, it } from 'vitest';
import { CARDS } from './cards';
import { CARD_SKILL_SUPPLEMENTS, ORIGINAL_SKILLS, SKILL_SUPPLEMENTS } from './level-skill-supplements';
import { levelOf } from './levels';
import { SKILL_TEXT } from './skill-text';

const supplementIds = new Set([
  ...Object.keys(SKILL_SUPPLEMENTS),
  ...Object.keys(ORIGINAL_SKILLS),
  ...Object.entries(CARD_SKILL_SUPPLEMENTS).flatMap(([ref, m]) => Object.keys(m).map((c) => `${ref}-${c}`)),
]);
const used = CARDS.flatMap((c) => [1, 2, 3, 4, 5].flatMap((lv) => levelOf(c.id, lv)?.skills ?? []));

describe('技能顯示說明', () => {
  it('每個參考技能都有依實際效果重寫的說明，畫面顯示的就是它', () => {
    const refs = used.filter((k) => k.id && !supplementIds.has(k.id));
    const missing = [...new Set(refs.filter((k) => !SKILL_TEXT[k.id!]).map((k) => `${k.id} ${k.name}`))];
    expect(missing).toEqual([]);
    for (const k of refs) expect(k.desc).toBe(SKILL_TEXT[k.id!]);
  });

  it('沒有多餘的說明（每個 ID 都對應到武將實際擁有的參考技能）', () => {
    const refIds = new Set(used.flatMap((k) => (k.id && !supplementIds.has(k.id) ? [k.id] : [])));
    expect(Object.keys(SKILL_TEXT).filter((id) => !refIds.has(id))).toEqual([]);
  });

  it('統一用詞：說明中不再出現舊說法', () => {
    const texts = [...Object.values(SKILL_TEXT), ...used.filter((k) => k.id && supplementIds.has(k.id)).map((k) => k.desc)];
    // 減號一律用全形 −
    const old = /入場|進場|開回合|回合收尾|身邊|身旁|周圍|出擊|加 \d 點|扣 \d 點| -\d/;
    expect(texts.filter((t) => old.test(t))).toEqual([]);
  });
});

describe('戰報用詞', () => {
  it('技能與引擎產生的戰報文字不再出現舊說法', async () => {
    const { readFileSync } = await import('node:fs');
    const files = ['skills/enter.ts', 'skills/attack.ts', 'skills/after-attack.ts', 'skills/defense.ts', 'skills/flipped.ts', 'skills/turn.ts', 'skills/others-enter.ts', 'skills/others-flipped.ts', 'skills/board-events.ts', 'skills/passive.ts', 'skills/factories.ts', 'skill-kit.ts', 'engine.ts', 'factions.ts'];
    const old = /入場|進場|開回合|回合收尾|身邊|身旁|周圍|出擊|攻擊|翻轉|(?<!四邊)各邊|敵牌|敵人|[\u4e00-\u9fff ]-(\d|\$\{)/;
    const bad = files.flatMap((f) =>
      readFileSync(new URL(`./${f}`, import.meta.url), 'utf8').split('\n').flatMap((line, i) => {
        const code = line.split(' // ')[0];
        const t = code.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return [];
        // 只看字串內容
        const strings = code.match(/'[^']*'|`[^`]*`/g) ?? [];
        return strings.some((s) => old.test(s)) ? [`${f}:${i + 1} ${t}`] : [];
      }),
    );
    expect(bad).toEqual([]);
  });
});

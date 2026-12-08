import { describe, expect, it } from 'vitest';
import { CARDS } from './cards';
import { CARD_SKILL_SUPPLEMENTS, SKILL_SUPPLEMENTS } from './level-skill-supplements';
import { levelOf } from './levels';
import { SKILL_TEXT } from './skill-text';

const supplementIds = new Set([
  ...Object.keys(SKILL_SUPPLEMENTS),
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
    const old = /入場|進場|開回合|回合收尾|身邊|身旁|周圍|出擊|加 \d 點|扣 \d 點/;
    expect(texts.filter((t) => old.test(t))).toEqual([]);
  });
});

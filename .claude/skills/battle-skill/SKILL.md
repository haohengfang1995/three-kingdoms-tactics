---
name: battle-skill
description: 新增、修改或修正九宮三國的對戰技能（武將技能效果、原創補案、技能說明、戰報文字）時使用。涵蓋 levels.ts 查證、skills/ 分類檔、skill-text.ts、補案、測試與參考技能表重新產生的完整步驟。
---

# 對戰技能的新增與修改

依序完成以下步驟。每一步都要做，不能省略：卡面說明、戰報、引擎行為與測試必須互相對應。

## 1. 查證技能

1. 用 `src/engine/levels.ts` 的 `levelOf(id, level)` 確認武將在指定等級有哪些技能 ID。
2. 判斷 ID 的來源：
   - **參考技能**：原文在 `docs/allskills.md`（只能參考，不改寫說明）。
   - **原創補案**：定義在 `src/engine/level-skill-supplements.ts`。`SKILL_SUPPLEMENTS` 以 ID 為鍵；`CARD_SKILL_SUPPLEMENTS` 讓多名武將共用的未知 ID 各自獨立，對戰 ID 寫成 `參考ID-武將id`（例如 `1192-caocao`）。
3. 原文有歧義時，先看 `docs/battle-redesign.md` 的「技能詮釋紀錄」有沒有既有的詮釋。沒有的話，向維護者提出詮釋方案，確認後再實作。

## 2. 實作效果

- 先依發動時機決定分類，再寫進對應的分類檔。時機（`SkillHandler` 的欄位）與分類的對照寫在 `src/engine/skill-categories.ts` 的 `SKILL_CATEGORIES`：

  | 分類 | 檔案 | 主要時機 |
  | --- | --- | --- |
  | 登場 | `skills/enter.ts` | `onEnter` |
  | 進攻 | `skills/attack.ts` | `modifyAttack`、`reach`、`lowerWins` 等 |
  | 戰後 | `skills/after-attack.ts` | `afterAttack` |
  | 防守 | `skills/defense.ts` | `modifyDefense`、`beforeFlipped`、`interceptAttack` 等 |
  | 被翻面 | `skills/flipped.ts` | `onFlipped` |
  | 回合開始／回合結束 | `skills/turn.ts` | `onTurnStart`、`onTurnEnd`、`onGameEnd` 等 |
  | 他牌登場 | `skills/others-enter.ts` | `onOtherEnter`、`onNonHandEnter` |
  | 他牌被翻面 | `skills/others-flipped.ts` | `onAllyFlipped`、`onAnyFlipped` 等 |
  | 離場／移動／抽牌 | `skills/board-events.ts` | `onAnyLeave`、`onMoved`、`onCardsDrawn` 等 |
  | 常駐 | `skills/passive.ts` | `adjustAura`、`blocksStatus`、`blocksDraw`、`blocksMove` |

  同時屬於多類的技能，放在上表排序最前面的分類。
- 以 ID 為鍵註冊，鍵上方加一行註解寫「技能名：效果摘要」。新增的分類檔要在 `skills/index.ts` 的 `SKILLS` 展開；寫進現有檔案則不需要改 `index.ts`。
- 先找現成的工具再動手寫：
  - `src/engine/skill-kit.ts`：`cardAt`、`ownersAround`、`once`、`oncePerTurn`、`statusEach`、`signed`、`firstDefense`、`selfStatus` 等。
  - `skills/factories.ts`：同系列只差數值的技能（威嚇1／威嚇2 等）用這裡的產生函式。新系列有兩個以上成員時，也在這裡新增產生函式。
- 牌局操作一律透過 `SkillContext`（`ctx.adjust`、`ctx.flip`、`ctx.addStatus`、`ctx.attack`、`ctx.draw` 等），隨機只能用 `ctx.random`、`ctx.pick`（帶種子）。
- 技能發動時用 `ctx.say(card, id, text)` 寫戰報，帶號數字用 `signed()` 產生。

## 3. 用詞（說明與戰報都適用）

`skill-text.test.ts` 會擋下舊說法，寫的時候就照這些規則：

- 用「登場」，不用入場、進場；用「回合開始／回合結束」，不用開回合、回合收尾。
- 用「相鄰」，不用身邊、身旁、周圍。
- 用「進攻」，不用攻擊、出擊；用「翻面」，不用翻轉；用「敵軍／友軍」，不用敵牌、敵人。
- 點數寫明幾邊：「四邊各 +1」「朝向對方的一邊 −1」，不寫「加 N 點」。減號一律用全形 `−`。
- 寫「技能失效」，不寫失去技能、封住。次數寫「只發動一次」（整局）或「每回合一次」。

完整規則見 `src/engine/skill-text.ts` 檔頭。

## 4. 卡面說明

- **參考技能**：依實際效果改寫 `src/engine/skill-text.ts` 的 `SKILL_TEXT[id]`，不要照抄 `allskills.md` 的原文。
- **原創補案**：說明直接寫在 `level-skill-supplements.ts` 的 `desc`，同時更新 `docs/character-skill-gaps.md`。
- 改了 `docs/allskills.md`（保持表格格式）時，執行 `npm run gen:catalogue` 重新產生 `src/engine/skill-catalogue.data.ts`。

## 5. 測試

- 寫在 `src/engine/tests/skills/<同分類>.test.ts`，例如 `onEnter` 技能寫在 `enter.test.ts`，放進該檔的 `describe` 區塊。
- 用 `src/engine/tests/helpers.ts` 的工具：
  - `setup`：開局（內部呼叫 `src/engine/engine.ts` 的 `createGame`，需要自訂牌組或種子時再直接從 `../../engine` 匯入）。`W` 是 4 張趙雲的陣列，用來填滿手牌或牌庫；`EIGHT` 是 8 名不同武將的牌組。
  - `lv`：設定等級。
  - `play`、`step`：出牌；`step` 會一起回傳技能訊息。
  - `owner`、`stats`、`at`：檢查盤面。
  - `seedsFor`：機率技能要用它確認兩種結果都會出現。
  - `sum`、`flipOf`：加總點數、從事件中找出翻面事件。
- 測試名稱寫「技能名：預期行為」。至少涵蓋會發動的情況，以及一種條件不成立、不應發動的情況。

## 6. 文件與驗證

- 新的詮釋或規則決定記到 `docs/battle-redesign.md` 的「技能詮釋紀錄」。如果影響核心規則或結算順序，同步更新 `docs/game-design.md`。
- 執行 `npm test` 和 `npm run build`，兩者都通過才算完成。`npm test` 會輸出技能覆蓋率，新技能應該被計入。
- 回報時列出：改了哪些技能 ID、採用的詮釋、新增的測試。

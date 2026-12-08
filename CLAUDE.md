# 九宮三國開發導覽

這是維護者的個人原創 side project，是一個使用 TypeScript 和 Vite 的九宮格卡牌網頁原型。專案名稱是九宮三國，詳細功能與啟動指令見 [README.md](README.md)。

- 這個儲存庫參考了另一款作品（文件中一律稱為「參考作品」，不寫作品名稱）。看到參考資料時，先閱讀 [README 的來源說明](README.md#參考資料與素材)，再判斷眼前的需求涉及哪一層。專案 UI、規則、資料模型和測試可依維護者的需求修改。
- 查閱或修改武將 Lv1～Lv5 的四邊屬性與技能時，以 [levels.ts](src/engine/levels.ts) 的 `levelOf(id, level)` 為主要入口。先核對指定武將和等級，再沿著該檔案引用的資料查來源。需要確認參考值、未知 ID 或原創補案時，查閱 [docs 下的文件索引](README.md#參考資料與素材)。
- 對戰與圖鑑共用 `levels.ts` 的點數與技能。`src/engine/cards.ts` 只放武將名稱、陣營和 Lv1 點數。技能效果以參考技能 ID 註冊在 `src/engine/skills/`，依技能分類分檔（`enter.ts`、`defense.ts` 等，同系列技能的產生函式在 `factories.ts`，註冊表在 `index.ts`），共用型別與工具在 `src/engine/skill-kit.ts`，結算流程在 `src/engine/engine.ts`。改技能效果時同步檢查卡面說明、規則和測試。對戰改版的決定與進度見 [battle-redesign.md](docs/battle-redesign.md)。
- [allskills.md](docs/allskills.md) 是 `levels.ts` 讀取的參考技能表，保留參考作品的原文，不改寫說明；編輯時保留表格格式，改完執行 `npm run gen:catalogue` 重新產生網頁使用的 `src/engine/skill-catalogue.data.ts`（測試會檢查兩者一致）。畫面上的技能說明依實際效果重寫在 `src/engine/skill-text.ts`，改技能效果時同步更新那裡的說明。原創補案集中在 `src/engine/level-skill-supplements.ts`，更新時同步記錄到 [武將技能缺漏清單](docs/character-skill-gaps.md)。
- 玩家養成（個人檔案、關卡、金幣、升級、突破）的設計與進度見 [progression-design.md](docs/progression-design.md)，個人檔案程式在 `src/profile/profile.ts`，關卡資料與破關結算在 `src/profile/stages.ts`。要測試高等級武將時，用 `npm run dev` 開啟開發者模式，可一鍵設定雙方等級。
- 專案檔名和資料夾一律使用英文。Markdown 正文與畫面顯示可使用繁體中文。
- 程式修改後用 `npm test` 和 `npm run build` 驗證。引擎測試在 `src/engine/tests/`：技能測試放在 `tests/skills/` 中與技能同分類的檔案，共用的牌組與小工具在 `tests/helpers.ts`。新增對戰技能時，讓卡面說明與引擎行為互相對應。

# 九宮三國開發導覽

這是維護者的個人原創 side project，是一個使用 TypeScript 和 Vite 的九宮格卡牌網頁原型。專案名稱是九宮三國，詳細功能與啟動指令見 [README.md](README.md)。

- 《反轉三國》在這個儲存庫中是參考作品。看到參考名稱或資料時，先閱讀 [README 的來源說明](README.md#參考資料與素材)，再判斷眼前的需求涉及哪一層。專案 UI、規則、資料模型和測試可依維護者的需求修改。
- 實際對戰以 `src/engine/cards.ts`、`src/engine/engine.ts` 和測試為準。武將一覽以 `src/engine/levels.ts` 為準。兩者目前分開使用。
- `docs/allskills.md` 是參考技能表，也是武將一覽讀取的 Markdown。調整標題或說明時可保留表格格式。原創補案集中在 `src/engine/level-skill-supplements.ts`，新增或修改時同步更新 [武將技能缺漏清單](docs/武將技能缺漏清單.md)。
- 程式修改後用 `npm test` 和 `npm run build` 驗證。新增對戰技能時，讓卡面說明與引擎行為互相對應。

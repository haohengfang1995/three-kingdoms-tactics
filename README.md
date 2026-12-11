# 九宮三國

這是我自己的個人原創 side project，目前是以 TypeScript 和 Vite 開發的九宮格卡牌網頁原型。玩家選 8 名武將，在 3×3 棋盤上與電腦對戰，以四邊點數爭奪格子。

## 啟動

```sh
npm ci
npm run dev
```

開啟 Vite 在終端顯示的網址。`npm test` 執行規則測試，`npm run build` 執行型別檢查並產生靜態網站。修改參考技能表 `docs/allskills.md` 後，執行 `npm run gen:catalogue` 重新產生網頁使用的技能索引。`npm run sim` 讓兩個貪心 AI 用隨機牌組大量對打，輸出武將、陣營、陣營加成與先後攻的勝率（參數與計分規則見 [sim.ts](src/engine/sim.ts) 和 [scripts/sim.ts](scripts/sim.ts)）。`npm run sim:deck -- search --faction wei` 找出某陣營最強的 8 人陣容（貪心 AI 初篩、窮舉組合，再用困難 AI 驗證），`npm run sim:deck -- eval --deck id1,…,id8` 比較指定陣容（參數見 [scripts/deck-sim.ts](scripts/deck-sim.ts)）。

## 目前功能

- 共 77 名武將（魏 19、蜀 21、吳 19、群 18）。玩家有本機存檔的個人檔案：新玩家擁有四名起始武將，牌組不足 8 張時用「士兵」補位，關卡的電腦牌組另有弓兵、投石車、戰船等 NPC 單位。牌組有 5 名以上同陣營武將時有陣營加成，8 名全同陣營改為另一種加成。關卡模式依序挑戰 1-1～6-9 共 54 關，首次破關得金幣，部分關卡送武將，全破解鎖全部武將；金幣可在武將詳情中升級武將（Lv1～Lv5）、購買突破道具調整 Lv5 武將的四邊點數，每天也能領一次登入金幣；練習模式只能用擁有的武將，沒有獎勵；開發時另有開發者模式，可用全部武將並設定任意等級。開局發 5 張手牌，其餘為牌庫，手牌不公開。
- 單人對戰有簡單、普通、困難三種 AI 難度。棋盤填滿、雙方都沒牌，或下滿 30 手時，以場上己方卡與剩餘手牌的合計分數判定勝負。
- 武將一覽提供 Lv1～Lv5 的點數、技能與造型查閱。Lv2～Lv5 的 308 筆點數皆已設定，其中 30 筆是專案補值。12 名武將會從 Lv2 換成另一個造型，對戰中也會顯示。
- 對戰與武將一覽共用 `levels.ts` 的點數與技能，對戰使用武將在收藏中的等級與突破點數。Lv1～Lv5 的 298 個技能效果都已依參考技能 ID 實作。進度見 [對戰改版](docs/battle-redesign.md)。關卡、升級、突破與每日登入已可在瀏覽器本機遊玩。
- 遊戲說明：選將畫面與對戰畫面都能打開，分成規則、技能（依發動時機分成 13 類，列出全部技能與擁有者，可搜尋）、狀態圖示與名詞三個分頁。技能說明全部依引擎的實際效果撰寫，用詞統一，戰報也使用同一套用詞。
- 好友對戰：執行 `npm run dev` 的電腦兼當伺服器，同一個 Wi-Fi 下的朋友打開房間連結就能對戰；不同網路時可用 Cloudflare 快速通道對外連線。全部武將一律 Lv5，不影響個人檔案。設計與進度見 [好友對戰](docs/friend-duel.md)。

## 開發入口

| 要調整的內容 | 檔案 |
| --- | --- |
| 個人檔案（收藏、等級、牌組、金幣） | [src/profile/profile.ts](src/profile/profile.ts) |
| 畫面骨架、事件委派與畫面切換 | [src/ui/app.ts](src/ui/app.ts)（進入點 [src/main.ts](src/main.ts)） |
| 模式規則（關卡、練習、開發者、好友對戰）與牌組 | [src/ui/modes.ts](src/ui/modes.ts) |
| 選將畫面、武將詳情 | [src/ui/menu.ts](src/ui/menu.ts)、[src/ui/detail.ts](src/ui/detail.ts) |
| 對戰畫面、戰報文字 | [src/ui/battle.ts](src/ui/battle.ts)、[src/ui/battle-log.ts](src/ui/battle-log.ts) |
| 卡片與技能的共用 HTML、樣式 | [src/ui/card-view.ts](src/ui/card-view.ts)、[src/style.css](src/style.css) |
| 好友對戰的房間面板與連線 | [src/ui/duel-session.ts](src/ui/duel-session.ts) |
| 武將名稱、陣營與 Lv1 點數 | [src/engine/cards.ts](src/engine/cards.ts) |
| 結算流程、翻牌與計分 | [src/engine/engine.ts](src/engine/engine.ts) |
| 技能效果（以參考技能 ID 註冊，依分類分檔） | [src/engine/skills/](src/engine/skills/index.ts)（`enter.ts`、`defense.ts` 等；同系列技能的產生函式在 `factories.ts`）、[src/engine/skill-kit.ts](src/engine/skill-kit.ts)（共用型別與工具） |
| 技能顯示說明（依實際效果重寫，取代參考原文） | [src/engine/skill-text.ts](src/engine/skill-text.ts) |
| 技能分類（依發動時機自動判斷） | [src/engine/skill-categories.ts](src/engine/skill-categories.ts) |
| 遊戲說明視窗（規則、技能清單、狀態圖示） | [src/ui/help.ts](src/ui/help.ts) |
| AI 選步 | [src/engine/ai.ts](src/engine/ai.ts) |
| 平衡模擬（`npm run sim`，不打包進網頁） | [src/engine/sim.ts](src/engine/sim.ts)、[scripts/sim.ts](scripts/sim.ts) |
| 陣容模擬（`npm run sim:deck`，不打包進網頁） | [src/engine/deck-sim.ts](src/engine/deck-sim.ts)、[scripts/deck-sim.ts](scripts/deck-sim.ts) |
| 引擎測試（規則、資料、整局；技能測試依分類分檔，對應 `src/engine/skills/`） | [src/engine/tests/](src/engine/tests/helpers.ts) |
| 好友對戰伺服器（房間、通訊格式、連線） | [src/duel/rooms.ts](src/duel/rooms.ts)、[src/duel/protocol.ts](src/duel/protocol.ts)、[src/duel/client.ts](src/duel/client.ts)、[server/duel-server.ts](server/duel-server.ts) |
| 各等級點數、技能與換圖 | [src/engine/levels.ts](src/engine/levels.ts) |
| 未知參考技能 ID 的原創補案 | [src/engine/level-skill-supplements.ts](src/engine/level-skill-supplements.ts) |
| 頭像及全身卡圖對應 | [src/ui/portraits.ts](src/ui/portraits.ts) |

## 參考資料與素材

這個 side project 參考了另一款作品（文件中稱為「參考作品」）。文件中引用的版本、卡牌數值與技能紀錄屬於研究資料。武將一覽會讀取其中的技能摘要，48 個缺乏可讀說明的參考 ID 則由本專案提供原創補案（畫面上不標示）。對戰會讀取同一份技能資料，但效果須在 `src/engine/skills/` 實作後才會發動。

目前原型使用的本機圖片包含來自參考作品的素材。程式、介面與專案規則由本專案獨立實作。參考素材的來源與授權需與專案的原創程式分開辨識。

- [遊戲設計與對戰結算](docs/game-design.md)
- [對戰改版計畫：以等級資料為準的技能系統](docs/battle-redesign.md)
- [好友對戰設計：同一個 Wi-Fi 或透過通道的真人對戰](docs/friend-duel.md)
- [養成與關卡設計：個人檔案、關卡、金幣、升級與突破](docs/progression-design.md)
- [武將技能缺漏及原創補案](docs/character-skill-gaps.md)
- [參考技能與點數表](docs/allskills.md)
- [參考卡池索引](docs/reference-card-stats.md)

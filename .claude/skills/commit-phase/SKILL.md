---
name: commit-phase
description: 九宮三國的提交流程：同步設計文件、檢查參考作品名稱、跑測試與 build，再用中英雙語訊息 commit。
disable-model-invocation: true
---

# 提交一個階段的工作

只在維護者輸入 `/commit-phase` 時執行。push、開 PR 和合併到 `main` 都要先問過維護者。

## 1. 確認分支

- 用 `git status`、`git branch --show-current` 查看狀態。
- 如果目前在 `main`，先開 `feature/<主題>` 分支再提交，不要直接 commit 到 `main`。

## 2. 同步文件

依照這次改動的內容，把決定與進度寫進同一個 commit：

| 改到的部分 | 要更新的文件 |
| --- | --- |
| 對戰技能、引擎規則 | `docs/battle-redesign.md`（分批進度、技能覆蓋率、技能詮釋紀錄）；規則或結算順序有變時也改 `docs/game-design.md` |
| 原創補案 | `docs/character-skill-gaps.md` |
| 養成、關卡、金幣 | `docs/progression-design.md` |
| 好友對戰 | `docs/friend-duel.md` |
| 檔案位置、指令、開發流程 | `CLAUDE.md`、`README.md` |

## 3. 檢查

1. 文件和程式都不能寫出參考作品的名稱，一律稱為「參考作品」。名稱相關字詞放在不提交的 `.claude/reference-terms.txt`（一行一個，已列在 `.gitignore`），用 `git grep -n -F -f .claude/reference-terms.txt` 檢查，應該沒有結果。這個檔案不存在時，先請維護者建立，不要把字詞寫進任何會提交的檔案。
2. 新增的檔名和資料夾名稱都要是英文。
3. 不要 commit 可能含有機密的檔案，例如 `.env`、`.claude/settings.local.json`。
4. 執行 `npm test` 和 `npm run build`。任一個失敗就停下來回報，不要 commit。

## 4. Commit 訊息

中英雙語，格式如下：

```
<English subject, imperative, ≤ 72 chars>
<繁體中文標題，內容與英文相同>

- English bullet points: what changed and why.

- 繁體中文條列，內容與英文對應。

<結尾的 Co-Authored-By 行，依環境提供的 attribution>
```

- 只有一件小事時可以省略內文，只寫兩行標題。
- 用 HEREDOC 傳入訊息，避免中文與換行出錯。
- 用 `git add <具體路徑>` 加入檔案，不要用 `git add -A`。

## 5. 回報

用繁體中文回報：commit hash、標題、改了哪些檔案、測試與 build 的結果。接著詢問要不要 push 或開 PR。

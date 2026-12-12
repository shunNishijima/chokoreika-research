Closes #

## 概要

<!-- 何を・なぜ変えたか（利用者から見た変化） -->

- 仕様: `specs/<issue番号>-<slug>/SSOT.md`
- 差分: `specs/<issue番号>-<slug>/GAP.md`
- タスク: `specs/<issue番号>-<slug>/TASKS.md`

## 検証

<!-- 実行したチェックにチェックを付ける。対象外の項目は「対象外」と書く -->

- [ ] `cd app && npm run typecheck` が通る
- [ ] `cd app && npm test` が通る
- [ ] `cd app && npm run build` が通る
- [ ] `reception/` を触ったら `node --test reception/core.test.js` が通る
- [ ] 画面を変えたら起動して確かめた（受付は iPad 横向き相当のサイズでも）
- [ ] DB を変えたら migration を生成してコミットした。既存データを壊しうるなら影響と戻し方を下に書いた
- [ ] 恒久的な仕様を設計ノート（`index.html`・`design/`）に反映した
- [ ] TASKS.md のチェックがすべて付いている
- [ ] main を取り込み済みで衝突がない（migration 番号を含む）
- [ ] GAP で「別Issue」にしたものを Issue 化した

画面で確かめたこと:

-

## 既知の課題

<!-- 未対応のこと、気づいた問題。無ければ「なし」 -->

- なし

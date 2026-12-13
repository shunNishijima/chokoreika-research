# TASKS: CI を小さく改善する（古い実行の自動キャンセル・ワークフローの書き間違い検出・actions の更新）

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べる。
ワークフローは単体テストを書けないので、「先に確かめること」は失敗する状態を PR 上で作り、`check` が失敗することを確かめる形にする。

- [x] **1. `check` に actionlint を足す**
  - 先に確かめること（Red）: わざと書き間違えたワークフロー（存在しない `needs` を参照など）を一時的にコミットし、PR の `check` が actionlint で失敗すること
  - 実装: `ci.yml` の checkout 直後に `docker://rhysd/actionlint:1.7.12` のステップを足す。既存ワークフローの指摘があれば直す
  - 完了条件: 書き間違いを戻すと `check` が緑になる
- [ ] **2. 古い実行のキャンセル**
  - 実装: `ci.yml` に `concurrency`（PR 番号ごと、`cancel-in-progress`。`workflow_call` では実行ごとに別グループ）を足す
  - 完了条件: PR に続けて push したとき、前の実行が cancelled になる
- [ ] **3. actions の更新と `persist-credentials: false`**
  - 実装: `ci.yml`・`deploy.yml` の actions を SSOT の表のとおり上げ、checkout に `persist-credentials: false` を付ける
  - 完了条件: PR の `check` が緑。マージ後の `deploy` が成功する
- [ ] **4. `AGENTS.md` と `dev-rules/index.html` を更新する**
  - 実装: CI の説明に「ワークフローの検査（actionlint）」と「古い実行の自動キャンセル」を足す
  - 完了条件: 2つのファイルの内容が一致している

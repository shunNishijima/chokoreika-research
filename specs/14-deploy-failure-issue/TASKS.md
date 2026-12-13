# TASKS: 本番デプロイの失敗を自動で Issue にして知らせる

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べる。
`deploy.yml` は main 以外では動かせない（動かすと本番デプロイになる）ため、通知の処理はスクリプトに切り出し、PR 上の一時ワークフローでわざと失敗させて確かめる。

- [x] **1. 通知スクリプトを作る**
  - 先に確かめること（Red）: PR 上の一時ワークフロー（失敗するジョブ → `if: failure()` でスクリプトを呼ぶジョブ）を、スクリプトが無い状態で走らせると通知ジョブが失敗し、Issue が開かれないこと
  - 実装: `.github/scripts/report-deploy-failure.sh`（ラベル作成、既存 Issue へのコメント or 新規作成）
  - 完了条件: 一時ワークフローで1回目は Issue が開き、2回目（再実行）は同じ Issue にコメントが足される。確認後、テストで開いた Issue は閉じ、一時ワークフローは消す
- [x] **2. `deploy.yml` に通知ジョブを足す**
  - 実装: `notify-failure` ジョブ（`needs` 全ジョブ、`if: failure()`、`issues: write`、スクリプト呼び出し）
  - 完了条件: PR の `check`（actionlint）が緑
- [x] **3. `AGENTS.md` と `dev-rules/index.html` を更新する**
  - 実装: 「8. マージ後」に、失敗すると `deploy-failure` の Issue が自動で開くこと、受け取ったら原因と対応を書いて直ったら閉じることを書く
  - 完了条件: 2つのファイルの内容が一致している

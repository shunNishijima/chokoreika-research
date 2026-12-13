# TASKS: 本番デプロイで、新しいリビジョンの health を確かめてからトラフィックを切り替える

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- [x] **1. デプロイスクリプトのテストを書く（Red）**
  - 先に書くテスト: `.github/scripts/deploy-cloud-run.test.sh` の4ケース（SSOT の「テスト」）
  - 完了条件: スクリプトが無い状態でテストが失敗する
- [ ] **2. デプロイスクリプトを書く（Green）**
  - 実装: `.github/scripts/deploy-cloud-run.sh`（SSOT の 1〜5）
  - 完了条件: `bash .github/scripts/deploy-cloud-run.test.sh` が通る
- [ ] **3. CI でテストを走らせ、`deploy.yml` からスクリプトを呼ぶ**
  - 実装: `ci.yml` の `check` にテストのステップを足す。`deploy.yml` の2ジョブをスクリプト呼び出しに置き換え、`timeout-minutes: 20` を付ける
  - 完了条件: PR の `check` が緑（actionlint とテスト）。マージ後の `deploy` が成功し、両サービスの本番 URL の health が通る
- [ ] **4. `AGENTS.md` と `dev-rules/index.html` を更新する**
  - 実装: CD の説明にデプロイの流れと失敗したときの状態を書く
  - 完了条件: 2つのファイルの内容が一致している

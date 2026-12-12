# TASKS: PR 時にも CI を走らせ、main を保護する

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べる。
ワークフローは単体テストを書けないので、「先に書くテスト」は失敗する状態を手元で作り、チェックのコマンドが失敗することを確かめる形にする。

- [x] **1. `ci.yml` を作る**
  - 先に確かめること: `ci.yml` に書くコマンドを手元（`app/`）で順に実行し、今の main で全部通ること
  - 実装: `.github/workflows/ci.yml` に `pull_request` / `workflow_call` で走る `check` ジョブ（npm ci、typecheck、test、build、旧試作のテスト）を書く
  - 完了条件: Draft PR で `check` が緑になる
- [x] **2. migration の生成漏れ検出を足す**
  - 先に確かめること（Red）: `schema.ts` に列を1つ足して migration を生成しない状態で、検出コマンドが失敗すること。戻すと通ること
  - 実装: `ci.yml` の `check` に `db:generate` と `git status --porcelain -- server/drizzle` による検出を足す
  - 完了条件: 上の Red / Green を手元で確かめ、PR で `check` が緑
- [x] **3. `deploy.yml` から `ci.yml` を呼ぶ**
  - 実装: `test` ジョブを `uses: ./.github/workflows/ci.yml` に置き換え、デプロイ2ジョブの `needs` を合わせる
  - 完了条件: ワークフローの構文が正しい（PR 上で `ci.yml` が読み込まれる）。マージ後の `deploy` が成功する
- [x] **4. `AGENTS.md` と `dev-rules/index.html` を更新する**
  - 実装: CI の説明、必須チェックの注記、マージの手順、未決事項を新しい運用に合わせる
  - 完了条件: 2つのファイルの内容が一致している
- [x] **5. main のブランチ保護を設定する（この PR の `check` が一度走った後、マージ前に設定し、この PR 自体を保護下でマージする）**
  - 実装: `gh api` で PR 必須（承認 0）・`check` 必須（strict）・force push と削除の禁止・管理者にも適用を設定する
  - 完了条件: `gh api repos/:owner/:repo/branches/main/protection` で設定を確認できる

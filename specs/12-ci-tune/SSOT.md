# SSOT: CI を小さく改善する（古い実行の自動キャンセル・ワークフローの書き間違い検出・actions の更新）

- Issue: #12
- この変更の仕様の正はこのファイル。Issue 本文は要件の入口。
- 仕様が変わったら、先にこのファイルを直してからコードを直す。
- マージ時に、恒久的な仕様は `AGENTS.md` と解説版 `dev-rules/index.html` に反映する。

## 目的

CI の待ち時間を減らし、ワークフロー自体の書き間違いで本番に出せなくなる事故を PR の時点で防ぐ。

## 受け入れ条件

- [ ] 同じ PR に続けて push すると、前の `ci` 実行がキャンセルされる
- [ ] ワークフローに書き間違いがあると `check` が失敗する
- [ ] `ci.yml`・`deploy.yml` の actions が最新メジャーになっている
- [ ] main への push での `deploy` が今までどおり成功する

## 仕様

### CI（`.github/workflows/ci.yml`）

- 同時実行の制御: `pull_request` では PR 番号ごとに1つだけ走らせ、新しい実行が来たら古い実行をキャンセルする。`deploy.yml` から呼ばれたとき（`workflow_call`）は実行ごとに別グループにし、キャンセルしない。
- `check` の最初に actionlint（`rhysd/actionlint` の Docker イメージ、バージョン固定）を走らせ、`.github/workflows/` のすべてのファイルを検査する。中の shell スクリプトも shellcheck で検査される。
- `actions/checkout` は `persist-credentials: false`（後のステップで git の認証情報を使わないため）。

### actions のバージョン

| action | 変更前 | 変更後 |
|---|---|---|
| `actions/checkout` | v4 | v7 |
| `actions/setup-node` | v4 | v7 |
| `google-github-actions/auth` | v2 | v3 |
| `google-github-actions/setup-gcloud` | v2 | v3 |

### 画面・API・データ・指標

なし

## 範囲外

- デプロイの失敗通知、デプロイ手順の変更（別 Issue）
- Dependabot による自動更新
- actions のコミット SHA 固定（自動更新の仕組みがないと古いまま固まるため）

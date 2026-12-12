# SSOT: PR 時にも CI を走らせ、main を保護する

- Issue: #8
- この変更の仕様の正はこのファイル。Issue 本文は要件の入口。
- 仕様が変わったら、先にこのファイルを直してからコードを直す。
- マージ時に、恒久的な仕様は `AGENTS.md` と解説版 `dev-rules/index.html` に反映する。

## 目的

main に入ったものはそのまま本番に出る。重くしすぎずに、壊れたもの（型エラー、テスト失敗、ビルド失敗、migration の生成漏れ）が main に入らないようにする。

## 受け入れ条件

- [ ] PR を作る・更新すると `ci` ワークフローの `check` ジョブが走り、型チェック・テスト・ビルド・旧試作のテスト・migration の生成漏れ検出を行う
- [ ] `schema.ts` を変えて migration を生成していないと `check` が失敗する
- [ ] main への push では、`deploy` が同じ `ci.yml` を呼び、それが通ったときだけデプロイする
- [ ] main への直接 push と force push ができず、`check` が通らない PR はマージできない
- [ ] `AGENTS.md` と `dev-rules/index.html` が新しい運用と一致し、未決事項の2点が解消されている

## 仕様

### CI（`.github/workflows/ci.yml`）

- トリガー: `pull_request`（パスで絞らない。ドキュメントだけの PR でも走る。必須チェックにするため）と `workflow_call`（`deploy.yml` から呼ぶ）。
- ジョブ `check`（ubuntu-latest、Node 24、npm キャッシュ）。`app/` で次を順に実行し、1つでも失敗したら失敗。
  1. `npm ci`
  2. `npm run typecheck`
  3. `npm test`
  4. `npm run build`
  5. migration の生成漏れ検出: `npm run db:generate -w server` を実行し、`server/drizzle/` に差分（未追跡ファイルを含む）が出たら失敗
- リポジトリ直下で `node --test reception/core.test.js`。

### CD（`.github/workflows/deploy.yml`）

- 既存の `test` ジョブを、`ci.yml` を呼ぶジョブ（`uses: ./.github/workflows/ci.yml`）に置き換える。デプロイの2ジョブはこれに `needs` する。
- トリガー・変更検出・デプロイ手順は変えない。

### main のブランチ保護（GitHub の設定）

- PR 必須（レビュー承認の数は 0。実装者がマージしてよい今の運用を保つ）。
- 必須ステータスチェック: `check`。マージ前に main を取り込んでいること（strict）を求める。
- force push と削除を禁止。管理者にも適用する。

### 画面・API・データ・指標

なし

## 範囲外

- Docker イメージのビルド確認、E2E テスト、プレビュー環境
- レビュー承認の必須化

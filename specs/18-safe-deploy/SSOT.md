# SSOT: 本番デプロイで、新しいリビジョンの health を確かめてからトラフィックを切り替える

- Issue: #18
- この変更の仕様の正はこのファイル。Issue 本文は要件の入口。
- 仕様が変わったら、先にこのファイルを直してからコードを直す。
- マージ時に、恒久的な仕様は `AGENTS.md` と解説版 `dev-rules/index.html` に反映する。

## 目的

壊れたリビジョンが本番の利用者に届く前に止める。受付は開催中に高齢の参加者が使うので、デプロイの失敗で受付が止まらないようにする。

## 受け入れ条件

- [ ] 新しいリビジョンの health が通るまで、本番の URL は直前のリビジョンにつながっている
- [ ] health が通らなければ `deploy` が失敗し、トラフィックは切り替わらない
- [ ] health が通れば、全トラフィックが新しいリビジョンに移り、本番 URL の health も通る
- [ ] 旧試作も同じ流れでデプロイされる
- [ ] AGENTS.md と解説版に、デプロイの流れと失敗したときの状態が書かれている

## 仕様

### デプロイの流れ（`.github/scripts/deploy-cloud-run.sh <サービス名> <ソース> <health のパス>`）

環境変数 `GCP_PROJECT_ID`・`GCP_REGION` を使う。どこかで失敗したらそこで止まり、0 以外で終わる。

1. `gcloud run deploy <サービス名> --source <ソース> --no-traffic --tag candidate` で、トラフィックを流さない新しいリビジョンを作る（環境変数・秘密情報・DB 接続は既存の設定を引き継ぐ）。
2. `gcloud run services describe --format json` の `status.traffic` から、タグ `candidate` の URL を取り出す。取れなければ失敗。
3. その URL の `<health のパス>` を `curl -f` で確かめる（5秒おきに5回まで再試行）。通らなければ失敗（トラフィックは切り替えない）。
4. `gcloud run services update-traffic --to-latest --remove-tags candidate` で、全トラフィックを新しいリビジョンに移し、タグを外す。
5. 本番 URL（`status.url`）の `<health のパス>` を確かめる。

| サービス | ソース | health のパス |
|---|---|---|
| `choko-checkin` | `app` | `/api/health` |
| `choko-reception` | `reception` | `/` |

### 失敗したときの状態

- 1〜3 で失敗: 本番は直前のリビジョンのまま。トラフィックは「最新」ではなく直前のリビジョンに固定される。次に成功したデプロイの 4 で「最新」に戻る。
- `app/deploy/gcp.sh deploy` を手で実行しても、トラフィックが固定されている間は新しいリビジョンに流れない。手で戻すときは `gcloud run services update-traffic <サービス名> --to-latest`（人が実行する）。
- migration は新しいリビジョンの起動時（1 の中）に本番 DB へ適用される。health が通らず切り替えなかった場合も、migration は適用済みのまま残る（直前のリビジョンが新しいスキーマで動けることが前提。既存の「既存データを壊しうる変更は PR 本文に影響と戻し方を書く」のルールで扱う）。
- 失敗は #14 の `notify-failure` が Issue で知らせる。

### テスト

- `.github/scripts/deploy-cloud-run.test.sh`: `gcloud` と `curl` を偽物に差し替えて、次を確かめる。CI（`check`）で実行する。
  - health が通る → `update-traffic --to-latest --remove-tags candidate` が呼ばれ、成功で終わる
  - 新しいリビジョンの health が通らない → `update-traffic` が呼ばれず、失敗で終わる
  - `gcloud run deploy` が失敗する → `curl` も `update-traffic` も呼ばれず、失敗で終わる
  - タグの URL が取れない → `update-traffic` が呼ばれず、失敗で終わる

### 画面・API・データ・指標

なし

## 範囲外

- migration の切り戻し
- 段階的なトラフィック移行（カナリア）
- `app/deploy/gcp.sh` の変更

# GAP: 本番デプロイで、新しいリビジョンの health を確かめてからトラフィックを切り替える

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `062eee3`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| アプリのデプロイ | `.github/workflows/deploy.yml:63` で即座に全トラフィックを移し、`:65` で後から health を確認 | health を確かめてから切り替える | このPR |
| 旧試作のデプロイ | `.github/workflows/deploy.yml:82` で即座に切り替え、health 確認なし | 同上（`/`） | このPR |
| デプロイ手順のテスト | 無い | `deploy-cloud-run.test.sh` を CI で実行 | このPR |
| ジョブの時間制限 | `deploy.yml:48,67` に `timeout-minutes` が無い（既定 360 分） | 20 分 | このPR |
| 運用ルール | `AGENTS.md:23`、`dev-rules/index.html:413` の CD の説明 | 流れと失敗したときの状態を書く | このPR |
| 手動デプロイ（`gcp.sh deploy`） | `app/deploy/gcp.sh` の `deploy()` は即座に切り替える | — | 対応しない（初回構築と緊急用で人が実行する。CD とは別の手段として残す） |

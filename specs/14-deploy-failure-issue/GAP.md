# GAP: 本番デプロイの失敗を自動で Issue にして知らせる

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `d974df0`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 失敗の通知 | 無い。`AGENTS.md:127` で人が見に行く前提 | `deploy.yml` の `notify-failure` ジョブが Issue を起こす | このPR |
| 通知の処理 | 無い | `.github/scripts/report-deploy-failure.sh` | このPR |
| 運用ルール | `AGENTS.md:121-127`、`dev-rules/index.html:222` | 自動で Issue が開くこと、受け取ったあとの対応を書く | このPR |

# GAP: CI を小さく改善する（古い実行の自動キャンセル・ワークフローの書き間違い検出・actions の更新）

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `cdb1e8b`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 古い実行のキャンセル | `.github/workflows/ci.yml` に `concurrency` が無い | PR ごとに古い実行をキャンセル | このPR |
| ワークフローの検査 | 無い。`deploy.yml` の誤りは main への push 後に初めて分かる | `check` で actionlint | このPR |
| actions のバージョン | `ci.yml:22-23`、`deploy.yml:28,48,52,64,68` が v4 / v2 | 最新メジャー | このPR |
| checkout の認証情報 | `ci.yml:22` で既定（残る） | `persist-credentials: false` | このPR |
| deploy.yml の checkout | `deploy.yml:28,48,64` で既定（残る） | 同上 | このPR |
| 運用ルール | `AGENTS.md:19`、`dev-rules/index.html:412` の CI の説明に actionlint が無い | 追記する | このPR |

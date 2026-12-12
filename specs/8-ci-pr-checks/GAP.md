# GAP: PR 時にも CI を走らせ、main を保護する

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `54d7e2f`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| PR 時の CI | `.github/workflows/` には `deploy.yml` しか無く、`deploy.yml:5` のトリガーは main への push と手動のみ | `ci.yml` が `pull_request` で走る | このPR |
| 型チェック | `.github/workflows/deploy.yml:43` の `test` ジョブはテストとビルドのみ | `ci.yml` で `npm run typecheck` を実行 | このPR |
| migration の生成漏れ | 検出する仕組みが無い | `ci.yml` で `db:generate` 後に差分があれば失敗 | このPR |
| チェックの定義場所 | `.github/workflows/deploy.yml:43` に直接書かれている | `ci.yml` の1か所に置き、`deploy.yml` はそれを呼ぶ | このPR |
| main の保護 | 保護なし（`AGENTS.md:270`） | PR 必須・`check` 必須・force push 禁止 | このPR（GitHub の設定。マージ前に設定） |
| 運用ルール | `AGENTS.md:20`・`:95`・`:267-270`、`dev-rules/index.html:263`・`:408`・`:542-545` が「CI は push 時のみ・型チェックなし・保護なし」の前提 | 新しい運用に合わせる | このPR |
| Docker イメージのビルド確認 | デプロイ時（Cloud Build）に初めて分かる | — | 対応しない（失敗しても既存のリビジョンが動き続け、本番は壊れない。CI を重くしない） |

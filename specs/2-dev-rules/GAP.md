# GAP: 開発運用ルールの明文化

SSOT（[SSOT.md](./SSOT.md)）と、着手時点（`origin/main` = `4babceb`）の差分。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 運用ルールの正本 | `AGENTS.md` なし | 開発フロー・SSOT/GAP/TASKS・TDD・Clean Architecture・worktree・マージ条件を書いた `AGENTS.md` | このPR |
| Claude Code 用の読み込み | `CLAUDE.md` なし | `@AGENTS.md` を読み込むだけの `CLAUDE.md` | このPR |
| 人向け解説版 | `dev-rules/index.html` なし | `AGENTS.md` と同内容、390px 幅・ダークモード対応 | このPR |
| Issue テンプレート | `.github/ISSUE_TEMPLATE/` なし（`.github/` は `workflows/deploy.yml` のみ） | 背景 / やりたいこと / 受け入れ条件 / 範囲外 | このPR |
| PR テンプレート | `.github/pull_request_template.md` なし | `Closes #`、概要、SSOT/GAP/TASKS リンク、検証、既知の課題 | このPR |
| specs テンプレート | `specs/` なし | `specs/_template/{SSOT,GAP,TASKS}.md` | このPR |
| worktree の無視 | ルートに `.gitignore` なし（`app/.gitignore` のみ） | ルート `.gitignore` に `.worktrees/`、`.claude/worktrees/` | このPR |
| server の usecase / repository 層 | `app/server/src/http/app.ts:69` の `createApp` 内（全532行）に Hono ルート・zod 検証・Drizzle クエリが同居。`src/usecase/`、`src/infra/` なし | http → usecase → domain。Drizzle は infra の repository 実装に閉じる | 別Issue（範囲外。機能追加で触るルートからボーイスカウトで切り出し、全面書き換えは別 Issue で行う） |
| PR 時点の CI | `.github/workflows/deploy.yml` は main への push 時のみ。typecheck は走らない | TBD | 対応しない（範囲外。未決事項として `AGENTS.md` に記録） |
| main のブランチ保護 | 保護なし | TBD | 対応しない（範囲外。未決事項として `AGENTS.md` に記録） |

# TASKS: 開発運用ルールの明文化

[GAP.md](./GAP.md) の「このPR」から導いたタスク。上から順に行う。

ドキュメントだけの変更なので自動テストは無い。各タスクの「先に書くテスト」には、完了を確かめる確認手順を書く。

- [ ] **1. ルートの `.gitignore`**
  - 確認: `git check-ignore -v .worktrees/x .claude/worktrees/x` が両方ヒットする（着手前はヒットしないことを確認）
  - 実装: ルートに `.gitignore` を作り `.worktrees/`、`.claude/worktrees/` を書く
  - 完了条件: 上の確認が通る
- [ ] **2. テンプレート（Issue / PR / specs）**
  - 確認: `.github/ISSUE_TEMPLATE/implementation.md` に front matter（name / about / title / labels）と 背景・やりたいこと・受け入れ条件・範囲外 がある。`.github/pull_request_template.md` に `Closes #`・概要・SSOT/GAP/TASKS・検証・既知の課題がある。`specs/_template/` に3ファイルがある
  - 実装: 上記ファイルを作る
  - 完了条件: 確認項目がすべてある
- [ ] **3. `AGENTS.md` を書き直す**
  - 確認: 開発フロー8段階、マージ条件、SSOT/GAP/TASKS の定義、TDD、Clean Architecture、エージェントの役割と禁止事項、未決事項（CI・ブランチ保護のみ）がある。既存の構成・コマンド・DB・コミット/PR・守ることが残っている
  - 実装: 下書きを書き直す。`CLAUDE.md` は `@AGENTS.md` の読み込みだけにする
  - 完了条件: 確認項目がすべてあり、コマンドがコピペで動く形になっている
- [ ] **4. `dev-rules/index.html` を `AGENTS.md` に揃える**
  - 確認: `AGENTS.md` の各節に対応する節がある。作業の流れ図・チェックリストが新フロー。Clean Architecture の図がテーマトークンで色指定されている。HTML のタグが閉じている。390px 幅で横スクロールしない
  - 実装: 下書きを更新し、SSOT/GAP/TASKS・TDD・Clean Architecture の節を追加
  - 完了条件: 確認項目がすべて通る
- [ ] **5. 最終確認**
  - 確認: `git diff --stat origin/main` に `app/`・`reception/` が無い
  - 完了条件: 上記が通り、PR 本文（概要・検証・既知の課題）を記入した

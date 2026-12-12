# SSOT: 開発運用ルール（SSOT/GAP/TASKS・TDD・Clean Architecture・worktree）を明文化する

- Issue: #2
- この Issue の仕様の正はこのファイル。Issue 本文は要件の入口。

## 目的

Claude Code・Codex・人の開発者が、同じ手順で開発を進められるようにする。main への push がそのまま本番デプロイになるため、進め方・守ること・マージ条件を1か所に明文化する。

## 受け入れ条件

- [ ] `AGENTS.md` に開発フロー（Issue → worktree → SSOT/GAP/TASKS → Draft PR → TDD → 必須チェック → マージ → 後片付け）、TDD、Clean Architecture、worktree、マージ条件が書かれている
- [ ] `CLAUDE.md` が `@AGENTS.md` を読み込むだけになっている
- [ ] `dev-rules/index.html` が `AGENTS.md` と同じ内容で、390px 幅で横スクロールせず、ライト/ダーク両方で読める
- [ ] `.github/ISSUE_TEMPLATE/implementation.md`、`.github/pull_request_template.md`、`specs/_template/{SSOT,GAP,TASKS}.md` がある
- [ ] ルートの `.gitignore` で `.worktrees/` と `.claude/worktrees/` が管理対象外になっている
- [ ] `app/`、`reception/` は変更しない

## 仕様

### ファイル

| ファイル | 役割 |
|---|---|
| `AGENTS.md` | 運用ルールの正本。エージェントがそのまま実行できる具体的な手順とコマンドを書く |
| `CLAUDE.md` | `@AGENTS.md` の読み込みだけ（Claude Code 用） |
| `dev-rules/index.html` | `AGENTS.md` と同じ内容の人向け解説版。`design/index.html` の CSS トークンとレイアウトを踏襲 |
| `.github/ISSUE_TEMPLATE/implementation.md` | 実装要件の Issue テンプレート（背景 / やりたいこと / 受け入れ条件 / 範囲外） |
| `.github/pull_request_template.md` | PR テンプレート（`Closes #`、概要、SSOT/GAP/TASKS へのリンク、検証チェックリスト、既知の課題） |
| `specs/_template/SSOT.md` `GAP.md` `TASKS.md` | specs のテンプレート |
| `.gitignore` | `.worktrees/`、`.claude/worktrees/` |

### ルールの内容（AGENTS.md）

1. 開発フロー（全変更共通。ドキュメントだけの変更も同じ）
   1. 実装要件を Issue に起こす
   2. Issue ごとに worktree を切る（`.worktrees/<issue番号>-<slug>`、ブランチ `<種類>/<issue番号>-<slug>`、`origin/main` から）。メインのチェックアウトは main の更新専用
   3. `specs/<issue番号>-<slug>/` に SSOT.md → GAP.md → TASKS.md を書いてコミット
   4. 早い段階で Draft PR（`Closes #<番号>`）
   5. TASKS を上から TDD で実装し、チェックを付ける
   6. 必須チェック（typecheck / test / build / 画面確認 / 設計ノート更新）
   7. マージ条件を満たしたら `gh pr ready` → `gh pr merge --merge --delete-branch`。実装者がマージしてよい
   8. マージ後: deploy 成功確認、worktree 削除、メインのチェックアウトで `git pull`
2. マージ条件: TASKS 全完了、受け入れ条件を全て満たす、必須チェック全通過、main 取り込み済みで衝突なし（migration 番号含む）、PR 本文記入済み、GAP で「別 Issue」にしたものは Issue 化済み
3. SSOT / GAP / TASKS の定義（SSOT ができた後は SSOT が正。仕様変更は SSOT を先に直す。恒久的な仕様はマージ時に設計ノートへ反映）
4. TDD（Red → Green → Refactor、層ごとのテストの書き方、バグ修正は再現テストから、テストを弱めない）
5. Clean Architecture（server: http → usecase → domain、infra は usecase の port を実装、index.ts が組み立て。web: 画面は表示とイベントだけ、ロジックは `.ts`）
6. AI エージェントの役割（親 / サブ）と、人の指示なしにしてはいけないこと
7. 既存の内容（構成、コマンド、DB、コミット/PR、個人情報、外部共有モード、iPad 向け UI）は保持
8. 未決事項: PR 時点の CI、ブランチ保護（TBD）。マージ前レビューは決定済みなので削除

### 画面（dev-rules/index.html）

- 作業の流れの図を新フローに更新
- 「実装する人のやること」チェックリストを新フローに合わせる
- SSOT/GAP/TASKS、TDD、Clean Architecture の節を追加
- Clean Architecture は層と依存の向きの図（インライン SVG、色はテーマトークン）

## 範囲外

- 既存コード（`app/server/src/http/app.ts` など）の Clean Architecture への書き換え（GAP に記録し別 Issue）
- CI・ブランチ保護の設定変更

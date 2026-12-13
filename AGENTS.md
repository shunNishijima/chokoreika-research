# AGENTS.md

超幸齢化プロジェクト（朝ご飯会 受付アプリと設計ノート）の開発運用ルール。
Codex・Claude Code・その他のコーディングエージェント、人間の開発者すべてに適用する。

- **このファイルが正本**。ルールを変えるときはここだけを直す（`CLAUDE.md` はこのファイルを読み込むだけ）。
- 人間向けの解説版: `dev-rules/index.html`（GitHub Pages の `/dev-rules/`）。このファイルを変えたら解説版も同じ内容に揃える。
- **main に入ったものはそのまま本番に出る**。main への push で、`app/`・`reception/` はテスト後に Cloud Run へ自動デプロイされ、設計ノートは GitHub Pages に公開される。

## リポジトリの構成

| パス | 内容 | main に push したとき |
|---|---|---|
| `app/` | 受付アプリ本体（`server`: Hono + Drizzle + PostgreSQL/PGlite、`web`: React + Vite + Tailwind）。npm workspaces | テスト後に Cloud Run `choko-checkin` へ**本番自動デプロイ** |
| `reception/` | 旧試作（データは端末内） | テスト後に Cloud Run `choko-reception` へ自動デプロイ |
| `index.html`, `design/`, `guide/`, `checkin/`, `neko/`, `dev-rules/` | 設計ノート・詳細設計・使い方・入口ページ・運用ルール解説版 | GitHub Pages で即公開 |
| `specs/` | Issue ごとの SSOT / GAP / TASKS（`specs/_template/` がテンプレート） | GitHub Pages の公開対象に含まれる |
| `.github/` | CI（`workflows/ci.yml`）・CD（`workflows/deploy.yml`）、ワークフローから呼ぶスクリプト（`scripts/`）、Issue・PR テンプレート | `deploy.yml` を変えると両サービスを再デプロイ |

リポジトリは **public**。

- **CI**（`.github/workflows/ci.yml` の `check`）: PR を作る・更新するたびに、ワークフローの検査（actionlint）・型チェック・テスト・ビルド・migration の生成漏れ検出・旧試作のテストを行う。チェックの中身はこのファイルだけに書く。同じ PR に続けて push すると、古い実行は自動でキャンセルされる。
- **CD**（`.github/workflows/deploy.yml`）: main への push で `ci.yml` を呼び、通ったものだけを Cloud Run にデプロイする。新しいリビジョンはトラフィックを流さずに作り、health（アプリは `/api/health`、旧試作は `/`）が通ってから全トラフィックを切り替える（`.github/scripts/deploy-cloud-run.sh`）。health が通らなければ切り替えずに失敗し、本番は直前のリビジョンのまま動き続ける。このときトラフィックは直前のリビジョンに固定され、次に成功したデプロイで「最新」に戻る。migration は health 確認の前（新しいリビジョンの起動時）に本番 DB へ適用されるので、切り替えなかった場合も残る。
- **main のブランチ保護**: PR 必須（レビュー承認は不要）、`check` が通っていて main を取り込み済みでないとマージできない、force push と削除は禁止。管理者にも適用する。

## コマンド（`app/` で実行、Node 24）

```sh
npm ci                          # 依存を入れる（worktree ごとに必要）
npm run dev                     # server(:8080) と web(:5173) を起動。DATABASE_URL が無ければ PGlite（.data/pglite）を使う
npm run typecheck               # 型チェック（server + web）
npm test                        # テスト（server + web）
npm run build                   # 本番ビルド
npm run db:generate -w server   # schema.ts から migration を生成
```

- 一部だけテストする: `npm test -w server` / `npm test -w web`。
- 旧試作のテストはリポジトリ直下で `node --test reception/core.test.js`。
- `npm run dev` はポートが固定（vite の proxy も 8080 固定）。**dev サーバーは全 worktree を通して同時に1つだけ**起動する。

## 開発フロー

**すべての変更でこの順に進める。ドキュメントだけの変更も同じ。** 1つの Issue・ブランチ・PR は1つの目的に絞る。

以下、`<N>` は Issue 番号、`<slug>` は英小文字とハイフンの短い名前（例 `sc-report-filter`）、`<種類>` はコミットの種類（`feat` / `fix` / `docs` など）。

### 1. Issue を起こす

`.github/ISSUE_TEMPLATE/implementation.md` の見出し（背景 / やりたいこと / 受け入れ条件 / 範囲外）で本文を書き、Issue にする。

```sh
gh issue create --title "<タイトル>" --body-file <本文ファイル>
```

### 2. worktree を切る

リポジトリのルート（メインのチェックアウト）で実行する。**メインのチェックアウトは main の更新専用で、そこで実装しない。**

```sh
git fetch origin
git worktree add .worktrees/<N>-<slug> -b <種類>/<N>-<slug> origin/main
cd .worktrees/<N>-<slug>/app && npm ci
```

以降のコマンドは、特に断りがなければ worktree のルート（`.worktrees/<N>-<slug>`）で実行する。

- `origin/main` から切ったブランチは upstream が `origin/main` になる。**初回の push は必ずブランチ名を明示する**: `git push -u origin <種類>/<N>-<slug>`。
- `.worktrees/` は `.gitignore` 済み。

### 3. SSOT → GAP → TASKS を書く

`specs/_template/` をコピーし、SSOT.md → GAP.md → TASKS.md の順に書いてコミットする（定義は下の「SSOT / GAP / TASKS」）。

```sh
mkdir -p specs/<N>-<slug> && cp specs/_template/*.md specs/<N>-<slug>/
# 書いたら
git add specs/<N>-<slug> && git commit -m "docs(specs): #<N> <要件> の SSOT・GAP・TASKS を追加"
git push -u origin <種類>/<N>-<slug>
```

SSOT.md ができたら、Issue 本文の末尾に SSOT.md へのリンクを足す（`gh issue edit <N> --body-file <file>`）。

### 4. Draft PR を作る

早い段階で作る。本文は `.github/pull_request_template.md` に従い、先頭に `Closes #<N>` を書く。

```sh
gh pr create --draft --base main --title "<Issue と同じタイトル>" --body-file <本文ファイル>
```

### 5. TASKS を TDD で実装する

TASKS.md を上から1つずつ、Red → Green → Refactor で実装する（下の「TDD」）。1タスク終わるごとに TASKS.md のチェックを付けてコミット・push する。

### 6. 必須チェック

`app/` で実行し、すべて通す。

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `reception/` を触ったら、リポジトリ直下で `node --test reception/core.test.js`
- [ ] 画面を変えたら `npm run dev` で起動して確かめた（受付は iPad 横向き相当のサイズでも見る）
- [ ] 機能・画面・指標を変えたら、恒久的な仕様を設計ノート（`index.html` の該当タブ・`design/`・使い方）に反映した

CI でも同じチェック（画面確認と設計ノート以外）が走るが、手元で先に通してから push する。`schema.ts` を変えて migration を生成し忘れると CI が失敗する。

### 7. マージする

下の「マージ条件」をすべて満たしたら、**実装者（人・エージェント）がマージしてよい**。メインのチェックアウトで実行する。

```sh
gh pr ready <PR番号>
git worktree remove .worktrees/<N>-<slug>      # push 済みを確認してから。先に外すと --delete-branch がローカルブランチも消せる
gh pr merge <PR番号> --merge --delete-branch
git pull
```

### 8. マージ後

- `app/`・`reception/`・`deploy.yml` を変えたときは、GitHub Actions の `deploy` が成功したのを確かめる。
  ```sh
  gh run list --workflow deploy.yml --branch main --limit 1
  gh run watch <run-id> --exit-status
  ```
- ドキュメントだけの変更では `deploy` は動かない（GitHub Pages の公開だけ）。
- 失敗すると、`deploy` の `notify-failure` ジョブが `deploy-failure` ラベルの Issue を自動で開く（開いているものがあればコメントを足す）。原因と対応をその Issue に書き、直して `deploy` が成功したら閉じる。

### マージ条件

すべて満たすまでマージしない。

- [ ] TASKS.md のチェックがすべて付いている
- [ ] SSOT.md の受け入れ条件をすべて満たしている
- [ ] 必須チェックがすべて通っている
- [ ] PR の CI（`check`）が通っている（ブランチ保護により、通っていないとマージできない）
- [ ] main を取り込み済みで衝突がない（migration 番号の衝突を含む。`git fetch origin && git merge origin/main`）
- [ ] PR 本文の「概要・検証・既知の課題」を書いた
- [ ] GAP.md で「別Issue」にしたものを Issue 化した

## SSOT / GAP / TASKS

`specs/<N>-<slug>/` に置く。テンプレートは `specs/_template/`。

### SSOT.md（仕様の唯一の正）

- 書くこと: 目的、受け入れ条件、仕様（画面・API・データ・指標）、範囲外。
- Issue は要件の入口。**SSOT.md ができた後は SSOT.md が正**（Issue 本文には SSOT.md へのリンクを足す）。
- 仕様が変わったら、**先に SSOT.md を直してからコードを直す**。
- マージ時に、恒久的な仕様は設計ノート（`index.html`・`design/`）に反映する。

### GAP.md（SSOT と現状の差分）

表で書く。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 例: 参加記録 API の層 | `app/server/src/http/app.ts:69` の `createApp` 内で Drizzle を直接呼ぶ | usecase 経由で repository を呼ぶ | 別Issue |

対応は `このPR` / `別Issue` / `対応しない`（理由を書く）のどれか。

### TASKS.md（タスク分解）

- GAP の「このPR」から導く。チェックボックスで、実装順に並べる。
- 1タスク = **先に書くテスト（ファイルとテスト名）＋実装＋完了条件**。
- 小さく保つ。1タスクで Red → Green → Refactor が1周する大きさにする。

## TDD

- **Red → Green → Refactor**。テストを先に書き、失敗するのを確かめてから実装する。
- 可能なら、テスト（Red）のコミットを実装より先に積む。例: `test(app/server): SC別の初参加数を集計する` → `feat(app/server): SC別の初参加数を集計する`。
- **バグ修正は、再現するテストを先に書く**。
- **テストを消したり弱めたりして通さない**。

層ごとのテストの書き方:

| 層 | テストの書き方 | 置き場所 |
|---|---|---|
| server `domain` | 純粋関数の単体テスト | `app/server/src/domain/*.test.ts` |
| server `usecase` | repository の fake（メモリ上の実装）を渡す単体テスト | `app/server/src/usecase/*.test.ts` |
| server `http` | `createDb({ memory: true })`（PGlite のメモリ DB）と `app.request()` で結合テスト | `app/server/src/http/*.test.ts` |
| web | 純粋ロジックを `.ts` に切り出してテスト（例 `src/admin/reportState.ts`） | `app/web/test/*.test.tsx` |

- server のテストは `src/<層>/` の直下に置く（`src/**/*.test.ts` は sh で展開されるので、2階層以上深いと拾われない）。
- web のテストファイル名は `*.test.tsx`（`test/*.test.tsx` しか実行されない）。

## Clean Architecture

### server（`app/server/src/`）

```
http  ──▶  usecase  ──▶  domain
              ▲
            infra（usecase の port を実装）
compose.ts が全部を組み立てる（composition root）。index.ts は環境変数を読んで起動するだけ
```

| 層 | 置き場所 | 役割 | import してよいもの |
|---|---|---|---|
| `domain` | `src/domain/` | 純粋なルールと計算（指標・報告書・質問など） | domain だけ。**hono / drizzle / zod / node の I/O は禁止** |
| `usecase` | `src/usecase/` | アプリケーションの処理。必要な repository のインターフェース（port）をここで定義する | domain、自分の port。**hono / drizzle は禁止** |
| `http` | `src/http/` | Hono のルート、zod による入力検証、レスポンス整形 | usecase、domain、hono、zod |
| `infra` | `src/infra/`（既存の `src/db/` は infra 相当として当面そのまま） | Drizzle による repository 実装。usecase の port を実装する | usecase の port、domain、drizzle |
| 組み立て | `src/compose.ts`（テストからも使う）、`src/index.ts`（環境変数を読んで起動する） | infra の実装を作って usecase に渡し、http に渡す | すべて |

- **依存は内側（domain の方向）にだけ向ける。**
- `src/http/` は usecase を呼ぶだけで、drizzle・`src/db/`・`src/infra/`・`node:crypto` を import しない（#6 で切り出し済み。`src/usecase/architecture.test.ts` が http のファイル全体を検査する）。**ルートを足すときも**、DB を使う処理は usecase と repository（port は usecase、実装は infra）に書く。

### web（`app/web/src/`）

- 画面（`.tsx`）は表示とイベントだけを書く。
- 状態遷移・計算・整形は `.ts` の純粋関数（またはフック）に切り出し、`test/` でテストする。
- API 呼び出しは `src/lib/api.ts` を経由する。

## DB（Drizzle）

- スキーマは `app/server/src/db/schema.ts`。変えたら `npm run db:generate -w server` で `app/server/drizzle/` に SQL と `meta/` を生成し、**両方コミットする**。
- 既存の migration ファイルは編集・削除しない。直したいときは新しい migration を足す。
- migration はサーバー起動時に**本番 DB にも自動で適用される**。列の削除・型変更・NOT NULL 追加など既存データを壊しうる変更は、PR 本文に影響と戻し方を書く。
- 2つのブランチが同時に migration を足すと番号が衝突する。マージ前に main を取り込み、衝突したら自分の側を作り直す。

## コミットと PR の書き方

コミットメッセージ: `種類(範囲): 日本語で何をしたか`

- 種類: `feat` / `fix` / `docs` / `test` / `refactor` / `ci` / `chore`
- 範囲の例: `app`, `app/server`, `app/web`, `app/admin`, `reception`, `neko`, `design`, `specs`, `ci`
- 例: `fix(app/server): 滞在時間から5分未満（押し間違い）を除く`

PR 本文（`.github/pull_request_template.md`）:

- 先頭に `Closes #<N>`
- **概要**: 何を・なぜ変えたか（利用者から見た変化）と、SSOT / GAP / TASKS へのリンク
- **検証**: 実行したチェックと、画面で確かめたこと
- **既知の課題**: 未対応のこと、気づいた問題（無ければ「なし」）

## 守ること

- **個人情報・秘密情報をコミットしない**。参加者の実データ、メールアドレス、`app/.deploy-config`、`.env`、API キー、OAuth の値は入れない。テストやスクリーンショットはデモデータだけを使う。
- 報告書の「外部共有モード（5人未満を隠す）」は既定オンのまま保つ。集計を足すときも、外に出す資料で少人数の区分が見えないようにする。
- 受付画面は高齢の参加者が iPad で使う。大きなボタン、平易な日本語、少ない手順を保つ。
- 画面の文言・コードのコメント・ドキュメントは日本語で書く。

## AI エージェント

### 役割

| 役割 | やること |
|---|---|
| 親エージェント（オーケストレーター） | Issue 作成、worktree 作成、サブエージェントへの指示、結果の検証（必須チェックの再実行・差分のレビュー）、マージ |
| サブエージェント | 指定された worktree の中で SSOT / GAP / TASKS と TDD での実装、コミット、push、Draft PR 作成まで。**worktree の外は触らない。マージしない** |

サブエージェントを使えないツールでは、同じ手順を1つのエージェントが順に行う。

### ツールごとの読み込み

| ツール | 読むファイル | 仕組み |
|---|---|---|
| Codex | `AGENTS.md` | 自動で読む |
| Claude Code | `CLAUDE.md` | 中身は `@AGENTS.md` の読み込みだけなので、同じルールが入る |
| その他 | `AGENTS.md` | AGENTS.md に対応したツールは自動で読む。対応していなければ最初の指示で読ませる |

### 人の明示的な指示なしにしてはいけないこと

- `app/deploy/gcp.sh`、`gcloud` によるリソース作成・デプロイ・設定変更（課金が発生する。人が手で実行する）
- main への直接 push、force push
- 既存 migration の書き換え、本番 DB への接続
- GitHub の Secrets・Variables・ブランチ保護の変更
- マージ条件を満たさない PR のマージ

指示なしで行ってよいこと: Issue の作成、作業ブランチの push、PR の作成、マージ条件を満たした PR のマージ。

## 未決事項

- なし

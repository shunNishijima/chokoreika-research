# TASKS: 受付 API を usecase / infra に分ける（#6 の1本目）

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- 1タスク = Red → Green → Refactor 1周で終わる大きさにする。
- 終わったらチェックを付けてコミットする。
- 振る舞いを変えないリファクタリングなので、http の結合テスト（`app/server/src/http/*.test.ts`）は最初から最後まで通ったままにする。

- [x] **1. port と fake を用意し、survey usecase（選択肢リスト・質問の初期投入と一覧）を作る**
  - 先に書くテスト: `app/server/src/usecase/survey.test.ts` の「given 初期状態 / when 質問一覧 / then 最初からある質問が入り、老人会・市町村の選択肢は設定の一覧から作られる」「given 何度呼んでも / when 初期投入 / then 重複せず、編集済みの内容を上書きしない」「given 出さない質問 / when 受付向けの一覧 / then 含めない」
  - 実装: `src/usecase/ports.ts`、`src/usecase/memory.fake.ts`（`tsconfig.json` の `exclude` に `*.fake.ts`）、`src/usecase/survey.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **2. kioskDevice usecase（端末の登録・判定、合言葉の設定）**
  - 先に書くテスト: `app/server/src/usecase/kioskDevice.test.ts` の「given 合言葉が未設定 / when 端末を登録 / then 登録できない」「given 正しい合言葉 / when 端末を登録 / then 端末の目印が返り、その目印は登録済みと判定される」「given 合言葉を変えた / when 古い目印 / then 登録済みと判定されない」「given 試用モード / when 目印なし / then 登録済みとみなす」「given 合言葉を設定 / when 保存 / then ハッシュで保存され、設定済みになる」
  - 実装: `src/usecase/kioskDevice.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **3. kiosk usecase: 会の認可、老人会・活動・会の一覧と開始、セッション**
  - 先に書くテスト: `app/server/src/usecase/kiosk.test.ts` の「会の認可（端末・トークン・どちらもなし・会がない）」「活動名は保存した名前と過去の会の種類を重複なしで返す」「会の一覧は直近60日のその老人会の会だけ」「会の開始は東京の今日の日付で作り、同じ組み合わせなら既存の会を返して次回の日付を更新し、老人会を一覧に足す」「セッションは選択肢と出す質問を返す」
  - 実装: `src/usecase/kiosk.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **4. kiosk usecase: 登録・受付・退出**
  - 先に書くテスト: `app/server/src/usecase/kiosk.test.ts` の「同意ありは属性と追加質問の回答を保存する」「同意なしは属性も回答も保存しない」「追加質問の回答が不正なら invalid」「ID が衝突したら取り直し、5回続けて失敗したら投げる」「受付は unknown / ok / already」「退出は unknown / not-checked-in / ok（時刻と気持ち）」
  - 実装: `src/usecase/kiosk.ts`
  - 完了条件: `npm test -w server` が通る
- [ ] **5. infra・http・組み立てを切り替える**
  - 先に書くテスト: `app/server/src/usecase/architecture.test.ts` の「usecase は hono・drizzle・db・infra・http を import しない」「受付ルート（http/kiosk.ts）は drizzle とスキーマを import しない」
  - 実装: `src/infra/`（Drizzle の repository、`crypto.ts`、`index.ts` の `createRepositories`）、`src/http/kiosk.ts`、`src/http/app.ts`（`createHttpApp`。管理ルートは共通処理の呼び出し先だけ変える）、`src/compose.ts`（`createApp`）、`src/index.ts`。既存テスト7ファイルの `createApp` の import 元を `../compose.js` にする
  - 完了条件: `npm run typecheck`・`npm test` が通る（既存の http 結合テストを含む）
- [ ] **6. 運用ルールの「組み立て」を更新する**
  - 先に書くテスト: なし（文書のみ）
  - 実装: `AGENTS.md` と `dev-rules/index.html` の Clean Architecture に `src/compose.ts` を足す
  - 完了条件: 2つのファイルの内容が一致している
- [ ] **7. 全体の確認**
  - 先に書くテスト: なし
  - 実装: `app/` で `npm run typecheck`・`npm test`・`npm run build`。main を取り込む
  - 完了条件: すべて通り、PR の `check` が通る

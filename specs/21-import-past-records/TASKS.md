# TASKS: 過去の記録（Excel・CSV）を管理画面から取り込めるようにする

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- 1タスク = Red → Green → Refactor 1周で終わる大きさにする。
- 終わったらチェックを付けてコミットする。

- [x] **1. domain: 表の読み取り・日付・行の検査・取り込み先の決め方**
  - 先に書くテスト: `app/server/src/domain/importer.test.ts` の「いろいろな日付の書き方を YYYY-MM-DD にする」「見出しの別名と知らない列」「おかしな値は行番号つきで理由を返す」「同じ名前の行・IDの行・名前なしの行を同じ人と同じ会にまとめる」「ない参加者ID・同じ名前が既存に2人はエラーで、メッセージに名前を入れない」「同意「いいえ」の行がある人は同意なし」
  - 実装: `app/server/src/domain/importer.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **2. DB: imports 表と import_id**
  - 先に書くテスト: なし（3・4 のテストで使う）
  - 実装: `app/server/src/db/schema.ts`、`npm run db:generate -w server` で `drizzle/0006_*.sql` と `meta/`
  - 完了条件: `npm run typecheck`・`npm test -w server` が通る
- [x] **3. usecase: 確認・取り込み・履歴・取り消し**
  - 先に書くテスト: `app/server/src/usecase/adminImport.test.ts` の「日付の列がない・記録の行がない」「確認は数と直すところを返し、何も保存しない」「直すところがあれば取り込まない」「取り込むと会・人・出席を 10:00（Asia/Tokyo）で作り、既存の会・人にまとめ、同意なしの人は属性を保存しない」「デモ・テストの会や人にはまとめない」「既にある出席は入れずに数える」「取り消すとその取り込みの出席と、ほかに記録のない会・人が消え、受付の記録は残る」
  - 実装: `app/server/src/usecase/ports.ts`（`ImportRepository` と型）、`memory.fake.ts`、`app/server/src/usecase/adminImport.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **4. infra・http・組み立て**
  - 先に書くテスト: `app/server/src/http/import.test.ts`（管理者でなければ 401、日付の列がない表は 400、直すところがあれば入れない、確認 → 取り込み → 集計 → もう一度 → 取り消し、受付の記録は残る）、`app/server/src/http/adminNoNames.test.ts` に取り込みの API を足す、`app/server/src/usecase/architecture.test.ts` に `http/adminImport.ts` を足す
  - 実装: `app/server/src/infra/importRepository.ts`、`infra/index.ts`、`app/server/src/http/adminImport.ts`、`http/app.ts`、`compose.ts`
  - 完了条件: `npm run typecheck`・`npm test` が通る
- [x] **5. web: ファイルの読み取り（純粋ロジック）**
  - 先に書くテスト: `app/web/test/importFile.test.tsx` の「CSV の引用符・カンマ・改行・CRLF」「UTF-8 と Shift_JIS と BOM」「Excel のセル（日付・数・空）を文字にし、記録のないシートを除く」「ひな形は BOM 付きの見出し行」「期間の表示」
  - 実装: `app/web/src/admin/importFile.ts`、`app/web/package.json`（`read-excel-file`）
  - 完了条件: `npm test -w web` が通る
- [x] **6. web: 「過去の記録」タブ**
  - 先に書くテスト: なし（表示とイベントだけ。ロジックは 5 でテスト済み）
  - 実装: `app/web/src/admin/Import.tsx`、`app/web/src/admin/Admin.tsx`
  - 完了条件: `npm run typecheck`・`npm run build` が通り、受付の画面のチャンクに `read-excel-file` が入らない
- [ ] **7. 設計ノート・使い方**
  - 先に書くテスト: なし
  - 実装: `index.html`（管理画面のタブ・データ設計・使い方のタブ）、`design/index.html`（管理 API）
  - 完了条件: 取り込みのタブ・`imports` 表・API が書かれている
- [ ] **8. 全体の確認**
  - 先に書くテスト: なし
  - 実装: `app/` で `npm run typecheck`・`npm test`・`npm run build`
  - 完了条件: すべて通る

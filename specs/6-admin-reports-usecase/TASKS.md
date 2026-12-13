# TASKS: 管理 API の集計系を usecase / infra に分け、http から Drizzle をなくす（#6 の3本目）

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- 1タスク = Red → Green → Refactor 1周で終わる大きさにする。
- 終わったらチェックを付けてコミットする。
- 振る舞いを変えないリファクタリングなので、http の結合テスト（`app/server/src/http/*.test.ts`）は最初から最後まで通ったままにする。

- [x] **1. CSV の組み立てを domain に移す**
  - 先に書くテスト: `app/server/src/domain/csv.test.ts` の「先頭に BOM と列の見出しを付け、指定した列だけを指定した順で出す」「null・undefined は空、カンマ・引用符・改行を含む値は引用符で囲み、引用符は2つにする」「行がなければ見出しだけ」
  - 実装: `app/server/src/domain/csv.ts`（`csvCell`・`toCSV`）。`app/server/src/http/app.ts:33-39` から移す
  - 完了条件: `npm test -w server` が通る
- [x] **2. adminReports usecase: デモデータの有無・投入・削除**
  - 先に書くテスト: `app/server/src/usecase/adminReports.test.ts` の「デモ会場の会があれば present」「デモデータの投入は今日（Asia/Tokyo）から作り、会ごとに受付トークンを振り、参加者の ID を今の最大の続きから振り、老人会を選択肢の末尾に足す」「既にあれば何も入れず created: false」「削除はデモの会・出席・参加者だけを消し、実データは残す」
  - 実装: `app/server/src/usecase/ports.ts`（`DemoRepository`・`NewDemo`）、`app/server/src/usecase/memory.fake.ts`、`app/server/src/usecase/adminReports.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **3. adminReports usecase: ダッシュボード・報告書**
  - 先に書くテスト: `app/server/src/usecase/adminReports.test.ts` の「ダッシュボードは追加した質問（builtin でないもの）と回答を含めて集計する」「デモを除く指定ならデモ・テストの会と参加者、その出席・回答を除いて集計する」「hideSmall なら5人未満を隠す」「報告書は asOf を今日（Asia/Tokyo）にし、hideSmall なら5人未満を隠す」
  - 実装: `app/server/src/usecase/ports.ts`（`AttendanceRepository.list`・`AnswerRepository.list`）、`app/server/src/usecase/memory.fake.ts`、`app/server/src/usecase/adminReports.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **4. adminReports usecase: CSV**
  - 先に書くテスト: `app/server/src/usecase/adminReports.test.ts` の「4種の CSV の列と並び（名前の列はない）」「デモを除く指定なら実データだけ」「ない名前は null」
  - 実装: `app/server/src/usecase/ports.ts`（`AttendanceRepository.exportRows`・`AnswerRepository.exportRows`、CSV の行の型）、`app/server/src/usecase/memory.fake.ts`、`app/server/src/usecase/adminReports.ts`
  - 完了条件: `npm test -w server` が通る
- [ ] **5. infra・http・組み立てを切り替え、http から Drizzle をなくす**
  - 先に書くテスト: `app/server/src/usecase/architecture.test.ts` の「http のファイル（テストを除く）は drizzle とスキーマ・DB・infra・node:crypto を import しない」（`http/kiosk.ts`・`http/adminRecords.ts` だけの検査を、`http/*.ts` 全体の検査に広げる）
  - 実装: `app/server/src/infra/attendanceRepository.ts`・`answerRepository.ts`・`demoRepository.ts`・`index.ts`、`app/server/src/http/adminReports.ts`、`app/server/src/http/app.ts`（集計系ルートと `db` を外す）、`app/server/src/compose.ts`
  - 完了条件: `npm run typecheck`・`npm test` が通る（既存の http 結合テストを含む）。`grep -rn "drizzle-orm\|db/schema\|db/client" app/server/src/http/` がテスト以外で何も出ない
- [ ] **6. 運用ルールの記述を直す**
  - 先に書くテスト: なし（ドキュメント）
  - 実装: `AGENTS.md:208`、`dev-rules/index.html:399`（同じ内容で）
  - 完了条件: 2つの記述が一致し、事実と合う
- [ ] **7. 全体の確認**
  - 先に書くテスト: なし
  - 実装: `app/` で `npm run typecheck`・`npm test`・`npm run build`。main を取り込む
  - 完了条件: すべて通り、PR の `check` が通る

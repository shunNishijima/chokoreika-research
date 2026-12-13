# TASKS: 管理 API の登録系を usecase / infra に分ける（#6 の2本目）

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- 1タスク = Red → Green → Refactor 1周で終わる大きさにする。
- 終わったらチェックを付けてコミットする。
- 振る舞いを変えないリファクタリングなので、http の結合テスト（`app/server/src/http/*.test.ts`）は最初から最後まで通ったままにする。

- [x] **1. adminEvents usecase: 会の一覧・作成・更新・詳細**
  - 先に書くテスト: `app/server/src/usecase/adminEvents.test.ts` の「会の一覧は新しい順で出席数を付け、デモを除く指定ならデモ会場・テストの会を除く」「会の作成は新しい受付トークンを振る」「会の更新は渡した項目だけ変え、ない会は null」「会の詳細は受付時刻の順の出席を名前なしで返し、ない会は null」
  - 実装: `src/usecase/ports.ts`（型とメソッド）、`src/usecase/memory.fake.ts`、`src/usecase/adminEvents.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **2. adminEvents usecase: 出席の役割・削除、参加者の一覧・テストの印**
  - 先に書くテスト: `app/server/src/usecase/adminEvents.test.ts` の「出席の役割を変え、ない出席は null」「出席を消す」「参加者の一覧は ID 順で名前を含まず、デモを除く指定なら名前の目印・テストの印の人を除く」「テストの印を変えた参加者を名前なしで返し、ない ID は null」
  - 実装: `src/usecase/ports.ts`、`src/usecase/memory.fake.ts`、`src/usecase/adminEvents.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **3. adminSurvey usecase: 選択肢の置き換え、質問の追加・並べ替え・更新・削除**
  - 先に書くテスト: `app/server/src/usecase/adminSurvey.test.ts` の「選択肢は重複を除いて置き換える」「質問の追加は最初からある質問を入れたうえで key を振り、並び順を最大 + 10 にする。文字の質問は選択肢を空にする」「並べ替えは 0, 10, 20 ...」「更新: ない質問は not-found、最初からある質問の種類・選択肢は builtin-locked、選択肢なし・重複は invalid-options、最初からある質問は選択肢を設定の一覧から作って返す」「削除: ない質問は not-found、最初からある質問は builtin」
  - 実装: `src/usecase/ports.ts`、`src/usecase/memory.fake.ts`、`src/usecase/adminSurvey.ts`
  - 完了条件: `npm test -w server` が通る
- [x] **4. infra・http・組み立てを切り替える**
  - 先に書くテスト: `app/server/src/usecase/architecture.test.ts` の「管理の登録系ルート（http/adminRecords.ts）は drizzle とスキーマ・infra・node:crypto を import しない」
  - 実装: `src/infra/*Repository.ts`（足したメソッド）、`src/infra/crypto.ts`（`randomQuestionKey`）、`src/http/adminRecords.ts`、`src/http/app.ts`（登録系ルートを外し、認証ミドルウェアの後に付ける）、`src/compose.ts`
  - 完了条件: `npm run typecheck`・`npm test` が通る（既存の http 結合テストを含む）
- [ ] **5. 全体の確認**
  - 先に書くテスト: なし
  - 実装: `app/` で `npm run typecheck`・`npm test`・`npm run build`。main を取り込む
  - 完了条件: すべて通り、PR の `check` が通る

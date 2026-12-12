# TASKS: 管理画面と管理 API に参加者の名前を出さない（DB には保持）

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- 1タスク = Red → Green → Refactor 1周で終わる大きさにする。
- 終わったらチェックを付けてコミットする。

- [x] **1. 管理 API に出す参加者の項目を domain で決める**
  - 先に書くテスト: `app/server/src/domain/adminView.test.ts` の「given 名前付きの参加者 / when 管理API向けに絞る / then 名前は含まれず、許可リストの項目だけが残る」
  - 実装: `app/server/src/domain/adminView.ts` に `ADMIN_PARTICIPANT_FIELDS` と `toAdminParticipant()` を追加（hono・drizzle を import しない）
  - 完了条件: テストが通る
- [x] **2. 管理 API のレスポンスから名前を除く**
  - 先に書くテスト: `app/server/src/http/adminNoNames.test.ts` の「given 名前付きで受付した参加者 / when 管理APIを順に呼ぶ / then どのレスポンスにも名前が含まれない」と「given 名前付きで受付 / when 登録 / then DB の participants.name に保存される」
  - 実装: `app/server/src/http/app.ts` の `GET /participants` と `PATCH /participants/:code` を `toAdminParticipant()` で絞る。`GET /events/:id` の select から `name` を除く。既存テスト（`app.test.ts`・`demo.test.ts`）の管理 API の `name` 依存を、DB 直読みと `code` での確認に置き換える
  - 完了条件: `npm test -w server` が通る
- [x] **3. 管理画面から名前の列と名前前提の文言を除く**
  - 先に書くテスト: `app/web/test/adminNoNames.test.tsx` の「participants tab shows no name column even if the API sent one」と「event attendance list shows no name column even if the API sent one」
  - 実装: `app/web/src/admin/Participants.tsx`・`Events.tsx` の型と列から名前を除く。`Participants.tsx` の説明文と `Admin.tsx` の注意書きを直す
  - 完了条件: `npm test -w web` と `npm run typecheck` が通る
- [x] **4. コメントと設計ノートを直す**
  - 先に書くテスト: なし（文書のみ）
  - 実装: `app/server/src/db/schema.ts` のコメント、`index.html`、`design/index.html` の名前の記述を直す
  - 完了条件: `grep -n "名前" index.html design/index.html` で、管理画面に名前が出る前提の記述が残っていない
- [x] **5. 全体の確認**
  - 先に書くテスト: なし
  - 実装: `app/` で `npm run typecheck`・`npm test`・`npm run build`。可能ならローカルで受付→管理画面を目視
  - 完了条件: すべて通り、`git diff --stat origin/main` に意図しない変更がない

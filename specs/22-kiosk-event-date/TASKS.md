# TASKS: 受付で会の日付（今日／別の日）を選べるようにする

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- 1タスク = Red → Green → Refactor 1周で終わる大きさにする。
- 終わったらチェックを付けてコミットする。

- [x] **1. 会の日付を判定する（domain）**
  - 先に書くテスト: `app/server/src/domain/dates.test.ts` の「given 今日・過去・1年先まで / when 会の日付を判定 / then 使える」「given ありえない日付・形の違う文字列 / when 判定 / then 使えない」「given 2000-01-01 より前 / when 判定 / then 使えない」「given 今日から366日後 / when 判定 / then 使えない（365日後は使える）」
  - 実装: `app/server/src/domain/dates.ts` に `isValidEventDate(date, today)`
  - 完了条件: `npm test -w server` が通る
- [x] **2. 会を始めるときに日付を受け取る（usecase）**
  - 先に書くテスト: `app/server/src/usecase/kiosk.test.ts` の「given 日付を指定 / when 会を始める / then その日付の会を作り、同じ老人会・活動・日付なら同じ会を開く」「given 使えない日付 / when 会を始める / then 作らずに invalid-date を返す」。既存の「今日の日付で作る」テストは日付なしのまま通す
  - 実装: `app/server/src/usecase/kiosk.ts` の `startEvent` に `date?` を足し、結果を `{ ok: true, created, event } | { ok: false, error: "invalid-date" }` にする
  - 完了条件: `npm test -w server` が通る
- [x] **3. API で日付を受け取る（http）**
  - 先に書くテスト: `app/server/src/http/eventDate.test.ts` の「given 試用モード / when 日付を指定して会を始める / then その日付の会ができ、同じ日付なら同じ会、受付の記録はその会に入る」「given ありえない日付・2000年より前・1年より先・形の違う日付 / when 会を始める / then 400」「given 日付なし / when 会を始める / then 今日（日本時間）の会」
  - 実装: `app/server/src/http/kiosk.ts` の `POST /events` の zod に `date: dateString.optional()` を足し、usecase の結果が invalid-date なら 400
  - 完了条件: `npm test -w server` が通る（`neko.test.ts`・`architecture.test.ts` を含む）
- [x] **4. 手順と日付の表示の判定（web の純粋関数）**
  - 先に書くテスト: `app/web/test/startEvent.test.tsx` の「given 今日と日付 / when 日付の区分 / then 過去の会・これからの会・今日」「given 日本時間の夜中 / when 今日の日付 / then 東京の日付」「given 手順 / when 番号 / then 老人会1・活動2・日付3、全体は3」
  - 実装: `app/web/src/kiosk/startEvent.ts`
  - 完了条件: `npm test -w web` が通る
- [x] **5. 受付の「いつの会ですか？」画面（web）**
  - 先に書くテスト: `app/web/test/startEvent.test.tsx` の「given 活動を選んだ / when 今日 / then 今日の日付で会を始め、次回の日付の画面は出ない」「given 別の日 / when 日付を選んで始める / then その日付を（過去の会）付きで出し、その日付で会を始める」「given 始められない / when 今日 / then エラーを出す」「given 日付の画面 / when 戻る / then 活動の画面」。既存の `activities.test.tsx` は通ったままにする
  - 実装: `app/web/src/kiosk/Kiosk.tsx` の `StartEvent` の手順を `club → kind → date` にし、「次回はいつですか？」を消す
  - 完了条件: `npm test -w web`・`npm run typecheck` が通る
- [x] **6. 設計ノートを直す**
  - 先に書くテスト: なし（文書のみ）
  - 実装: `index.html`（全体の流れ・① 運営が会を始める・3. 画面遷移）、`design/index.html`（API 表・試用モードの説明）
  - 完了条件: 「次回の日付」を受付で入れる記述が残っていない
- [x] **7. 全体の確認**
  - 先に書くテスト: なし
  - 実装: `app/` で `npm run typecheck`・`npm test`・`npm run build`
  - 完了条件: すべて通り、PR の `check` が通る
- [x] **8. 年・月・日の文字から会の日付を作る（web の純粋関数）**
  - 先に書くテスト: `app/web/test/startEvent.test.tsx` の「given 全角・半角の数字 / when 数字だけにする / then 半角の数字だけが残り、桁数で切る」「given 年・月・日 / when 日付を作る / then YYYY-MM-DD」「given 月か日が空 / when 日付を作る / then まだ（incomplete）」「given 2月30日・13月・0日 / when 日付を作る / then その日付はない（not-a-date）」「given 2000年より前・366日後 / when 日付を作る / then 範囲外（out-of-range）。365日後は使える」「given エラーの種類 / when 知らせる言葉 / then その日付はありません・選べるのは…」
  - 実装: `app/web/src/kiosk/startEvent.ts` に `digitsOnly`・`typedEventDate`・`typedDateMessage`（範囲の決まりはサーバーの `isValidEventDate` と同じ）
  - 完了条件: `npm test -w web` が通る
- [x] **9. 「別の日」を年・月・日の入力にし、スマホの幅に収める**
  - 先に書くテスト: `app/web/test/startEvent.test.tsx` の「given 別の日 / when 開く / then 年に今年が入り、月・日は空で、日付選び（type=date）は出ない」「given 別の日 / when 全角で月・日を入れて始める / then その日付を（過去の会）付きで出し、その日付で会を始める」「given ありえない日付・範囲外 / when 入れる / then 知らせて、始めるボタンは押せない」
  - 実装: `app/web/src/kiosk/Kiosk.tsx` の日付の画面だけ。年・月・日の欄（`type="text" inputMode="numeric"`、月に autoFocus）。小さい画面の文字・高さ・余白を小さくし、`md:` で今の大きさに戻す
  - 完了条件: `npm test -w web`・`npm run typecheck` が通る。390×844 で横にはみ出さず、入力欄と開始ボタンがスクロールせずに見える（画面確認は親エージェント）。768px 以上は今と同じ
- [x] **10. 設計ノートと全体の確認**
  - 先に書くテスト: なし
  - 実装: `index.html` の 3/3 の説明を年・月・日の入力に直す。`app/` で `npm run typecheck`・`npm test`・`npm run build`
  - 完了条件: すべて通り、PR の `check` が通る

# SSOT: 管理 API の登録系を usecase / infra に分ける（#6 の2本目）

- Issue: #6（3本の PR に分ける。この PR は2本目）
- この変更の仕様の正はこのファイル。Issue 本文は要件の入口。
- 仕様が変わったら、先にこのファイルを直してからコードを直す。
- マージ時に、恒久的な仕様は設計ノート（`index.html`・`design/`）に反映する。

## 目的

`app/server/src/http/app.ts` の管理ルート（`/api/admin/*`）は、ルート・zod の検証・Drizzle のクエリが同居している。
この PR では管理の**登録系**（会・出席・参加者・選択肢・質問）を、1本目（[`specs/6-kiosk-usecase/`](../6-kiosk-usecase/SSOT.md)）で決めた型どおり usecase / infra に分ける。

利用者から見た変化はない（API の入出力・ステータスコード・認可・管理 API に参加者の名前を出さない仕様は変えない）。

#6 の分け方:

1. 受付 `/api/kiosk/*`（PR #11、マージ済み）
2. **この PR**: 管理の登録系（events, attendances, participants, options, questions）
3. 最後の PR: 管理の集計系（demo, dashboard, report, export）と仕上げ（`Closes #6`）

## 受け入れ条件

- [ ] 登録系の管理ルートは `src/http/adminRecords.ts` にあり、`drizzle-orm`・`../db/*`・`../infra/*` を import しない（`src/usecase/architecture.test.ts` で確認）
- [ ] 登録系の usecase は repository の fake（メモリ実装）を渡す単体テストを持つ（`src/usecase/*.test.ts`）
- [ ] 管理の参加者の usecase は名前を返さない（`domain/adminView.ts` の `toAdminParticipant` を通す。usecase の単体テストで確認）
- [ ] 会の受付トークンと質問の key の生成は deps で受け取り、実装は `src/infra/crypto.ts` に置く（`src/http/` の登録系から `node:crypto` を使わない）
- [ ] 既存の http 結合テスト（`http/adminNoNames.test.ts` を含む）がすべて通る。テストを消したり弱めたりしない
- [ ] `npm run typecheck`・`npm test`・`npm run build` が通る

## 仕様

### 画面

なし

### API

変更なし。対象のルート（すべて `/api/admin` の下。管理の認証 `authenticateAdmin` が通らなければ 401）と、今と同じに保つ振る舞い:

| メソッド | パス | 出力（変えない） |
|---|---|---|
| GET | `/events?demo=0` | 会の一覧（date, id の降順）に `attendanceCount` を足したもの。`demo=0` ならデモ会場・テストの会を除く |
| POST | `/events` | 201 作った会（受付トークンを新しく振る）/ 400 `{ error: "invalid" }` |
| PATCH | `/events/:id` | 送られてきた項目だけ更新した会 / 400 / 404 |
| GET | `/events/:id` | `{ event, attendances }`（出席は受付時刻の昇順。参加者は ID と属性だけで名前なし）/ 404 |
| PATCH | `/attendances/:id` | 役割を更新した出席 / 400 / 404 |
| DELETE | `/attendances/:id` | `{ ok: true }`（なくても同じ） |
| PATCH | `/participants/:code` | テストの印を更新した参加者（名前なし）/ 400 / 404 |
| GET | `/participants?demo=0` | 参加者の一覧（ID の昇順、名前なし）。`demo=0` ならデモの人・テストの人を除く |
| GET | `/options` | `{ town, club }` |
| PUT | `/options` | 一覧を丸ごと置き換え（重複を除く）、置き換えた後の `{ town, club }` / 400 |
| GET | `/questions` | 出さない質問も含めた一覧（最初からある質問の選択肢は設定の一覧から作る） |
| POST | `/questions` | 201 追加した質問（key は `q_` + 12桁の16進、並び順は最大 + 10）/ 400 `{ error, issues }` |
| PUT | `/questions/order` | `{ ok: true }`（並び順を 0, 10, 20, ...）/ 400 |
| PATCH | `/questions/:id` | 更新した質問 / 404（本文の検証より先に存在を確かめる）/ 400（最初からある質問の種類・選択肢の変更、選択肢なし・重複） |
| DELETE | `/questions/:id` | `{ ok: true }` / 404 / 400（最初からある質問） |

### 層の分け方（1本目の型をなぞる）

| 層 | ファイル | 中身 |
|---|---|---|
| usecase の port | `src/usecase/ports.ts` | 既存の表ごとの repository に管理用のメソッドを足す。参加者の全列の型（`ParticipantDetail`）、出席の記録（`AttendanceRecord`）、会の出席一覧の行（`EventAttendanceRow`）、新しい質問（`NewQuestion`）などの型を足す |
| usecase | `src/usecase/adminEvents.ts` | 会の一覧・作成・更新・詳細、出席の役割の変更・削除、参加者の一覧・テストの印。参加者は `toAdminParticipant` を通して返す。受付トークンの生成は deps |
| usecase | `src/usecase/adminSurvey.ts` | 選択肢の置き換え、質問の追加・並べ替え・更新・削除。質問の key の生成は deps。失敗は判別できる union で返す |
| fake | `src/usecase/memory.fake.ts` | 足したメソッドのメモリ実装 |
| infra | `src/infra/*Repository.ts`、`src/infra/crypto.ts` | 足したメソッドの Drizzle 実装。`?demo=0` の絞り込み（デモ会場・名前の目印・テストの印）は infra の SQL で行う。質問の key の生成 `randomQuestionKey` |
| http | `src/http/adminRecords.ts` | `adminRecordsRoutes(deps)`。zod の検証、usecase の呼び出し、union → ステータスコード・文言の変換 |
| http | `src/http/app.ts` | 管理の認証ミドルウェアの後に `adminRecordsRoutes` を付ける。集計系（demo, dashboard, report, export）は当面 Drizzle を直接使う |
| 組み立て | `src/compose.ts` | `adminEvents`・`adminSurvey` を作って `createHttpApp` に渡す（`createApp` の引数は変えない） |

### データ

なし（migration なし）

### 指標

なし

## 範囲外

- 管理の集計系（`/demo`、`/dashboard`、`/report`、`/export/:name`）。#6 の3本目で行う
- `src/http/` から drizzle とスキーマの import をなくすこと（3本目で達成）
- `/me`、`/kiosk-passcode`（それぞれ認証の値を返すだけ・1本目で usecase 経由にした）
- 機能・API の振る舞いの変更、web 側の構成変更

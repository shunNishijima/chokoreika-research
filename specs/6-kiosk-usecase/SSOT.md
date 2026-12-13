# SSOT: 受付 API を usecase / infra に分ける（#6 の1本目）

- Issue: #6（3本の PR に分ける。この PR は1本目）
- この変更の仕様の正はこのファイル。Issue 本文は要件の入口。
- 仕様が変わったら、先にこのファイルを直してからコードを直す。
- マージ時に、恒久的な仕様は設計ノート（`index.html`・`design/`）に反映する。

## 目的

`app/server/src/http/app.ts` の `createApp` に、Hono のルート・zod の検証・Drizzle のクエリが同居している。
この PR では受付（`/api/kiosk/*`）のルートを AGENTS.md の Clean Architecture（http → usecase → domain、infra が port を実装、組み立ては composition root）に合わせ、後続の2本（管理の登録系、管理の集計系）が真似できる型を作る。

利用者から見た変化はない（API の入出力・ステータスコード・Cookie・認可は変えない）。

#6 の分け方:

1. **この PR**: 受付 `/api/kiosk/*` の全ルート（device / clubs / activities / events / session / register / checkin / checkout）と、それらが使う共通処理（設定の取得、選択肢リスト、質問の一覧・初期投入、合言葉）
2. 次の PR: 管理の登録系（events, attendances, participants, options, questions）
3. 最後の PR: 管理の集計系（demo, dashboard, report, export）と仕上げ（`Closes #6`）

## 受け入れ条件

- [ ] 受付ルートは `src/http/kiosk.ts` にあり、`drizzle-orm` と `../db/schema` を import しない（`src/usecase/architecture.test.ts` で確認）
- [ ] `src/usecase/` は `hono` と `drizzle-orm`、`../db/*`、`../infra/*`、`../http/*` を import しない（同上）
- [ ] 受付の usecase は repository の fake（メモリ実装）を渡す単体テストを持つ（`src/usecase/*.test.ts`）
- [ ] 既存の http 結合テストがすべて通る。テストを消したり弱めたりしない（変えてよいのは `createApp` の import 元だけ）
- [ ] `npm run typecheck`・`npm test`・`npm run build` が通る

## 仕様

### 画面

なし

### API

変更なし。対象のルートと、今と同じに保つ振る舞い:

| メソッド | パス | 認可 | 出力（変えない） |
|---|---|---|---|
| POST | `/api/kiosk/device` | 合言葉。同じ IP で5回続けて失敗すると5分間 429 | 200 `{ ok }` と署名付き Cookie `kiosk_device`（180日）/ 401 |
| GET | `/api/kiosk/clubs` | 登録済み端末 or 試用モード | 老人会の名前の配列 / 401 |
| GET | `/api/kiosk/activities?club=` | 同上 | 保存した活動名＋過去の会の種類（重複なし）/ 400 / 401 |
| POST | `/api/kiosk/activities` | 試用モードのみ | 201 `{ name }` / 400 / 401 |
| GET | `/api/kiosk/events?club=` | 登録済み端末 or 試用モード | 直近60日のその老人会の会 / 401 |
| POST | `/api/kiosk/events` | 試用モードのみ | 今日の会。新規 201、既存 200 `{ id, date, kind, host }` / 400 / 401 |
| GET | `/api/kiosk/events/:id/session` | 登録済み端末 or 試用モード or その会の受付トークン | `{ event, options, choices, questions }` / 401 |
| POST | `/api/kiosk/events/:id/register` | 同上 | 201 `{ code, name, nextDate }` / 400 / 401 |
| POST | `/api/kiosk/events/:id/checkin` | 同上 | `{ status: ok / already / unknown, ... }` / 400 / 401 |
| POST | `/api/kiosk/events/:id/checkout` | 同上 | `{ status: ok / not-checked-in / unknown, ... }` / 400 / 401 |

### 層の分け方（この PR で決める型）

| 層 | ファイル | 中身 |
|---|---|---|
| usecase の port | `src/usecase/ports.ts` | repository のインターフェースと、それが扱う記録の型（表ごとに1つ: Setting / Option / Question / Event / ClubActivity / Participant / Attendance）。合言葉のハッシュ（`Passcodes`）も port にする |
| usecase | `src/usecase/survey.ts` | 選択肢リスト、最初からある質問の初期投入（1つの組み立てにつき1回）、質問の一覧（受付と管理で共有） |
| usecase | `src/usecase/kioskDevice.ts` | 端末の登録（合言葉の照合と端末の目印）、登録済み端末の判定、試用モード、合言葉の設定（管理の `kiosk-passcode` からも使う） |
| usecase | `src/usecase/kiosk.ts` | 受付の処理（会の認可、老人会・活動・会の一覧と開始、登録、受付、退出） |
| usecase のテスト用 fake | `src/usecase/memory.fake.ts` | port のメモリ実装。ビルドから除く（`tsconfig.json` の `exclude`） |
| infra | `src/infra/*Repository.ts`、`src/infra/crypto.ts`、`src/infra/index.ts` | Drizzle による port の実装と、scrypt の合言葉ハッシュ・受付トークンの生成。`createRepositories(db)` でまとめて作る |
| http | `src/http/kiosk.ts` | 受付ルート。zod の検証、usecase の呼び出し、レスポンス整形、Cookie・IP ごとの失敗回数など HTTP 固有の処理だけ |
| http | `src/http/app.ts` | `createHttpApp(deps)`。受付ルートを `/api/kiosk` に付け、管理ルート（当面は Drizzle を直接使う）を持つ |
| 組み立て | `src/compose.ts` | `createApp({ db, sessionSecret, kioskOpen, authenticateAdmin })`。infra → usecase → http を組み立てる。起動の副作用がないのでテストからも使う |
| 組み立て | `src/index.ts` | 環境変数を読み、`createApp`（compose.ts）を呼んでサーバーを起動する |

- 現在時刻（今日の日付・直近60日・退出時刻）と受付トークンの生成は usecase に関数で渡す（テストで固定できるように）。
- 日付の決め方は今と同じ: 今日は `Asia/Tokyo` の日付、直近60日は UTC の日付で切る。
- 端末の目印（Cookie の中身）は今と同じ `device|<保存した合言葉ハッシュの先頭16文字>`。

### データ

なし（migration なし）

### 指標

なし

## 範囲外

- 管理ルート（`/api/admin/*`）の切り出し。ただし、共通処理を移した結果として呼び出し先が変わるもの（選択肢リスト、質問の一覧・初期投入、合言葉の設定・有無）は usecase を呼ぶ
- 機能・API の振る舞いの変更
- web 側の構成変更

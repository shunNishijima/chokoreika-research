# SSOT: 管理 API の集計系を usecase / infra に分け、http から Drizzle をなくす（#6 の3本目）

- Issue: #6（3本の PR に分ける。この PR は3本目で最後。`Closes #6`）
- この変更の仕様の正はこのファイル。Issue 本文は要件の入口。
- 仕様が変わったら、先にこのファイルを直してからコードを直す。
- マージ時に、恒久的な仕様は設計ノート（`index.html`・`design/`）に反映する。

## 目的

`app/server/src/http/app.ts` には、管理の**集計系**（デモデータ・ダッシュボード・報告書・CSV 出力）のルートが Drizzle を直接使って残っている。
この PR では、1本目（[`specs/6-kiosk-usecase/`](../6-kiosk-usecase/SSOT.md)）・2本目（[`specs/6-admin-records-usecase/`](../6-admin-records-usecase/SSOT.md)）と同じ型で usecase / infra に分け、`src/http/` から Drizzle・DB・infra・`node:crypto` の import をなくして #6 を終える。

利用者から見た変化はない（API の入出力・ステータスコード・CSV の列と並び・BOM・ヘッダー・認可、管理 API・CSV・報告書に参加者の名前を出さない仕様（#4）、報告書の外部共有モード（既定で5人未満を隠す）は変えない）。

#6 の分け方:

1. 受付 `/api/kiosk/*`（PR #11、マージ済み）
2. 管理の登録系（PR #16、マージ済み）
3. **この PR**: 管理の集計系（demo, dashboard, report, export）と仕上げ

## 受け入れ条件

- [x] `src/http/` のどのファイル（テストを除く）も `drizzle-orm`・`../db/*`・`../infra/*`・`node:crypto` を import しない（`src/usecase/architecture.test.ts` で `http/*.ts` 全体を確認）
- [x] `createHttpApp` の deps に `db` がない
- [x] 集計系の usecase は repository の fake（メモリ実装）を渡す単体テストを持つ（`src/usecase/*.test.ts`）
- [x] CSV の組み立て（`toCSV`・`csvCell`）は domain の純粋関数で、単体テストを持つ（`src/domain/*.test.ts`）
- [x] `?demo=0` の SQL 条件は `src/infra/demoFilter.ts` の1か所だけにある（`src/http/` に残さない）
- [x] デモデータの受付トークンは deps で受け取る（実装は `src/infra/crypto.ts` の `randomToken`）。デモデータの投入・削除は repository 側で1トランザクション
- [x] 既存の http 結合テスト（`http/adminNoNames.test.ts`・`http/report.test.ts`・`http/demo.test.ts` を含む）がすべて通る。テストを消したり弱めたりしない
- [x] `npm run typecheck`・`npm test`・`npm run build` が通る
- [x] AGENTS.md と `dev-rules/index.html` の「既存の `src/http/app.ts` はルート・検証・Drizzle クエリが同居している（GAP）」を、事実に合わせて同じ内容で直す

## 仕様

### 画面

なし

### API

変更なし。対象のルート（すべて `/api/admin` の下。管理の認証 `authenticateAdmin` が通らなければ 401）と、今と同じに保つ振る舞い:

| メソッド | パス | 出力（変えない） |
|---|---|---|
| GET | `/demo` | `{ present }`（デモ会場の会が1つでもあれば true） |
| POST | `/demo` | 既にあれば 200 `{ present: true, participants: 0 }`。なければデモを入れて 201 `{ present: true, participants, events, attendances }`（今日は `Asia/Tokyo` の日付。会・参加者・出席は1トランザクション、その後に老人会3つを選択肢の末尾に足す） |
| DELETE | `/demo` | `{ present: false }`（デモ会場の会（出席ごと）と、名前がデモの目印で始まる参加者を1トランザクションで消す） |
| GET | `/dashboard?from&to&kind&host&suppress&demo` | `buildDashboard` の結果。追加した質問（最初からある質問を入れたうえで、builtin でないものを並び順で）と回答を含む。`suppress=1` なら5人未満を隠す。`demo=0` ならデモ・テストの会と参加者、その出席・回答を除く |
| GET | `/report?from&to&kind&host&suppress&demo` | `{ dashboard, report }`。既定で5人未満を隠し、`suppress=0` のときだけ隠さない。`asOf` は `Asia/Tokyo` の今日 |
| GET | `/export/:name?demo` | `participants.csv`・`attendances.csv`・`answers.csv`・`events.csv`。BOM 付き、`content-type: text/csv; charset=utf-8`、`content-disposition: attachment; filename="<name>"`。ほかの名前は 404 `{ error: "not found" }` |

CSV の列と並び（変えない。名前の列はどれにもない）:

| 名前 | 列 | 並び |
|---|---|---|
| `participants.csv` | code, consent, ageGroup, gender, town, club, trigger, livingAlone, mobility, birthYear, createdAt | ID（code）の昇順 |
| `attendances.csv` | date, kind, code, role, checkedInAt, checkedOutAt, moodBefore, moodAfter | 会の日付、ID の昇順 |
| `answers.csv` | code, question, value, answeredAt | ID、質問の並び順の昇順 |
| `events.csv` | id, date, kind, place, host, nextDate | 会の日付の昇順 |

### 層の分け方（1本目・2本目の型をなぞる）

| 層 | ファイル | 中身 |
|---|---|---|
| domain | `src/domain/csv.ts` | `csvCell`・`toCSV`（BOM・列の見出し・引用符のエスケープ） |
| usecase の port | `src/usecase/ports.ts` | `AttendanceRepository.list`・`exportRows`、`AnswerRepository`（`list`・`exportRows`）、`DemoRepository`（`exists`・`insert`・`remove`）と、CSV の行の型・デモデータの型を足す |
| usecase | `src/usecase/adminReports.ts` | デモデータの有無・投入・削除、ダッシュボード、報告書、CSV。5人未満を隠す閾値、今日の日付（deps の `now`）、受付トークン（deps の `newToken`）、CSV の列をここで決める |
| fake | `src/usecase/memory.fake.ts` | 足したメソッドのメモリ実装 |
| infra | `src/infra/attendanceRepository.ts`、`src/infra/answerRepository.ts`、`src/infra/demoRepository.ts` | Drizzle 実装。`?demo=0` の条件は `infra/demoFilter.ts` の `realEvent`・`realPerson` だけを使う |
| http | `src/http/adminReports.ts` | `adminReportsRoutes(deps)`。クエリの読み取り、usecase の呼び出し、ステータスコード・ヘッダーの付与 |
| http | `src/http/app.ts` | 認証ミドルウェアのあとに `adminRecordsRoutes`・`adminReportsRoutes` を付けるだけ。deps に `db` を持たない |
| 組み立て | `src/compose.ts` | `adminReports` を作って `createHttpApp` に渡す（`createApp` の引数は変えない） |

- `?demo=0` で除く範囲は今と同じ: 会はデモ会場・テストの印、参加者は名前がデモの目印で始まる人・テストの印、出席は除いた会か除いた参加者のもの、回答は除いた参加者のもの。これまで http がメモリ上で行っていた絞り込み（`dropDemo`）は、infra の SQL 条件（`realEvent`・`realPerson`）で読み出すときに行う。
- 集計の関数に渡す会・参加者・出席は ID の昇順（作った順）にそろえる。これまでの読み出しは並びを指定しておらず、実際には作った順で返っていたため、同じ日の会の推移などの並びを変えないようにする。
- 今日の日付（`Asia/Tokyo`）は受付と共有する `src/domain/dates.ts` の `tokyoDate`。`?demo=0` の読み取りは管理の登録系と共有する `src/http/validation.ts` の `demoFilter`。
- 参加者の全列（名前を含む `ParticipantDetail`）は usecase の中で集計の関数に渡すだけで、レスポンス・CSV には出さない（CSV の列は許可した列だけ）。

### データ

なし（migration なし）

### 指標

なし（集計の関数 `buildDashboard`・`buildReport` は変えない）

## 範囲外

- 機能・API の振る舞いの変更、web 側の構成変更
- `src/db/` を `src/infra/` に移すこと（AGENTS.md の「既存の `src/db/` は infra 相当として当面そのまま」のまま）

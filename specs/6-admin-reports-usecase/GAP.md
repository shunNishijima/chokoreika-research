# GAP: 管理 API の集計系を usecase / infra に分け、http から Drizzle をなくす（#6 の3本目）

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `89e0384`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| CSV の組み立て | `app/server/src/http/app.ts:33-39` の `csvCell`・`toCSV`（テストなし） | `src/domain/csv.ts` の純粋関数にし、`src/domain/csv.test.ts` でテストする | このPR |
| デモデータの有無 | `app/server/src/http/app.ts:84-87` | `adminReports.demoPresent`（`DemoRepository.exists`） | このPR |
| デモデータの投入 | `app/server/src/http/app.ts:89-113`（受付トークンを `randomBytes` で http が作る（`:97`）。会・参加者の採番・出席のトランザクションを http で行う。今日の日付を http で決める） | `adminReports.addDemo`。トークンは deps の `newToken`（`infra/crypto.ts` の `randomToken`）、今日は deps の `now` から。投入は `DemoRepository.insert` の1トランザクション、老人会は `OptionRepository.addClub` | このPR |
| デモデータの削除 | `app/server/src/http/app.ts:115-121` | `adminReports.removeDemo`（`DemoRepository.remove` の1トランザクション） | このPR |
| ダッシュボード | `app/server/src/http/app.ts:123-136`（会・参加者・出席・追加した質問・回答を Drizzle で読み、`dropDemo` で絞る） | `adminReports.dashboard`。`EventRepository.list`・`ParticipantRepository.list`・`AttendanceRepository.list`・`QuestionRepository.list`・`AnswerRepository.list` を `DemoFilter` 付きで読む | このPR |
| 報告書 | `app/server/src/http/app.ts:138-153`（`asOf` を http で決める） | `adminReports.report`。外部共有モード（5人未満を隠す）の閾値は usecase、既定オン（`suppress=0` のときだけ外す）はクエリの読み取りとして http | このPR |
| CSV 出力 | `app/server/src/http/app.ts:155-176`（JOIN を含む Drizzle クエリと列の指定が http にある） | `adminReports.exportCsv`（ない名前は null）。JOIN は `AttendanceRepository.exportRows`・`AnswerRepository.exportRows`、列は usecase、ヘッダーは http | このPR |
| `?demo=0` の条件の重複 | `app/server/src/http/app.ts:60-70`（`noDemo`・`realEvent`・`realPerson`・`dropDemo`）と `app/server/src/infra/demoFilter.ts:6-7` | SQL 条件は `infra/demoFilter.ts` だけ。`dropDemo` はなくし、読み出しのときに infra で絞る。http はクエリを `DemoFilter` に読み替えるだけ | このPR |
| `src/http/` からの drizzle・DB・`node:crypto` の import | `app/server/src/http/app.ts:4,6-8` | なくす | このPR |
| `createHttpApp` の deps の `db` | `app/server/src/http/app.ts:21-23,41`、`app/server/src/compose.ts:23` | なくし、`adminReports` を渡す | このPR |
| 集計系ルートの置き場所 | `app/server/src/http/app.ts:83-176` | `src/http/adminReports.ts` の `adminReportsRoutes(deps)`。`app.ts` の認証ミドルウェアの後に付ける | このPR |
| 層の決まりの確認 | `app/server/src/usecase/architecture.test.ts:22-39` は `http/kiosk.ts`・`http/adminRecords.ts` だけを検査 | `http/*.ts`（テストを除く）全体を検査する | このPR |
| fake の回答の形 | `app/server/src/usecase/memory.fake.ts:28` の回答に回答時刻がない | 足す（answers.csv の `answeredAt` 用） | このPR |
| 運用ルールの記述 | `AGENTS.md:208`・`dev-rules/index.html:399`「既存の `src/http/app.ts` はルート・検証・Drizzle クエリが同居している（GAP）」 | 事実に合わせ、`src/http/` は usecase を呼ぶだけになったことと、今後もその形を保つことを書く（両方同じ内容） | このPR |
| `src/db/` の置き場所 | `app/server/src/db/client.ts`・`schema.ts` | infra 相当として当面そのまま（AGENTS.md の表のとおり） | 対応しない（#6 の範囲外。動かすと migration の生成設定にも触れるため） |
| 設計ノート | API の振る舞いは変えない | — | 対応しない（API と画面は変わらない。層の構成は AGENTS.md が正） |

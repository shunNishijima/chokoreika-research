# GAP: 管理 API の登録系を usecase / infra に分ける（#6 の2本目）

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `d974df0`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。
- 「別PR（#6 の3本目）」は #6 の続きの PR で対応する（新しい Issue は作らない）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 管理で使う記録の型 | `app/server/src/usecase/ports.ts:47` の `ParticipantRecord` は `{ id, code, name }` だけ。出席・新しい質問の型がない | 参加者の全列（`ParticipantDetail`）、出席（`AttendanceRecord`）、会の出席一覧の行、新しい質問などの型を足す | このPR |
| 会の一覧 | `app/server/src/http/app.ts:88-94`（`?demo=0` の絞り込みは `app/server/src/http/app.ts:69-70`） | `adminEvents.listEvents`（`EventRepository.list`・`AttendanceRepository.countByEvent`） | このPR |
| 会の作成 | `app/server/src/http/app.ts:96-101`（受付トークンを `randomBytes` で http が作る） | `adminEvents.createEvent`。トークンは deps の `newToken`（`infra/crypto.ts` の `randomToken`） | このPR |
| 会の更新 | `app/server/src/http/app.ts:103-112` | 送られてきた項目の抜き出しは http、更新は `adminEvents.updateEvent` | このPR |
| 会の詳細 | `app/server/src/http/app.ts:114-123` | `adminEvents.eventDetail`（`AttendanceRepository.listByEvent`） | このPR |
| 出席の役割・削除 | `app/server/src/http/app.ts:125-135` | `adminEvents.setAttendanceRole`・`deleteAttendance` | このPR |
| 参加者のテストの印・一覧 | `app/server/src/http/app.ts:242-253`（`toAdminParticipant` は http で呼ぶ。`?demo=0` は `app/server/src/http/app.ts:71`） | `adminEvents.setParticipantTest`・`listParticipants`。usecase で `toAdminParticipant` を通す | このPR |
| 選択肢の取得・置き換え | `app/server/src/http/app.ts:255-268`（重複除きとトランザクションを http で行う） | 重複除きは `adminSurvey.replaceOptions`、置き換えは `OptionRepository.replaceAll` | このPR |
| 質問の一覧 | `app/server/src/http/app.ts:188`（1本目で `survey.listQuestions` 経由済み） | そのまま `survey.listQuestions` を呼ぶ。ルートは `http/adminRecords.ts` へ | このPR（置き場所だけ） |
| 質問の追加 | `app/server/src/http/app.ts:190-198`（key を `randomBytes` で http が作る。並び順の最大を Drizzle で取る） | `adminSurvey.addQuestion`。key は deps の `newQuestionKey`（`infra/crypto.ts`） | このPR |
| 質問の並べ替え | `app/server/src/http/app.ts:201-208` | `adminSurvey.reorderQuestions`（`QuestionRepository.reorder`） | このPR |
| 質問の更新 | `app/server/src/http/app.ts:210-232`（最初からある質問の制限・選択肢の検証・選択肢の解決を http で行う） | `adminSurvey.updateQuestion`。失敗は union（not-found / builtin-locked / invalid-options） | このPR |
| 質問の削除 | `app/server/src/http/app.ts:234-240` | `adminSurvey.deleteQuestion`（not-found / builtin） | このPR |
| 登録系ルートの置き場所 | `app/server/src/http/app.ts:88-135,177-268` に集計系と同居。zod の部品 `app/server/src/http/app.ts:32-39,178-186` | `src/http/adminRecords.ts` の `adminRecordsRoutes(deps)`。`app.ts` の認証ミドルウェアの後に付ける | このPR |
| 組み立て | `app/server/src/compose.ts:14-20` は管理の usecase を作らない。`app/server/src/http/app.ts:23-30` の `HttpDeps` | `adminEvents`・`adminSurvey` を作って渡す | このPR |
| 層の決まりの確認 | `app/server/src/usecase/architecture.test.ts:22-29` は `http/kiosk.ts` だけを検査 | `http/adminRecords.ts` も検査する | このPR |
| fake の出席の形 | `app/server/src/usecase/memory.fake.ts:9` の出席に id・役割・受付時刻がない | 足す（`app/server/src/usecase/kiosk.test.ts:147` の比較は、確かめている項目を変えずに足した項目を除いて比べる） | このPR |
| 管理の集計系ルート | `app/server/src/http/app.ts:137-175,270-323`（demo, dashboard, report, export。`randomBytes` は `app/server/src/http/app.ts:151`） | usecase / infra に分ける | 別PR（#6 の3本目） |
| `?demo=0` の絞り込みの重複 | `app/server/src/http/app.ts:69-78`（集計系が使う）と、この PR で infra に置く絞り込み | 3本目で集計系を infra に移すときに1か所にする | 別PR（#6 の3本目） |
| `src/http/` からの drizzle とスキーマの import | `app/server/src/http/app.ts:4,6-8`（集計系が使う） | なくす | 別PR（#6 の3本目で達成） |
| 設計ノート | API の振る舞いは変えない | — | 対応しない（API と画面は変わらない。層の構成は AGENTS.md が正で、1本目で反映済み） |

# GAP: 管理 API で参加者の老人会も直せるようにする（#35）

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 参加者の更新 API | `app/server/src/http/adminRecords.ts:124` は `isTest`・`town` だけ | `club` も受け付ける | このPR |
| usecase | `app/server/src/usecase/adminEvents.ts:57` の `setParticipantTown` は市町村だけ | 市町村と老人会をまとめて変える `setParticipantAttributes` にする | このPR |
| repository | `app/server/src/usecase/ports.ts:200` の `setTown` | `setAttributes(code, { town?, club? })` にする（infra と fake） | このPR |
| デモデータのさくら会 | デモの参加者 29人 | デモデータの扱いが決まってから | 対応しない（保留中） |

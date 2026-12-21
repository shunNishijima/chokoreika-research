# GAP: 管理 API で参加者の市町村を直せるようにする（#33）

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 参加者の更新 API | `app/server/src/http/adminRecords.ts:124` は `{ isTest }` だけを受け付ける | `town` も受け付ける（どちらか1つ以上） | このPR |
| 市町村を変える usecase | `app/server/src/usecase/adminEvents.ts:51` は `setParticipantTest` だけ | 同意のない人を断って市町村を変える | このPR |
| repository | `app/server/src/usecase/ports.ts:198` の `setIsTest` だけ | `setTown` を足す（infra と fake） | このPR |
| 管理画面で市町村を直す画面 | なし | 必要になったら足す | 対応しない（今回は本番の一回の補完だけで足りる） |

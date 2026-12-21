# TASKS: 管理 API で参加者の市町村を直せるようにする（#33）

- [x] 1. usecase: 市町村を変える
  - テスト: `app/server/src/usecase/adminEvents.test.ts` の「given 同意ありの参加者 / when 市町村を変える / then 変わり、null で空欄に戻る」「given 同意なしの参加者 / when 市町村を変える / then 断って何も変えない」「given ない番号 / when 市町村を変える / then null」
  - 実装: `ports.ts` に `setTown`、`memory.fake.ts` と `infra/participantRepository.ts` に実装、`adminEvents.ts` に `setParticipantTown`
  - 完了条件: テストが通る
- [x] 2. http: `PATCH /api/admin/participants/:code` が `town` を受け付ける
  - テスト: `app/server/src/http/demo.test.ts` の「given 実データの参加者 / when 市町村を PATCH / then 変わり、同意なしは 400、ない番号は 404、空の本文は 400」
  - 実装: `http/adminRecords.ts` の zod スキーマと処理
  - 完了条件: テストが通る。`adminNoNames.test.ts` も通る
- [ ] 3. 必須チェック（typecheck・test・build）

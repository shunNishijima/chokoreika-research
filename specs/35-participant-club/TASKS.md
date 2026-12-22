# TASKS: 管理 API で参加者の老人会も直せるようにする（#35）

- [x] 1. usecase: 市町村と老人会をまとめて変える
  - テスト: `app/server/src/usecase/adminEvents.test.ts` の #33 のテストを `setParticipantAttributes` に書き換え、「given 同意ありの参加者 / when 老人会を変える / then 変わり、null で空欄に戻り、市町村はそのまま」を足す
  - 実装: `ports.ts` の `setTown` を `setAttributes` に、`memory.fake.ts`・`infra/participantRepository.ts`・`adminEvents.ts` を合わせる
  - 完了条件: テストが通る
- [ ] 2. http: `PATCH /api/admin/participants/:code` が `club` を受け付ける
  - テスト: `app/server/src/http/demo.test.ts` に「given 実データの参加者 / when 老人会を PATCH / then 変わり、null で空欄、市町村と一緒にも送れ、同意なしは 400」
  - 実装: `http/adminRecords.ts`
  - 完了条件: テストが通る
- [ ] 3. 必須チェック（typecheck・test・build）

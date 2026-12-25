# TASKS: デモデータの老人会からさくら会をなくす（#37）

- [ ] 1. デモデータにさくら会を出さない
  - テスト: `app/server/src/domain/demo.test.ts` の「given デモデータ / when 作る / then 老人会・主催・DEMO_CLUBS にさくら会が出ず、ほうなんが出る」
  - 実装: `app/server/src/domain/demo.ts` のさくら会をほうなんにする
  - 完了条件: テストが通る
- [ ] 2. 必須チェック（typecheck・test・build）

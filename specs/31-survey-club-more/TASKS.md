# TASKS: #31

- [ ] 1. テスト `app/server/src/domain/surveyImport.test.ts`「given 運営が確認した書き方（#31） / when 所属老人会を確かめる / then みゆき・幸はみゆき会、ことぶき会はしまだグループ、両方なら両方」を先に書く → `resolveClub` を「・」区切りで確かめるようにする。完了条件: テストが通る
- [ ] 2. テスト「given 2つの会に入っている回答・非会員の回答 / when 取り込みを組み立てる / then 2つなら参加者の老人会を埋めない・食い違いにしない、非会員なら入っていないで空欄だけ埋め、違えば登録と違うのメモ」を先に書く → `attrsFromAnswers` と組み立てを直す。完了条件: テストが通る
- [ ] 3. 必須チェック（typecheck・test・build）

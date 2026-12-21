# TASKS: 映画会の紙アンケートの回答を取り込み、参加者と出席の記録につなげて管理画面で分析できるようにする

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から TDD（Red → Green → Refactor）で進める。

- [x] **1. 来かたに自転車を足し、杖・手押し車などに数えない**
  - 先に書くテスト: `app/server/src/domain/metrics.test.ts` の「自転車は杖・手押し車などに数えない」、`app/server/src/http/questions.test.ts` の「受付で自転車を選んで登録」
  - 実装: `domain/choices.ts`・`domain/metrics.ts`・`web/src/admin/importFile.ts`（ひな形の説明）
  - 完了条件: テストが通り、受付の来かたの選択肢に自転車が出る
- [x] **2. survey_responses 表と imports の種類・回答数**
  - 先に書くテスト: なし（スキーマ。3〜5 のテストで使う）
  - 実装: `db/schema.ts`、`npm run db:generate -w server` で `drizzle/0008_*.sql`
  - 完了条件: migration が生成され、既存のテストが通る
- [x] **3. アンケートの表を読み、人・会・埋める項目を決める（domain）**
  - 先に書くテスト: `app/server/src/domain/surveyImport.test.ts`（見出し・実施日の検査・問3・数・老人会の確認・人の決め方・空欄の埋め方・食い違い・生まれ年・名前の読み取りが要確認か・確認事項が未解決か）
  - 実装: `app/server/src/domain/surveyImport.ts`
  - 完了条件: テストが通る
- [x] **4. 区分ごとの分析（domain）**
  - 先に書くテスト: `app/server/src/domain/surveyAnalysis.test.ts`（参加回数の数え方・区分・参加理由の複数回答）
  - 実装: `app/server/src/domain/surveyAnalysis.ts`
  - 完了条件: テストが通る
- [x] **5. 取り込み・一覧・分析の usecase と fake**
  - 先に書くテスト: `app/server/src/usecase/surveyResponses.test.ts`（確認は保存しない・取り込み・空欄だけ埋める・取り消しで戻る・同じファイルをもう一度）
  - 実装: `usecase/ports.ts`・`usecase/surveyResponses.ts`・`usecase/memory.fake.ts`
  - 完了条件: テストが通る
- [x] **6. Drizzle の実装・API・CSV**
  - 先に書くテスト: `app/server/src/http/surveyImport.test.ts`（ステータスコード・検証・取り込み→取り消し）、`http/adminNoNames.test.ts` に新しい API を足す
  - 実装: `infra/importRepository.ts`・`infra/surveyResponseRepository.ts`・`http/surveyResponses.ts`（新規）・`http/app.ts`・`compose.ts`・`usecase/adminReports.ts`
  - 完了条件: テストが通る
- [x] **7. 管理画面の「アンケート分析」タブ**
  - 先に書くテスト: `app/web/test/surveyView.test.tsx`（シートの選び方・つながり方の表示・平均の表示）
  - 実装: `web/src/admin/surveyView.ts`（`SurveyAnalysis.tsx` と大文字・小文字だけ違う名前は Windows でぶつかるため）・`SurveyAnalysis.tsx`・`Admin.tsx`・`Import.tsx`（履歴に種類）
  - 完了条件: PC・iPad・スマホで確かめた
- [x] **8. 設計ノート**
  - 実装: `index.html`（管理画面のタブ・データ設計・使い方）・`design/index.html`（API）
  - 完了条件: 書いた

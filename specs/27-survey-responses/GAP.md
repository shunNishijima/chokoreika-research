# GAP: 映画会の紙アンケートの回答を取り込み、参加者と出席の記録につなげて管理画面で分析できるようにする

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `71e2c0a`

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 来かたの選択肢 | `app/server/src/domain/choices.ts:7` に自転車がない | 自転車を足す（受付・検証・過去の記録のひな形） | このPR |
| 杖・手押し車などの割合 | `app/server/src/domain/metrics.ts:96` は「歩いて・その他」以外を全部数える | 自転車も数えない | このPR |
| 受付の質問の選択肢 | `app/server/src/domain/questions.ts:23` の `resolveOptions` が `CHOICES` から作る（DB には保存しない） | そのままでよい（データの migration はいらない） | 対応しない（今の仕組みで自転車が出る） |
| アンケートの回答の保存先 | ない | `survey_responses` 表 | このPR |
| 取り込みの履歴 | `app/server/src/db/schema.ts:4` の `imports` に種類・回答数がない | `kind`・`responses` を足す | このPR |
| アンケートの表の読み方・人へのつなぎ方 | ない（`domain/importer.ts` は出席の記録用） | `domain/surveyImport.ts`（日付・名前の比べ方は importer の関数を使う） | このPR |
| 取り込みの保存・取り消し | `app/server/src/infra/importRepository.ts:11` は出席の記録だけ | アンケートの保存（`saveSurvey`）と、取り消しで埋めた項目を戻す | このPR |
| 分析 | ない | `domain/surveyAnalysis.ts` と API | このPR |
| CSV | `app/server/src/usecase/adminReports.ts:14` に4種類 | `survey_responses.csv` を足す | このPR |
| 管理画面 | `app/web/src/admin/Admin.tsx:73` のタブにない | 「アンケート分析」タブ。過去の記録の履歴に種類を出す | このPR |
| 名前を出さない検査 | `app/server/src/http/adminNoNames.test.ts:66` | 新しい API を足す | このPR |
| 設計ノート | `index.html:226`・`index.html:229`・`design/index.html:233` | タブ・表・API を足す | このPR |
| つながらなかった回答を手でつなぐ | ない | 名前を出さずにつなぎ直す画面 | 対応しない（ユーザーの指示「余計な機能は足さない」。必要になったら Issue にする） |

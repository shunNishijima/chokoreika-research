# GAP: 受付 API を usecase / infra に分ける（#6 の1本目）

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `41659bf`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。
- 「別PR（#6 の続き）」は #6 の2本目・3本目で対応する（新しい Issue は作らない）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| port（repository のインターフェース） | ない。`app/server/src/http/app.ts:6-8` で drizzle とスキーマを直接 import | `src/usecase/ports.ts` に表ごとの port と記録の型 | このPR |
| 設定の取得 | `app/server/src/http/app.ts:75-78` の `getSetting` が Drizzle を直接呼ぶ | `SettingRepository` 経由 | このPR |
| 選択肢リスト | `app/server/src/http/app.ts:79-82` の `optionLists` | `survey` usecase の `optionLists`（`OptionRepository` 経由） | このPR |
| 質問の初期投入・一覧 | `app/server/src/http/app.ts:84-98` の `ensureQuestions`・`listQuestions` | `survey` usecase（`QuestionRepository` 経由）。管理ルートからも呼ぶ | このPR |
| 合言葉のハッシュ | `app/server/src/http/app.ts:54-64` の `hashPasscode`・`checkPasscode`（node:crypto を http で直接使う） | `Passcodes` port と `src/infra/crypto.ts` の実装 | このPR |
| 端末の登録 | `app/server/src/http/app.ts:102-116` | 照合と目印は `kioskDevice` usecase、IP ごとの失敗回数と Cookie は `src/http/kiosk.ts` | このPR |
| 登録済み端末の判定・会の認可 | `app/server/src/http/app.ts:119-134` の `isDevice`・`kioskEvent` | `kioskDevice.isDevice`・`kiosk.authorizeEvent`。Cookie とヘッダーの読み取りだけ http | このPR |
| 老人会・活動の一覧と追加 | `app/server/src/http/app.ts:136-160` | `kiosk` usecase（`OptionRepository`・`ClubActivityRepository`・`EventRepository`） | このPR |
| 会の一覧と開始 | `app/server/src/http/app.ts:162-191`（今日・60日前の計算と `randomBytes` を http で行う） | `kiosk` usecase。時刻とトークン生成は関数で渡す | このPR |
| セッション | `app/server/src/http/app.ts:193-197` | `kiosk` usecase で選択肢と質問を取り、http で整形 | このPR |
| 登録 | `app/server/src/http/app.ts:199-233`（追加質問の検証、ID の取り直し、トランザクション） | 検証と取り直しは `kiosk` usecase、トランザクションは `ParticipantRepository.register` | このPR |
| 受付・退出 | `app/server/src/http/app.ts:235-262` | `kiosk` usecase（`ParticipantRepository`・`AttendanceRepository`） | このPR |
| 受付ルートの置き場所 | `app/server/src/http/app.ts:100-262` に管理ルートと同居 | `src/http/kiosk.ts` に分け、drizzle とスキーマを import しない | このPR |
| 組み立て | `app/server/src/index.ts:47` が `createApp({ db, ... })` を呼び、`createApp` の中で db を直接使う | `src/compose.ts` の `createApp` が infra → usecase → http を組み立てる。`index.ts` はそれを呼ぶ | このPR |
| 既存テストの組み立て | `app/server/src/http/*.test.ts`（7ファイル）が `./app.js` の `createApp({ db, ... })` を使う | 引数はそのまま、import 元を `../compose.js` にする | このPR |
| 層の決まりの確認 | 仕組みがない | `src/usecase/architecture.test.ts` で import を検査する | このPR |
| 運用ルールの「組み立て」 | `AGENTS.md:195,204`、`dev-rules/index.html:376-377,395` が `src/index.ts` だけを挙げる | `src/compose.ts`（テストからも使う組み立て）を足す | このPR |
| 管理の合言葉 | `app/server/src/http/app.ts:287-294` | `kioskDevice` usecase の `isPasscodeSet`・`setPasscode` を呼ぶ（合言葉のハッシュを1か所にするため） | このPR |
| 管理の選択肢・質問（呼び出し先） | `app/server/src/http/app.ts:396,401,438,463,475,485` が `optionLists`・`listQuestions`・`ensureQuestions` を呼ぶ | `survey` usecase を呼ぶ。Drizzle を使う残りの処理はそのまま | このPR（呼び出し先だけ） |
| 管理の登録系ルート | `app/server/src/http/app.ts:296-343,386-476`（events, attendances, questions, participants, options） | usecase / infra に分ける | 別PR（#6 の続き・2本目） |
| 管理の集計系ルート | `app/server/src/http/app.ts:275-285,345-383,478-531`（demo, dashboard, report, export） | usecase / infra に分ける | 別PR（#6 の続き・3本目） |
| `src/http/` からの drizzle とスキーマの import | `app/server/src/http/app.ts:6-8`（管理ルートが使う） | なくす | 別PR（#6 の続き・3本目で達成） |
| 設計ノート | `design/index.html:298` の「読んだコード」に `http/app.ts` などを挙げる | 層の構成は AGENTS.md・解説版が正。API の振る舞いは変えないので設計ノートは変えない | 対応しない（API と画面は変わらない。#6 の3本目でまとめて見直す） |

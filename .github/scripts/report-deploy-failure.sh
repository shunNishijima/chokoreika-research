#!/usr/bin/env bash
# 本番デプロイ（deploy.yml）が失敗したときに呼ばれ、Issue で知らせる。
# 開いている deploy-failure ラベルの Issue があればそこにコメントを足し、無ければ新しく作る（失敗が続いても Issue を増やさない）。
#
# 必要な環境変数（deploy.yml から渡す）:
#   GH_TOKEN  issues: write の権限を持つトークン
#   GH_REPO   owner/repo
#   RUN_URL   失敗した実行の URL
#   SHA       デプロイしようとしたコミット
#   ACTOR     push した人の GitHub ID
set -euo pipefail

: "${GH_TOKEN:?}" "${GH_REPO:?}" "${RUN_URL:?}" "${SHA:?}" "${ACTOR:?}"

label=deploy-failure
title="本番デプロイが失敗しました"

# ラベルが無ければ作る（既にあれば失敗するので無視する）
gh label create "$label" --color B60205 --description "本番デプロイの失敗（deploy.yml が自動で起こす）" >/dev/null 2>&1 || true

body=$(cat <<BODY
本番デプロイ（\`deploy.yml\`）が失敗しました。

- 実行: ${RUN_URL}
- コミット: https://github.com/${GH_REPO}/commit/${SHA}
- push した人: @${ACTOR}

対応: 失敗したジョブのログを見て、原因と対応をこの Issue に書いてください。直して \`deploy\` が成功したら、この Issue を閉じてください（AGENTS.md「8. マージ後」）。
BODY
)

existing=$(gh issue list --label "$label" --state open --limit 1 --json number --jq '.[0].number // empty')
if [ -n "$existing" ]; then
  gh issue comment "$existing" --body "$body"
else
  gh issue create --title "$title" --label "$label" --body "$body"
fi

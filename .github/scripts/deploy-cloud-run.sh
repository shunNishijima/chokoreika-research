#!/usr/bin/env bash
# Cloud Run に新しいリビジョンをデプロイする。health を確かめてからトラフィックを切り替える。
# health が通らなければ切り替えずに失敗し、本番は直前のリビジョンのまま動き続ける。
#
# 使い方: deploy-cloud-run.sh <サービス名> <ソースのディレクトリ> <health のパス>
# 必要な環境変数: GCP_PROJECT_ID, GCP_REGION
# テスト: .github/scripts/deploy-cloud-run.test.sh
set -euo pipefail

service=${1:?サービス名を指定してください}
source_dir=${2:?ソースのディレクトリを指定してください}
health=${3:?health のパスを指定してください}
: "${GCP_PROJECT_ID:?}" "${GCP_REGION:?}"

tag=candidate
where=(--project "$GCP_PROJECT_ID" --region "$GCP_REGION")
check() { curl -fsS --retry 5 --retry-delay 5 --retry-all-errors --max-time 30 -o /dev/null "$1"; }

echo "== 1. 新しいリビジョンを、トラフィックを流さずに作る（環境変数・秘密情報・DB 接続は既存の設定を引き継ぐ）"
gcloud run deploy "$service" --source "$source_dir" --no-traffic --tag "$tag" "${where[@]}" --quiet

echo "== 2. 新しいリビジョン専用の URL を取り出す"
url=$(gcloud run services describe "$service" "${where[@]}" --format json \
  | jq -r --arg tag "$tag" '.status.traffic[] | select(.tag == $tag) | .url')
if [ -z "$url" ]; then
  echo "::error::新しいリビジョンの URL（タグ $tag）が取れません。トラフィックは切り替えず、直前のリビジョンが動き続けます"
  exit 1
fi

echo "== 3. 新しいリビジョンの health を確かめる: $url$health"
if ! check "$url$health"; then
  echo "::error::新しいリビジョンの health が通りません。トラフィックは切り替えず、直前のリビジョンが動き続けます"
  exit 1
fi

echo "== 4. 全トラフィックを新しいリビジョンに切り替える"
gcloud run services update-traffic "$service" --to-latest --remove-tags "$tag" "${where[@]}" --quiet

echo "== 5. 本番 URL の health を確かめる"
prod=$(gcloud run services describe "$service" "${where[@]}" --format 'value(status.url)')
check "$prod$health"
echo "完了: $prod"

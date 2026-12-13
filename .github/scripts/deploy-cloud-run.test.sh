#!/usr/bin/env bash
# deploy-cloud-run.sh のテスト。gcloud と curl を偽物に差し替えて、どの順に何が呼ばれるかを確かめる。
# 実行: bash .github/scripts/deploy-cloud-run.test.sh（CI の check でも実行する）
set -uo pipefail

here=$(cd "$(dirname "$0")" && pwd)
script="$here/deploy-cloud-run.sh"
failures=0

# 偽物の gcloud と curl を置いたディレクトリを作る。
# 挙動は環境変数で切り替える:
#   FAKE_DEPLOY_FAIL=1        gcloud run deploy が失敗する
#   FAKE_NO_TAG=1             describe の結果に candidate タグが無い
#   FAKE_CURL_FAIL_PREFIX=URL その URL で始まる curl が失敗する
setup() {
  work=$(mktemp -d)
  log="$work/calls.log"
  : > "$log"
  mkdir -p "$work/bin"
  cat > "$work/bin/gcloud" <<'FAKE'
#!/usr/bin/env bash
echo "gcloud $*" >> "$FAKE_LOG"
case "$*" in
  "run deploy"*)
    [ "${FAKE_DEPLOY_FAIL:-}" = 1 ] && exit 1
    exit 0 ;;
  "run services describe"*"--format json"*)
    if [ "${FAKE_NO_TAG:-}" = 1 ]; then
      echo '{"status":{"traffic":[{"percent":100,"revisionName":"svc-old"}]}}'
    else
      echo '{"status":{"traffic":[{"percent":100,"revisionName":"svc-old"},{"tag":"candidate","revisionName":"svc-new","url":"https://candidate---svc.example"}]}}'
    fi ;;
  "run services describe"*)
    echo "https://svc.example" ;;
  "run services update-traffic"*)
    exit 0 ;;
esac
FAKE
  cat > "$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
url="${*: -1}"
echo "curl $url" >> "$FAKE_LOG"
if [ -n "${FAKE_CURL_FAIL_PREFIX:-}" ] && [[ "$url" == "$FAKE_CURL_FAIL_PREFIX"* ]]; then exit 22; fi
exit 0
FAKE
  chmod +x "$work/bin/gcloud" "$work/bin/curl"
}

run() {
  PATH="$work/bin:$PATH" FAKE_LOG="$log" GCP_PROJECT_ID=proj GCP_REGION=asia-northeast1 \
    bash "$script" svc app /api/health > "$work/out.log" 2>&1
}

pass() { echo "ok   - $1"; }
fail() { echo "FAIL - $1"; echo "  --- 呼ばれたもの"; sed 's/^/  /' "$log"; echo "  --- 出力"; sed 's/^/  /' "$work/out.log"; failures=$((failures + 1)); }
called() { grep -qF -- "$1" "$log"; }

# 1. health が通れば、新しいリビジョンに切り替える
setup
if run \
  && called "gcloud run deploy svc --source app --no-traffic --tag candidate" \
  && called "curl https://candidate---svc.example/api/health" \
  && called "gcloud run services update-traffic svc --to-latest --remove-tags candidate" \
  && called "curl https://svc.example/api/health" \
  && [ "$(grep -n 'update-traffic' "$log" | cut -d: -f1)" -gt "$(grep -n 'candidate---svc' "$log" | cut -d: -f1)" ]; then
  pass "health が通れば、確かめた後に全トラフィックを新しいリビジョンに切り替える"
else
  fail "health が通れば、確かめた後に全トラフィックを新しいリビジョンに切り替える"
fi

# 2. 新しいリビジョンの health が通らなければ、切り替えない
setup
if ! FAKE_CURL_FAIL_PREFIX="https://candidate---svc.example" run && ! called "update-traffic"; then
  pass "新しいリビジョンの health が通らなければ、切り替えずに失敗する"
else
  fail "新しいリビジョンの health が通らなければ、切り替えずに失敗する"
fi

# 3. デプロイ自体が失敗したら、何もしない
setup
if ! FAKE_DEPLOY_FAIL=1 run && ! called "curl" && ! called "update-traffic"; then
  pass "gcloud run deploy が失敗したら、health も切り替えもせずに失敗する"
else
  fail "gcloud run deploy が失敗したら、health も切り替えもせずに失敗する"
fi

# 4. タグの URL が取れなければ、切り替えない
setup
if ! FAKE_NO_TAG=1 run && ! called "update-traffic"; then
  pass "candidate タグの URL が取れなければ、切り替えずに失敗する"
else
  fail "candidate タグの URL が取れなければ、切り替えずに失敗する"
fi

if [ "$failures" -gt 0 ]; then
  echo "$failures 件失敗"
  exit 1
fi
echo "すべて成功"

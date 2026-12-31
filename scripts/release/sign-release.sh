#!/bin/sh
# 下書きのリリースに FIPS 204 ML-DSA-87 で署名して公開する。release.yml がタグから作った
# 下書きに対して、管理者の手元で実行する（秘密鍵は GitHub に置かない）。
#
# 使い方: scripts/release/sign-release.sh v1.2.3
#   LIMINWALL_RELEASE_PQ_KEY  ML-DSA-87 秘密鍵（既定: ~/.config/liminwall-release/release-mldsa87.key.pem、RFC 0008）
#   LIMINWALL_RELEASE_PQ_PUB  ML-DSA-87 公開鍵（既定: ~/.config/liminwall-release/release-mldsa87.pub.pem）
#   LIMINWALL_BIN             ML-DSA-87 署名に使う liminwall バイナリ（既定: ./liminwall または ./liminwall.exe）
#
# 必要なもの: gh（ログイン済み）、liminwall バイナリ（ML-DSA-87 署名用）。
set -eu

tag=${1:?使い方: scripts/release/sign-release.sh vMAJOR.MINOR.PATCH}
repo=Elysia20220909/liminwall
pq_key=${LIMINWALL_RELEASE_PQ_KEY:-$HOME/.config/liminwall-release/release-mldsa87.key.pem}
pq_pub=${LIMINWALL_RELEASE_PQ_PUB:-$HOME/.config/liminwall-release/release-mldsa87.pub.pem}
if [ -n "${LIMINWALL_BIN:-}" ]; then
  liminwall_bin=$LIMINWALL_BIN
elif [ -x ./liminwall ]; then
  liminwall_bin=./liminwall
elif [ -x ./liminwall.exe ]; then
  liminwall_bin=./liminwall.exe
else
  liminwall_bin=./liminwall
fi

[ -r "$pq_key" ] || { echo "ML-DSA-87 秘密鍵を読めません: $pq_key" >&2; exit 1; }
[ -x "$liminwall_bin" ] || { echo "ML-DSA-87 署名用の liminwall バイナリを実行できません: $liminwall_bin" >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

gh release download "$tag" --repo "$repo" --pattern SHA256SUMS --dir "$tmp"
echo "署名する SHA256SUMS:"
cat "$tmp/SHA256SUMS"

"$liminwall_bin" pq sign -key "$pq_key" -in "$tmp/SHA256SUMS" -out "$tmp/SHA256SUMS.mldsa87.sig"
# 上げる前に、公開鍵があれば自分の署名を確かめる。
if [ -n "$pq_pub" ] && [ -r "$pq_pub" ]; then
  "$liminwall_bin" pq verify -pub "$pq_pub" -in "$tmp/SHA256SUMS" -sig "$tmp/SHA256SUMS.mldsa87.sig"
fi
gh release upload "$tag" "$tmp/SHA256SUMS.mldsa87.sig" --repo "$repo"
echo "FIPS 204 ML-DSA-87 署名をアップロードしました"

# ここで初めて /releases/latest に出て、利用者の更新確認に届く。
gh release edit "$tag" --repo "$repo" --draft=false
echo "公開しました: $tag"

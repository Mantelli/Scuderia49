#!/usr/bin/env bash
# ------------------------------------------------------------------
# Scuderia 49: publica UM post a partir da nuvem.
#
# Uso: scripts/publicar-nuvem.sh "content/20 - Linha de Montagem/<post>.md"
#
# Monta o commit em cima da v4 mais nova, só com o post e as imagens que ele
# usa, testa o build e envia. Nada mais que esteja na branch atual vai junto.
# ENSAIO=1 faz tudo menos o envio.
# ------------------------------------------------------------------
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
fail() { echo "ERRO: $1" >&2; exit 1; }

POST="${1:-}"
[[ "$POST" == "content/20 - Linha de Montagem/"*.md && -f "$POST" ]] || fail "informe o post, em content/20 - Linha de Montagem/."
grep -q '^status: *Postado' "$POST" || fail "o post precisa estar com status: Postado."

# o endereço do Google Doc é só da redação: não vai para o repositório público
semdoc="$(mktemp)"
awk '/^---$/ {n++} !(n == 1 && /^doc:/)' "$POST" >"$semdoc" && cat "$semdoc" >"$POST"

git fetch -q origin v4
TMP="$(mktemp -d)"
trap 'cd "$REPO"; git worktree remove --force "$TMP/site" >/dev/null 2>&1 || true; rm -rf "$TMP" "$semdoc"' EXIT
git worktree add -q --detach "$TMP/site" origin/v4

arquivos=("$POST")
while IFS= read -r nome; do
  [ -n "$nome" ] || continue
  if [ -f "content/90 - Setup/Assets/$nome" ]; then
    arquivos+=("content/90 - Setup/Assets/$nome")
  elif [ -z "$(find "$TMP/site/content" -name "$nome" -print -quit)" ]; then
    fail "imagem não encontrada: $nome"
  fi
done < <({ grep -oP '!\[\[\K[^\]|#]+' "$POST" || true; sed -n 's/^image: *//p' "$POST" | tr -d "\"'[]" | sed 's/|.*//'; } | sed 's/ *$//; s#.*/##' | sort -u)

for f in "${arquivos[@]}"; do cp -- "$f" "$TMP/site/$f"; done
cd "$TMP/site"
git add -- "${arquivos[@]}"
git diff --cached --quiet && fail "nada novo para publicar."
git diff --cached --stat

[ -d "$REPO/node_modules" ] || (cd "$REPO" && npm ci --silent)
ln -s "$REPO/node_modules" node_modules
ASTRO_TELEMETRY_DISABLED=1 npm run --silent build >"$TMP/build.log" 2>&1 || { tail -20 "$TMP/build.log"; fail "o site não compilou; nada foi enviado."; }

titulo="$(sed -n 's/^title: *//p' "$POST" | head -1 | sed "s/^[\"']//; s/[\"']\$//")"
git commit -q -m "post: $titulo" -m "Publicado pela redação na nuvem." -- "${arquivos[@]}"
if [ "${ENSAIO:-}" = 1 ]; then
  git push --dry-run origin HEAD:v4
  echo "Ensaio concluído: nada foi enviado."
  exit 0
fi
git push -q origin HEAD:v4 || fail "o GitHub recusou o envio para a v4; nada foi publicado."
echo "Enviado para o GitHub."

# traz a v4 publicada para a branch atual quando dá para avançar sem merge
cd "$REPO"
if git merge-base --is-ancestor HEAD origin/v4 && git diff --quiet HEAD -- "${arquivos[@]}"; then
  for f in "${arquivos[@]}"; do git ls-files --error-unmatch -- "$f" >/dev/null 2>&1 || rm -- "$f"; done
  git merge -q --ff-only origin/v4 || git checkout -q origin/v4 -- "${arquivos[@]}"
fi

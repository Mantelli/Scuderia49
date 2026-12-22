#!/usr/bin/env bash
# ------------------------------------------------------------------
# Scuderia 49: sincroniza o cofre privado quando a redação roda na nuvem.
#
# Ideias, rascunhos, originais e kits ficam num repositório PRIVADO
# (scuderia49-cofre). Este script os traz para content/, onde o .gitignore
# impede que subam para o repositório público, e devolve o que mudou.
# Rode antes de começar e depois de terminar: é sempre o mesmo comando.
#
# No PC não faz nada: lá quem sincroniza o cofre é o Syncthing.
# ------------------------------------------------------------------
set -euo pipefail

[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || { echo "Fora da nuvem: o cofre já está em content/."; exit 0; }

REPO="$(cd "$(dirname "$0")/.." && pwd)"
COFRE="${COFRE_DIR:-$(dirname "$REPO")/scuderia49-cofre}"
URL="${COFRE_URL:-https://github.com/Mantelli/scuderia49-cofre}"
PASTAS=("00 - Caixa de Ideias" "10 - Box" ".originais" "70 - Instagram")
FOTOS="90 - Setup/Assets"
MARCA="$(git -C "$REPO" rev-parse --absolute-git-dir)/cofre-baixado"

fail() { echo "ERRO: $1" >&2; exit 1; }

# espelha $1 em $2 (apaga no destino o que sumiu na origem); .gitkeep fica como está
espelhar() {
  mkdir -p "$1" "$2"
  find "$2" -mindepth 1 -type f ! -name .gitkeep -print0 | while IFS= read -r -d '' f; do
    [ -e "$1/${f#"$2"/}" ] || rm -- "$f"
  done
  (cd "$1" && find . -type f ! -name .gitkeep -print0) | while IFS= read -r -d '' f; do
    mkdir -p "$(dirname "$2/$f")"
    cmp -s "$1/$f" "$2/$f" || cp -p -- "$1/$f" "$2/$f"
  done
}

if ! git -C "$COFRE" rev-parse --git-dir >/dev/null 2>&1; then
  git clone -q "$URL" "$COFRE" || fail "não consegui clonar o cofre privado. Adicione o repositório Mantelli/scuderia49-cofre à sessão (com permissão de push) e rode de novo."
  rm -f "$MARCA"
fi
[ -z "$(git -C "$COFRE" status --porcelain)" ] || fail "há mudanças soltas em $COFRE; faça o commit delas antes."
git -C "$REPO" fetch -q origin v4 || fail "não consegui falar com o GitHub."

if [ -f "$MARCA" ]; then
  for p in "${PASTAS[@]}"; do espelhar "$REPO/content/$p" "$COFRE/$p"; done
  # fotos que ainda não estão no site ficam guardadas no cofre até o post sair
  mkdir -p "$COFRE/$FOTOS"
  find "$COFRE/$FOTOS" -type f -delete
  git -C "$REPO" ls-files -z --others --exclude-standard -- "content/$FOTOS" | while IFS= read -r -d '' f; do
    git -C "$REPO" cat-file -e "origin/v4:$f" 2>/dev/null || cp -p -- "$REPO/$f" "$COFRE/$FOTOS/"
  done
  git -C "$COFRE" add -A
  git -C "$COFRE" diff --cached --quiet || git -C "$COFRE" commit -q -m "redacao: atualiza o cofre"
else
  # primeira vez neste ambiente: não passa por cima do que já estiver em content/
  for p in "${PASTAS[@]}"; do
    n="$(find "$REPO/content/$p" -type f ! -name .gitkeep 2>/dev/null | head -1 || true)"
    [ -z "$n" ] || fail "já há arquivos em content/$p que não vieram do cofre ($n). Mova-os para $COFRE/$p, faça o commit lá e rode de novo."
  done
fi

if ! git -C "$COFRE" pull -q --rebase; then
  git -C "$COFRE" rebase --abort 2>/dev/null || true
  fail "o cofre mudou em outro lugar e deu conflito. Suas mudanças estão no commit local de $COFRE."
fi
git -C "$COFRE" push -q origin HEAD || fail "não consegui enviar o cofre. As mudanças estão no commit local de $COFRE."

for p in "${PASTAS[@]}"; do espelhar "$COFRE/$p" "$REPO/content/$p"; done
if [ -d "$COFRE/$FOTOS" ]; then
  for f in "$COFRE/$FOTOS"/*; do
    d="$REPO/content/$FOTOS/$(basename "$f")"
    [ ! -f "$f" ] || [ -e "$d" ] || cp -p -- "$f" "$d"
  done
fi
touch "$MARCA"
echo "Cofre sincronizado ($(git -C "$COFRE" rev-parse --short HEAD))."

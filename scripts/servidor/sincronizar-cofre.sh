#!/usr/bin/env bash
# ------------------------------------------------------------------
# Scuderia 49 (servidor): junta o Obsidian (content/, via Syncthing) com o
# cofre privado (scuderia49-cofre), nos dois sentidos.
#
# Se o mesmo trecho mudou nos dois lados, vale o do Obsidian, e a versão da
# nuvem fica ao lado, num arquivo "(versão da nuvem ...)". Nada se perde.
# ------------------------------------------------------------------
set -euo pipefail

REPO="${REPO_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
COFRE="${COFRE_DIR:-$(dirname "$REPO")/scuderia49-cofre}"
VAULT="$REPO/content"
PASTAS=("00 - Caixa de Ideias" "10 - Box" ".originais" "70 - Instagram" "markor" ".obsidian")
PENDENTE="refs/scuderia/pendente" # estado do Obsidian antes de uma junção ainda não aplicada
CARGA="$(git -C "$COFRE" rev-parse --absolute-git-dir)/primeira-carga-feita"

g() { git -C "$COFRE" -c core.quotePath=false "$@"; }
fail() { echo "ERRO: $1" >&2; exit 1; }

listar() { # arquivos do cofre dentro de $1, separados por NUL
  (cd "$1" && for p in "${PASTAS[@]}"; do
    [ ! -d "$p" ] || find "$p" -type f ! -name .gitkeep ! -name '.syncthing.*' ! -name '~syncthing~*' \
      ! -name '*.sync-conflict-*' ! -name 'workspace*.json' -print0
  done)
}

nome_nuvem() { # "a/b.md" -> "a/b (versão da nuvem 2026-01-01 120000).md"
  local dir base ext=""
  dir="$(dirname "$1")"; base="$(basename "$1")"
  case "$base" in ?*.*) ext=".${base##*.}"; base="${base%.*}" ;; esac
  printf '%s/%s (versão da nuvem %s)%s' "$dir" "$base" "$(date '+%Y-%m-%d %H%M%S')" "$ext"
}

igual_a() { # content/$2 está como no commit $1? (ausente nos dois também conta)
  if g cat-file -e "$1:$2" 2>/dev/null; then
    [ -f "$VAULT/$2" ] && g show "$1:$2" | cmp -s - "$VAULT/$2"
  else
    [ ! -e "$VAULT/$2" ]
  fi
}

aplicar() { # leva para o Obsidian o que a junção trouxe desde $1
  local f p dentro
  while IFS= read -r -d '' f; do
    dentro=""
    for p in "${PASTAS[@]}"; do case "$f" in "$p"/*) dentro=1 ;; esac; done
    [ -n "$dentro" ] && [ "$(basename "$f")" != .gitkeep ] || continue
    if g cat-file -e "HEAD:$f" 2>/dev/null; then
      cmp -s "$COFRE/$f" "$VAULT/$f" && continue
      mkdir -p "$(dirname "$VAULT/$f")"
      if igual_a "$1" "$f"; then cp -- "$COFRE/$f" "$VAULT/$f"
      else cp -- "$COFRE/$f" "$VAULT/$(nome_nuvem "$f")"; fi
    elif [ -e "$VAULT/$f" ] && igual_a "$1" "$f"; then
      rm -- "${VAULT:?}/${f:?}"
    fi
  done < <(g diff --no-renames --name-only -z "$1" HEAD)
}

# uma rodada anterior caiu no meio? termina de aplicar antes de olhar o Obsidian
if g rev-parse -q --verify MERGE_HEAD >/dev/null; then g merge --abort; fi
g reset -q --hard HEAD
g clean -fdq
if antes="$(g rev-parse -q --verify "$PENDENTE")"; then
  aplicar "$antes"
  g update-ref -d "$PENDENTE"
fi

# 1. Obsidian -> cofre
apagar=()
while IFS= read -r -d '' f; do [ -e "$VAULT/$f" ] || apagar+=("$f"); done < <(listar "$COFRE")
total="$(listar "$COFRE" | tr -cd '\0' | wc -c)"
if [ ! -f "$CARGA" ]; then
  # primeira carga: só acrescenta e atualiza; o que só existe no cofre volta pro Obsidian
  [ "$(listar "$VAULT" | tr -cd '\0' | wc -c)" -gt 0 ] || fail "o Obsidian ainda não chegou ao servidor."
elif [ "${#apagar[@]}" -gt 5 ] && [ $((${#apagar[@]} * 2)) -gt "$total" ]; then
  fail "sumiram ${#apagar[@]} de $total arquivos do Obsidian de uma vez. Parei para não apagar o cofre."
else
  for f in "${apagar[@]}"; do rm -- "${COFRE:?}/${f:?}"; done
fi
while IFS= read -r -d '' f; do
  cmp -s "$VAULT/$f" "$COFRE/$f" && continue
  mkdir -p "$(dirname "$COFRE/$f")"
  cp -- "$VAULT/$f" "$COFRE/$f"
done < <(listar "$VAULT")
g add -A -f
g diff --cached --quiet || g commit -q -m "obsidian: atualiza o cofre"
if [ ! -f "$CARGA" ]; then
  for f in "${apagar[@]}"; do mkdir -p "$(dirname "$VAULT/$f")"; cp -- "$COFRE/$f" "$VAULT/$f"; done
  touch "$CARGA"
fi

# 2. junta com o que a redação mudou na nuvem
g fetch -q origin main || fail "não consegui falar com o GitHub (cofre)."
if ! g merge-base --is-ancestor origin/main HEAD; then
  g update-ref "$PENDENTE" HEAD
  if ! g merge -q --no-edit origin/main >/dev/null 2>&1; then
    g rev-parse -q --verify MERGE_HEAD >/dev/null || fail "não consegui juntar o cofre com a nuvem."
    while IFS= read -r -d '' f; do
      if g cat-file -e "HEAD:$f" 2>/dev/null; then
        if g cat-file -e "origin/main:$f" 2>/dev/null; then g show "origin/main:$f" >"$COFRE/$(nome_nuvem "$f")"; fi
        g checkout -q HEAD -- "$f"
      elif g cat-file -e "origin/main:$f" 2>/dev/null; then
        g checkout -q origin/main -- "$f"
      else
        g rm -q --cached -- "$f"; rm -f -- "${COFRE:?}/${f:?}"
      fi
    done < <(g diff --name-only --diff-filter=U -z)
    g add -A -f
    g commit -q -m "cofre: junta Obsidian e nuvem"
  fi
  aplicar "$(g rev-parse "$PENDENTE")"
  g update-ref -d "$PENDENTE"
fi

# 3. fotos de rascunho guardadas pela nuvem (o Obsidian precisa delas para mostrar o texto)
FOTOS="90 - Setup/Assets"
if [ -d "$COFRE/$FOTOS" ]; then
  while IFS= read -r -d '' f; do
    [ -e "$VAULT/$FOTOS/$(basename "$f")" ] || cp -- "$f" "$VAULT/$FOTOS/"
  done < <(find "$COFRE/$FOTOS" -type f ! -name .gitkeep -print0)
fi

if [ "$(g rev-parse HEAD)" != "$(g rev-parse origin/main)" ]; then
  g push -q origin HEAD:main || fail "não consegui enviar o cofre; tento na próxima rodada."
  echo "Cofre enviado."
fi

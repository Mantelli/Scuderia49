#!/usr/bin/env bash
# Scuderia 49 (servidor): uma rodada completa, chamada pelo timer a cada 2 minutos.
# Se algo falhar, aparece uma nota de aviso no próprio Obsidian; ela some quando volta.
set -uo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO" || exit 1
AVISO="content/⚠️ Servidor parou.md"

exec 8>"$HOME/.scuderia49-rodada.lock"
flock -n 8 || exit 0

PUBLICO=("content/20 - Linha de Montagem" "content/90 - Setup/Assets" "content/index.md")

sem_conflito() { # nunca publica um arquivo com marcas de conflito
  [ -z "$(git ls-files -u)" ] || { echo "ERRO: conflito em $(git -c core.quotePath=false diff --name-only --diff-filter=U | head -3)."; return 1; }
}

rodada() {
  sem_conflito || return 1
  # o Syncthing pode estar no meio de uma cópia: espera 1 minuto de sossego
  if [ -n "$(find content -type f -newermt '-60 seconds' ! -name 'workspace*.json' ! -path "$AVISO" -print -quit)" ]; then
    echo "Arquivos ainda chegando; tento na próxima rodada."; return 0
  fi
  scripts/servidor/sincronizar-cofre.sh || return 1

  # posts publicados pela nuvem e melhorias do site
  git fetch -q origin v4 || { echo "ERRO: não consegui falar com o GitHub (site)."; return 1; }
  # só avança se o Obsidian não tiver nada a publicar; se tiver, o publicar-cofre faz a junção
  if [ -z "$(git status --porcelain --untracked-files=all -- "${PUBLICO[@]}")" ] &&
    git merge-base --is-ancestor HEAD origin/v4; then
    git merge -q --ff-only --autostash origin/v4 >/dev/null || { echo "ERRO: não consegui atualizar o site."; return 1; }
    sem_conflito || return 1
  fi
  if ! cmp -s package-lock.json "$HOME/.scuderia49-lock"; then
    npm ci --silent --no-audit --no-fund || { echo "ERRO: npm ci falhou."; return 1; }
    cp package-lock.json "$HOME/.scuderia49-lock"
  fi
  # o sossego já foi conferido acima; o que acabou de chegar do GitHub não precisa esperar
  # se o mesmo trecho mudou nos dois lados, vale o do Obsidian (o outro fica no histórico)
  QUIET_SECONDS=0 PULL_ESTRATEGIA=theirs scripts/publicar-cofre.sh || return 1
  sem_conflito
}

saida="$(rodada 2>&1)"; rc=$?
[ -z "$saida" ] || echo "$saida"
if [ "$rc" -eq 0 ]; then
  rm -f "$AVISO"
elif [ ! -f "$AVISO" ]; then
  {
    echo "O servidor não conseguiu sincronizar ou publicar. Teus textos continuam aqui."
    echo "Ele tenta de novo a cada 2 minutos, e esta nota some quando der certo."
    echo; echo '```'; printf '%s\n' "$saida" | tail -15; echo '```'
  } >"$AVISO"
fi
exit "$rc"

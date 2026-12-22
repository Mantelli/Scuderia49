#!/usr/bin/env bash
# Scuderia 49 (servidor): comandos do dia a dia. Uso: sudo scuderia <comando>
set -euo pipefail
CASA="${CASA:-/home/scuderia}"
VAULT="$CASA/Scuderia49/content"
API="${API:-http://127.0.0.1:8384/rest}"

cfg="$(find "$CASA/.config/syncthing" "$CASA/.local/state/syncthing" -name config.xml 2>/dev/null | head -1 || true)"
[ -n "$cfg" ] || { echo "Não achei o Syncthing. Rode com sudo, depois da instalação."; exit 1; }
CHAVE="$(sed -n 's:.*<apikey>\(.*\)</apikey>.*:\1:p' "$cfg")"
api() { curl -fsS -H "X-API-Key: $CHAVE" -H 'Content-Type: application/json' "$@"; }
pasta() { api "$API/config/folders" | jq -r --arg p "$VAULT" '.[]|select(.path==$p)|.id'; }

case "${1:-}" in
  id) api "$API/system/status" | jq -r .myID ;;
  parear) # parear <ID do aparelho> <nome>
    [ -n "${2:-}" ] || { echo "Uso: sudo scuderia parear <ID do aparelho> <nome>"; exit 1; }
    api -X POST "$API/config/devices" -d "$(jq -n --arg id "$2" --arg n "${3:-aparelho}" '{deviceID:$id,name:$n}')"
    id="$(pasta)"
    if [ -n "$id" ]; then
      api "$API/config/folders/$id" | jq --arg d "$2" '.devices |= (. + [{deviceID:$d}] | unique_by(.deviceID))' |
        api -X PUT "$API/config/folders/$id" -d @-
    fi
    echo "Aparelho adicionado." ;;
  aceitar) # aceita a pasta do cofre oferecida por um aparelho pareado
    [ -z "$(pasta)" ] || { echo "A pasta do cofre já está ligada."; exit 0; }
    ofertas="$(api "$API/cluster/pending/folders")"
    n="$(jq length <<<"$ofertas")"
    id="${2:-}"
    if [ -z "$id" ]; then
      [ "$n" -eq 1 ] || { echo "Pastas oferecidas: $n. Escolha: sudo scuderia aceitar <ID da pasta>"
        jq -r 'to_entries[]|"  \(.key)  (\([.value.offeredBy[].label]|first))"' <<<"$ofertas"; exit 1; }
      id="$(jq -r 'keys[0]' <<<"$ofertas")"
    fi
    jq -e --arg i "$id" 'has($i)' <<<"$ofertas" >/dev/null || { echo "Ninguém ofereceu a pasta $id."; exit 1; }
    # o que veio do GitHub fica com data antiga: se algo divergir, vale o que está nos aparelhos
    find "$VAULT" -type f -exec touch -d 2020-01-01 {} +
    jq --arg i "$id" --arg p "$VAULT" '{id:$i,label:"Scuderia 49",path:$p,
      devices:[.[$i].offeredBy|keys[]|{deviceID:.}]}' <<<"$ofertas" | api -X POST "$API/config/folders" -d @-
    echo "Pasta $id aceita. Acompanhe com: sudo scuderia status" ;;
  ligar)
    id="$(pasta)"; [ -n "$id" ] || { echo "Falta aceitar a pasta do cofre."; exit 1; }
    api "$API/db/status?folder=$id" | jq -e '.state=="idle" and .needTotalItems==0 and .globalFiles>0' >/dev/null ||
      { echo "O Syncthing ainda está copiando. Tente daqui a pouco."; exit 1; }
    [ -d "$VAULT/.obsidian" ] || { echo "A pasta .obsidian não chegou: esta não parece ser a pasta do cofre."; exit 1; }
    systemctl enable --now scuderia49.timer
    echo "Publicação automática ligada no servidor." ;;
  desligar) systemctl disable --now scuderia49.timer ;;
  status)
    id="$(pasta)"
    if [ -n "$id" ]; then api "$API/db/status?folder=$id" | jq -r '"Syncthing: \(.state), faltam \(.needTotalItems) itens, \(.globalFiles) arquivos no total"'
    else echo "Syncthing: pasta do cofre ainda não aceita"; fi
    api "$API/system/connections" | jq -r '.connections|to_entries[]|"Aparelho \(.key[0:7]): \(if .value.connected then "conectado" else "desconectado" end)"'
    echo "Publicação automática: $(systemctl is-active scuderia49.timer || true)"
    journalctl -u scuderia49.service -n 8 --no-pager -o cat ;;
  *) echo "Comandos: id | parear <ID> <nome> | aceitar | status | ligar | desligar" ;;
esac

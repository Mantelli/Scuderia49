#!/usr/bin/env bash
# ------------------------------------------------------------------
# Scuderia 49: prepara um servidor Debian (Google Cloud e2-micro) para fazer
# o papel do PC: receber o Obsidian pelo Syncthing, guardar o cofre e publicar.
#
#   curl -fsSL https://raw.githubusercontent.com/Mantelli/Scuderia49/v4/scripts/servidor/instalar.sh | sudo bash
#
# Pode rodar de novo quantas vezes quiser. Não liga a publicação: isso é o
# "sudo scuderia ligar", depois que o Obsidian tiver chegado inteiro.
# ------------------------------------------------------------------
set -euo pipefail
main() {
  [ "$(id -u)" = 0 ] || { echo "Rode com sudo."; exit 1; }
  U=scuderia; CASA=/home/$U; NODE=24
  como() { sudo -H -u "$U" "$@"; }

  # 1 GB de memória é pouco para montar o site: 2 GB de swap de folga
  if ! swapon --show | grep -q .; then
    fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  fi

  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -yq git curl jq xz-utils syncthing openssh-client sudo </dev/null
  if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt "$NODE" ]; then
    case "$(uname -m)" in x86_64) arq=x64 ;; aarch64) arq=arm64 ;; *) echo "Processador não suportado."; exit 1 ;; esac
    tmp="$(mktemp -d)"
    curl -fsSL "https://nodejs.org/dist/latest-v$NODE.x/SHASUMS256.txt" -o "$tmp/somas"
    pac="$(awk -v a="linux-$arq.tar.xz" '$2 ~ a"$" {print $2}' "$tmp/somas")"
    curl -fsSL "https://nodejs.org/dist/latest-v$NODE.x/$pac" -o "$tmp/$pac"
    (cd "$tmp" && grep " $pac\$" somas | sha256sum -c -)
    tar -xJf "$tmp/$pac" -C /usr/local --strip-components=1 --exclude='*.md' --exclude=LICENSE
  fi

  id "$U" >/dev/null 2>&1 || useradd -m -s /bin/bash "$U"

  # uma chave por repositório: cada uma só abre o seu
  como mkdir -p -m 700 "$CASA/.ssh"
  for r in site cofre; do
    [ -f "$CASA/.ssh/$r" ] || como ssh-keygen -q -t ed25519 -N '' -C "servidor-scuderia49-$r" -f "$CASA/.ssh/$r"
  done
  como tee "$CASA/.ssh/config" >/dev/null <<EOF
Host github-site github-cofre
  HostName github.com
  User git
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
Host github-site
  IdentityFile ~/.ssh/site
Host github-cofre
  IdentityFile ~/.ssh/cofre
EOF
  como git config --global user.name "Servidor Scuderia 49"
  como git config --global user.email "servidor@scuderia49.com.br"

  falta=""
  clonar() { # apelido repositório branch
    [ -d "$CASA/$2/.git" ] || como git clone -q -b "$3" "git@github-$1:Mantelli/$2.git" "$CASA/$2" 2>/dev/null </dev/null || { falta=1; return 0; }
    como git -C "$CASA/$2" push -q --dry-run origin "$3" 2>/dev/null </dev/null || falta=1
  }
  clonar site Scuderia49 v4
  clonar cofre scuderia49-cofre main
  if [ -n "$falta" ]; then
    echo; echo "=== Falta autorizar as chaves no GitHub ==="
    echo "Cole cada uma no endereço dela e marque 'Allow write access':"
    echo; echo "1) https://github.com/Mantelli/Scuderia49/settings/keys/new"; cat "$CASA/.ssh/site.pub"
    echo; echo "2) https://github.com/Mantelli/scuderia49-cofre/settings/keys/new"; cat "$CASA/.ssh/cofre.pub"
    echo; echo "Depois rode este mesmo comando de novo."
    exit 0
  fi

  install -m 755 "$CASA/Scuderia49/scripts/servidor/scuderia.sh" /usr/local/bin/scuderia
  cat >/etc/systemd/system/scuderia49.service <<EOF
[Unit]
Description=Scuderia 49: sincroniza o cofre e publica
Wants=network-online.target
After=network-online.target
[Service]
Type=oneshot
User=$U
Environment=HOME=$CASA LANG=C.UTF-8 TZ=America/Sao_Paulo NODE_OPTIONS=--max-old-space-size=768
ExecStart=$CASA/Scuderia49/scripts/servidor/rodada.sh
TimeoutStartSec=20min
Nice=10
EOF
  cat >/etc/systemd/system/scuderia49.timer <<EOF
[Unit]
Description=Scuderia 49: a cada 2 minutos
[Timer]
OnBootSec=2min
OnActiveSec=10s
OnUnitInactiveSec=2min
[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable -q --now "syncthing@$U"
  ID=""
  for _ in $(seq 60); do ID="$(scuderia id 2>/dev/null)" && break; sleep 2; done
  echo; echo "=== Servidor pronto ==="
  echo "ID do Syncthing deste servidor:"; echo "${ID:?o Syncthing não respondeu}"
}
main "$@"

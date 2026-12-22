#!/bin/sh
# Tela remota do Chrome da VPS para um login de verdade num perfil do `nav` (ex.: Google do Flow).
# Roda no HOST da VPS (ssh vps). Sobe um container ao lado da ponte, da mesma imagem (mesmo Chrome),
# com Xvfb + x11vnc + noVNC só em 127.0.0.1:6080, e abre o Chrome com /dados/perfis/<servico>.
# A pessoa acessa por túnel SSH: ssh -L 6080:localhost:6080 <usuario>@<host da VPS>
#   e abre http://localhost:6080/vnc.html
# Uso: tela-remota.sh <servico> [url]     |  tela-remota.sh parar
set -eu

nome=tela-remota
if [ "${1:-}" = parar ]; then
  # stop (SIGTERM) e não rm -f: o Chrome precisa fechar com calma para gravar os cookies do login.
  if docker stop -t 30 "$nome" >/dev/null 2>&1; then
    docker rm "$nome" >/dev/null 2>&1 || true
    # trava que o Chrome deste container deixa no perfil (só as dele: apontam para o hostname tela-remota)
    for l in /opt/second-brain/dados/perfis/*/SingletonLock; do
      d=${l%/SingletonLock}
      case "$(readlink "$l" 2>/dev/null)" in tela-remota-*) rm -f "$d/SingletonLock" "$d/SingletonCookie" "$d/SingletonSocket" ;; esac
    done
    echo "tela remota parada"
  else
    echo "nada rodando"
  fi
  exit 0
fi
servico=${1:?uso: tela-remota.sh <servico> [url] | parar}
url=${2:-https://accounts.google.com/}
case "$servico" in ''|*[!a-z0-9-]*|-*) echo "serviço inválido" >&2; exit 2 ;; esac

# O perfil só abre num Chrome por vez: fecha a sessão do nav na ponte antes.
docker exec second-brain-ponte-1 agent-browser --session "$servico" close >/dev/null 2>&1 || true
sleep 2

docker build -q -t second-brain-tela - >/dev/null <<'EOF'
FROM second-brain-ponte
USER root
RUN apt-get update && apt-get install -y --no-install-recommends xvfb x11vnc novnc websockify openbox \
  && rm -rf /var/lib/apt/lists/*
EOF

docker rm -f "$nome" >/dev/null 2>&1 || true
docker run -d --name "$nome" --hostname "$nome" --user node -p 127.0.0.1:6080:6080 \
  -v /opt/second-brain/dados:/dados -e SERVICO="$servico" -e URL="$url" \
  --shm-size=1g --entrypoint sh second-brain-tela -c '
    perfil=/dados/perfis/$SERVICO
    mkdir -p "$perfil" && chmod 700 "$perfil"
    rm -f "$perfil"/Singleton*
    Xvfb :1 -screen 0 1366x900x24 -nolisten tcp & sleep 1
    export DISPLAY=:1
    openbox &
    x11vnc -display :1 -localhost -forever -shared -nopw -quiet &
    websockify --web /usr/share/novnc 6080 localhost:5900 &
    v=$(chromium --version | grep -o "[0-9][0-9]*\." | head -n 1 | tr -d .)
    exec chromium --no-sandbox --disable-blink-features=AutomationControlled --lang=pt-BR \
      --password-store=basic --no-first-run --start-maximized \
      --user-agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$v.0.0.0 Safari/537.36" \
      --user-data-dir="$perfil" "$URL"' >/dev/null
sleep 4
docker ps --filter name="$nome" --format '{{.Names}} {{.Status}}'
echo "pronto: ssh -L 6080:localhost:6080 <usuario>@<host da VPS>  →  http://localhost:6080/vnc.html"

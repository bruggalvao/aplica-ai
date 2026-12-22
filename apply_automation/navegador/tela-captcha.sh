#!/bin/sh
# Tela do captcha: Chrome visível na VPS (Xvfb + noVNC) que o usuário abre pelo celular para clicar no
# captcha de uma candidatura já preenchida. Roda no HOST da VPS (da ponte: ssh vps sh <este arquivo> ...).
# O agent-browser roda DENTRO do container (docker exec, ver nav-tela) e desenha no DISPLAY :1;
# o noVNC sai pelo Caddy em https://<dominio>/<token>/ (token secreto, sem porta aberta no host).
# Domínio: TELA_DOMINIO ou o arquivo $pasta/dominio no host (o ssh não leva variáveis).
# Uso: tela-captcha.sh subir | link | parar | estado
set -eu

nome=captcha-tela
dados=/opt/second-brain/dados
pasta=$dados/conectores/tela
caddy=/opt/proxy/Caddyfile

dominio() {
  d=${TELA_DOMINIO:-$(cat "$pasta/dominio" 2>/dev/null || true)}
  [ -n "$d" ] || { echo "defina TELA_DOMINIO ou grave o domínio em $pasta/dominio" >&2; exit 1; }
  echo "$d"
}

token() {
  if [ ! -s "$pasta/token" ]; then
    mkdir -p "$pasta" && chmod 700 "$pasta"
    (umask 077; head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$pasta/token")
  fi
  cat "$pasta/token"
}

link() {
  t=$(token)
  d=$(dominio)
  echo "https://$d/$t/vnc.html?autoconnect=1&resize=scale&reconnect=1&path=$t/websockify"
}

rota() {
  t=$(token)
  d=$(dominio)
  grep -q "^$d {" "$caddy" && return 0
  cp "$caddy" "$caddy.antes-tela-captcha"
  cat >> "$caddy" <<EOF

# ---------------------------------------------------------------
# TELA DO CAPTCHA — FastApply (navegador/tela-captcha.sh)
#   noVNC do container captcha-tela, só com o token secreto no caminho
$d {
	header Strict-Transport-Security "max-age=31536000"
	header X-Robots-Tag "noindex, nofollow"
	handle_path /$t/* {
		reverse_proxy captcha-tela:6080
	}
	respond 404
}
EOF
  docker exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 \
    || { cp "$caddy.antes-tela-captcha" "$caddy"; echo "Caddyfile inválido; revertido" >&2; exit 1; }
  docker exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
}

case "${1:-}" in
  subir)
    rota
    if [ "$(docker inspect -f '{{.State.Running}}' "$nome" 2>/dev/null)" != true ]; then
      docker build -q -t second-brain-tela - >/dev/null <<'EOF'
FROM second-brain-ponte
USER root
RUN apt-get update && apt-get install -y --no-install-recommends xvfb x11vnc novnc websockify openbox \
  && rm -rf /var/lib/apt/lists/*
EOF
      docker rm -f "$nome" >/dev/null 2>&1 || true
      # Tela em pé (retrato), boa no celular. Sem porta no host: só o Caddy (rede proxy) chega no 6080.
      docker run -d --name "$nome" --hostname "$nome" --user node --network proxy \
        -e AGENT_BROWSER_IDLE_TIMEOUT_MS=7200000 -v "$dados":/dados --shm-size=1g --entrypoint sh second-brain-tela -c '
          Xvfb :1 -screen 0 900x1500x24 -nolisten tcp & sleep 1
          DISPLAY=:1 openbox &
          x11vnc -display :1 -localhost -forever -shared -nopw -quiet &
          websockify --web /usr/share/novnc 6080 localhost:5900 &
          exec sleep infinity' >/dev/null
      sleep 3
    fi
    link
    ;;
  link) link ;;
  estado) docker inspect -f '{{.State.Status}}' "$nome" 2>/dev/null || echo parado ;;
  parar)
    docker exec "$nome" sh -c 'agent-browser --session vagas-tela close' >/dev/null 2>&1 || true
    docker stop -t 20 "$nome" >/dev/null 2>&1 && docker rm "$nome" >/dev/null 2>&1 && echo "tela do captcha parada" || echo "nada rodando"
    ;;
  *) echo "uso: tela-captcha.sh subir | link | parar | estado" >&2; exit 2 ;;
esac

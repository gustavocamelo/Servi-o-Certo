#!/bin/bash
# Serviço Certo — demonstração local. Dois cliques e pronto (não precisa instalar nada).
cd "$(dirname "$0")" || exit 1
ROOT="$(pwd)"
echo "=== Serviço Certo: preparando a demonstração ==="

# 1) Node.js: usa o do computador (v22+) ou baixa uma cópia portátil só para esta pasta
NODE=""
if command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] 2>/dev/null; then
  NODE="$(command -v node)"
elif [ -x "$ROOT/.node/bin/node" ]; then
  NODE="$ROOT/.node/bin/node"
else
  ARCH=$(uname -m); [ "$ARCH" = "x86_64" ] && ARCH=x64
  echo "Baixando o Node.js (só na primeira vez, ~50 MB)..."
  BASE="https://nodejs.org/dist/latest-v22.x"
  LINE=$(curl -fsSL "$BASE/SHASUMS256.txt" | grep "darwin-$ARCH.tar.gz")
  FILE=$(echo "$LINE" | awk '{print $2}'); SUM=$(echo "$LINE" | awk '{print $1}')
  [ -n "$FILE" ] || { echo "Não consegui baixar o Node.js. Verifique a internet."; read -p "Enter para sair"; exit 1; }
  curl -fL --progress-bar "$BASE/$FILE" -o /tmp/sc-node.tgz || { echo "Falha no download."; read -p "Enter para sair"; exit 1; }
  echo "$SUM  /tmp/sc-node.tgz" | shasum -a 256 -c - >/dev/null || { echo "Arquivo corrompido, tente de novo."; read -p "Enter para sair"; exit 1; }
  mkdir -p "$ROOT/.node" && tar -xzf /tmp/sc-node.tgz -C "$ROOT/.node" --strip-components=1 && rm /tmp/sc-node.tgz
  NODE="$ROOT/.node/bin/node"
fi
export PATH="$(dirname "$NODE"):$PATH"

# 2) Dependências do site (só na primeira vez)
cd "$ROOT/backend" || exit 1
if [ ! -d node_modules ]; then echo "Instalando o site (só na primeira vez)..."; npm ci --omit=dev --no-audit --no-fund || { read -p "Erro na instalação. Enter para sair"; exit 1; }; fi

# 3) Liga o servidor e abre o navegador
export DATA_KEY=chave-de-demonstracao-com-mais-de-32-caracteres DEMO_MODE=1 SEED_DEMO=1 DEMO_PASSWORD=Demo12345 ADMIN_KEY=admin-demo PORT=3000
(sleep 3; open http://localhost:3000) &
echo ""
echo "Site no ar: http://localhost:3000   (para desligar, feche esta janela)"
echo "Profissional de exemplo: antonio.souza@demo.servicocerto.invalid  senha: Demo12345"
echo "O código de verificação de e-mail aparece na própria tela."
echo ""
"$NODE" --disable-warning=ExperimentalWarning src/server.js

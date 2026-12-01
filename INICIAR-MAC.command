#!/bin/bash
cd "$(dirname "$0")/backend" || exit 1
command -v node >/dev/null || { echo "Node.js nao encontrado. Instale a versao 22 em https://nodejs.org"; read -p "Enter para sair"; exit 1; }
[ -d node_modules ] || { echo "Instalando pela primeira vez, aguarde..."; npm ci; }
export DATA_KEY=chave-de-demonstracao-com-mais-de-32-caracteres DEMO_MODE=1 SEED_DEMO=1 DEMO_PASSWORD=Demo12345 ADMIN_KEY=admin-demo PORT=3000
(sleep 2; open http://localhost:3000) &
echo "Site: http://localhost:3000 (para desligar, feche esta janela)"
echo "Profissional demo: antonio.souza@demo.servicocerto.invalid  senha: Demo12345"
node --disable-warning=ExperimentalWarning src/server.js

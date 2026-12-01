@echo off
chcp 65001 >nul
title Servico Certo - servidor (nao feche esta janela)
cd /d "%~dp0backend"
where node >nul 2>nul || (echo Node.js nao encontrado. Instale a versao 22 em https://nodejs.org e rode de novo. & pause & exit /b)
if not exist node_modules (echo Instalando pela primeira vez, aguarde... & call npm ci)
set DATA_KEY=chave-de-demonstracao-com-mais-de-32-caracteres
set DEMO_MODE=1
set SEED_DEMO=1
set DEMO_PASSWORD=Demo12345
set ADMIN_KEY=admin-demo
set PORT=3000
start "" http://localhost:3000
echo.
echo Site: http://localhost:3000   (para desligar, feche esta janela)
echo Profissional demo: antonio.souza@demo.servicocerto.invalid  senha: Demo12345
echo.
node --disable-warning=ExperimentalWarning src/server.js
pause

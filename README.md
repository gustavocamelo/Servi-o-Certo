> **Para rodar a demonstração:** veja [COMO-RODAR.md](COMO-RODAR.md) — no Mac, dois cliques em `INICIAR-MAC.command`.

# Serviço Certo

Marketplace de serviços: o cliente escolhe o serviço (pedreiro, pintor, diarista, mecânico e mais de 40 categorias) e encontra profissionais autônomos por localização, avaliação e especialização.

> Estado atual: **site + backend funcionando em ambiente de testes**. Contas, chat, agendamento, avaliações, denúncias e verificação de identidade são reais (guardados em banco SQLite). **Pagamento, envio de e-mail/SMS e mapa ainda são simulados.**

## Como rodar (no seu computador)
Precisa do [Node.js](https://nodejs.org) 22.13 ou mais novo.

```bash
cd backend
npm install
cp ../.env.example .env        # abra o .env e preencha DATA_KEY e ADMIN_KEY (instruções dentro do arquivo)
npm run seed                   # cria os ~90 profissionais de exemplo (marcados como "demonstração")
npm run dev                    # abre em http://localhost:3000
```
- Site: http://localhost:3000
- Moderação (aprovar identidades, denúncias, disputas): http://localhost:3000/admin.html (use a `ADMIN_KEY`)
- Testes automáticos: `npm test`

O site **precisa** ser aberto por esse endereço (e não dando duplo clique no `index.html`), porque o login funciona por cookie seguro do servidor.

## O que já funciona
- Busca por serviço, filtros, avaliações e perfis (exemplos + profissionais que se cadastrarem de verdade)
- Cadastro de cliente e de profissional com CPF, idade mínima (18) e duplicidade validados **no servidor**
- Login por e-mail ou CPF, confirmação de e-mail por código, "Excluir minha conta" (LGPD)
- Chat entre cliente e profissional (com aviso quando alguém tenta combinar/pagar por fora)
- Agendamento: proposta → aceite → **pagamento retido** → cliente libera ao final → avaliação (só de serviço concluído)
- Denunciar e bloquear; suspensão automática com 3 denúncias graves de pessoas diferentes
- Verificação de identidade do profissional (documento + selfie, revisão humana, selo no perfil)

## Estrutura
```
site/      index.html, styles.css, app.js (site) e admin.html (moderação)
backend/   API Node + SQLite, testes e script de seed
docs/      Business Model Canvas, Value Proposition Canvas (cliente), guia de segurança
arquivo/   primeira versão do protótipo (pedreiros.html)
```
Detalhes técnicos e o que ainda é simulado: [`backend/README.md`](backend/README.md).

## Próximos passos
- Gateway de pagamento real (com divisão automática da taxa)
- Envio real de e-mail e SMS
- Google Maps (chave em `.env`)
- Upload de foto de perfil, portfólio e fotos de avaliação
- Hospedar (ex.: Render, Railway ou Fly.io) com HTTPS e `NODE_ENV=production`

## Aviso
Termos de uso e política de privacidade são modelos e precisam de revisão jurídica antes do lançamento.


## Fotos
- Upload real de foto de perfil, portfólio e foto da avaliação (JPG/PNG/WebP, metadados/GPS removidos no servidor).
- Fotos das categorias da página inicial: veja `site/img/README.md` (sem os arquivos, o site mostra um fundo colorido com ícone).

## Orçamentos, favoritos e perfil público
- **Pedido de orçamento:** o cliente descreve o serviço; profissionais da categoria veem (só primeiro nome e bairro) e respondem com proposta, que vira conversa no chat.
- **Perfil público:** cada profissional tem um link compartilhável (`/#perfil-ID`) com fotos, avaliações e botão de contato.
- **Favoritos** para clientes.

## Outras funções
- Recuperação de senha por e-mail, FAQ, filtro de identidade verificada, "Contratar de novo".
- Profissional: dias e horários de atendimento, painel de ganhos, selo de antecedentes criminais (a equipe aprova em `/admin.html`).
- Cliente: foto anexada ao pedido de orçamento (visível só ao dono e aos profissionais da categoria).
- E-mail: configure `RESEND_API_KEY` e `MAIL_FROM` (veja `docs/hospedagem.md`).

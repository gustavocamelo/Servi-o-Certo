# Backend — Serviço Certo

API em Node.js (Express + SQLite) que substitui os dados simulados do protótipo.
Requer Node 22.13 ou mais novo (usa o SQLite nativo do Node, sem compilar nada).

## Rodar
```bash
cd backend
npm install
cp ../.env.example .env      # preencha DATA_KEY e ADMIN_KEY
npm run seed                 # perfis de exemplo (marcados como "demonstração")
npm run dev                  # http://localhost:3000 (site + API); moderação em /admin.html
npm test                     # testes automatizados
```
Variáveis disponíveis: veja `../.env.example`. Nunca commite o `.env`.

## O que já está implementado
| Área | Detalhes |
|---|---|
| Cadastro | CPF (dígitos verificadores), idade mínima 18 anos, e-mail/telefone/CPF duplicados, senha mínima. Tudo validado **no servidor** |
| Senhas | `scrypt` com salt; nunca em texto puro |
| CPF | Criptografado (AES-256-GCM) no banco; nunca devolvido completo (só `***.***.247-25`) |
| Login | E-mail ou CPF; mensagem genérica; bloqueio de 15 min após 5 erros; cookie `HttpOnly` + `SameSite=Strict` (+ `Secure` em produção) |
| Proteções | `helmet`, limite de requisições, corpo máximo de 50 KB, só aceita JSON, checagem de origem, SQL parametrizado |
| Verificação | Código de 6 dígitos por e-mail (expira em 10 min, 5 tentativas). A API também aceita telefone |
| Upload | JPG/PNG/WebP/PDF até 5 MB, confere os bytes do arquivo, nome aleatório, fora da pasta pública; só o dono e o admin leem |
| Identidade | Profissional envia documento + selfie → fila em `/admin.html` → selo "identidade verificada" |
| Busca | Só profissionais com e-mail verificado e sem suspensão; ordena por selo e nota; sem dados pessoais |
| Chat | Só os dois participantes; aviso quando alguém tenta levar a conversa/pagamento para fora |
| Agenda + pagamento | Proposta → confirmação da outra parte → pagamento **retido** → cliente conclui → liberado. Cancelar devolve; disputa fica retida até o admin decidir. Taxa da plataforma: 10% |
| Avaliações | Só o cliente, só de serviço concluído, uma por serviço |
| Segurança entre usuários | Bloquear (mútuo), denunciar, suspensão automática com 3 denunciantes diferentes por motivo grave, fila de moderação (`/api/admin/*`) |
| LGPD | `DELETE /api/me` anonimiza a conta e apaga os dados pessoais |

## O que ainda é simulado (precisa de serviço externo)
- **Envio de e-mail e SMS**: em desenvolvimento o código aparece no log/resposta. Em produção, integrar um provedor (ex.: Resend, Twilio).
- **Pagamento**: a retenção é registrada no banco, mas nenhum dinheiro se move. Integrar um gateway com split (ex.: Stripe Connect, Mercado Pago, Pagar.me).
- **Documento e selfie**: ficam em disco local (`UPLOAD_DIR`). Em produção, usar storage externo (S3, R2) com criptografia e, depois, verificação automática (Idwall, Unico etc.).
- **Foto de perfil, portfólio e foto da avaliação**: ainda são só prévia no navegador.
- **Antecedentes criminais** e **consulta do CPF na Receita**: não incluídos.

## Antes de publicar
Usar HTTPS, `NODE_ENV=production`, definir `ALLOWED_ORIGIN`, trocar o SQLite por Postgres se houver muitos usuários e ligar backups.

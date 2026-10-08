# Segurança do backend — Serviço Certo

Guia de referência para quando o site sair do protótipo (front-end estático) e ganhar um backend de verdade. Dividido em duas partes: **cibersegurança técnica** (proteger o sistema e os dados) e **segurança de confiança** (proteger clientes e profissionais uns dos outros).

---

## 1. Autenticação e controle de acesso

- **Senhas com hash forte** — nunca guardar senha em texto puro. Usar `bcrypt` ou `argon2` (não MD5/SHA1, que são fracos pra isso).
- **Verificação em duas etapas (2FA)** — pelo menos opcional, via SMS ou app autenticador, principalmente pra profissionais (contas com mais valor).
- **Confirmação de e-mail e telefone** — enviar código de verificação no cadastro. Hoje o protótipo aceita qualquer e-mail/telefone sem confirmar que existem de verdade.
- **Sessões seguras** — cookies com `HttpOnly`, `Secure` e `SameSite=Strict`, ou JWT de curta duração com renovação (`refresh token`).
- **Controle de acesso por papel (RBAC)** — cliente, profissional e administrador devem ter permissões estritamente separadas no backend (não só escondidas na interface, como é hoje).
- **Limite de tentativas de login** — bloquear temporariamente após várias senhas erradas (proteção contra força bruta).
- **Validação de idade no servidor** — hoje a checagem de 18 anos só existe no navegador, que dá pra burlar facilmente. Precisa ser validada de novo no backend antes de salvar qualquer cadastro.

## 2. Proteção de dados pessoais (LGPD)

O site coleta CPF, nome completo, data de nascimento, endereço e conversas privadas — todos dados sensíveis pela LGPD.

- **Criptografia em repouso** — CPF e outros dados sensíveis devem ficar criptografados no banco, não em texto plano.
- **Criptografia em trânsito** — HTTPS obrigatório em 100% do site (nunca HTTP).
- **Minimização de dados** — nunca expor o CPF completo pra outros usuários (nem no perfil, nem em nenhuma resposta de API); mostrar só os últimos dígitos se for necessário.
- **Direito de exclusão** — endpoint/processo pra excluir a conta e os dados da pessoa quando solicitado (LGPD exige isso).
- **Log de acesso a dados sensíveis** — registrar quem acessou o quê, pra auditoria em caso de vazamento.
- **Política de retenção** — definir por quanto tempo guardar dados de contas inativas ou canceladas, e apagar depois.
- **DPO (encarregado de dados)** — empresas que tratam dados pessoais em escala devem nomear um responsável formalmente perante a LGPD.

## 3. Upload de arquivos (fotos de perfil, portfólio, avaliação)

Hoje isso é só simulado no navegador — quando virar upload de verdade, os riscos aumentam bastante:

- **Validar tipo e tamanho no servidor**, não confiar só na extensão do arquivo (pode ser falsificada).
- **Nunca executar o que foi enviado** — salvar arquivos num storage separado (S3, Cloudflare R2, Firebase Storage), não na mesma pasta do código do site.
- **Escanear contra malware** antes de disponibilizar o link publicamente.
- **Gerar nome de arquivo aleatório** (não usar o nome original, que pode conter caminho malicioso).
- **Limitar tamanho máximo** (evita abuso de armazenamento/custo).

## 4. Segurança da API e infraestrutura

- **HTTPS + certificado válido** em todo o domínio.
- **Rate limiting** nas rotas da API (evita spam de cadastro, força bruta, scraping de dados).
- **Sanitização e validação de entrada** em todo input — proteção contra SQL Injection e XSS (usar queries parametrizadas, nunca concatenar SQL direto).
- **CORS configurado corretamente** — a API só deve aceitar requisições do seu próprio domínio.
- **CSRF token** em formulários que alteram dados.
- **Segredos fora do código** — chaves de API, senha de banco de dados etc. em variáveis de ambiente (`.env`), nunca commitadas no git (isso conversamos na resposta anterior).
- **Dependências atualizadas** — rodar `npm audit` (ou equivalente) regularmente; bibliotecas desatualizadas são uma das portas de entrada mais comuns pra ataque.
- **Backups automáticos e testados** — de nada adianta ter backup se nunca testou restaurar ele.
- **WAF / proteção contra DDoS** — Cloudflare ou similar na frente da aplicação.

## 5. Segurança e confiança entre clientes e profissionais

Essa parte é tão importante quanto a técnica — é o que faz alguém confiar em deixar um estranho entrar em casa.

### Verificação de identidade real
- Validar CPF contra a base da Receita Federal via API paga (ex: SERPRO, ou provedores como Idwall, unico), não só o algoritmo de dígito verificador que fizemos no protótipo (esse só confirma que o número é *matematicamente* válido, não que existe ou pertence a quem disse).
- **Verificação facial (liveness check)** comparando selfie com foto do documento — padrão em apps como Uber e iFood pra motoristas/entregadores.
- **Antecedentes criminais** — especialmente relevante pra categorias que entram na casa das pessoas (diarista, babá, cuidador de idosos). Existem APIs de verificação de antecedentes no Brasil pra isso.

### Proteção da comunicação
- **Manter conversas dentro da plataforma** — se cliente e profissional trocam WhatsApp direto cedo demais, você perde visibilidade sobre problemas e abre brecha pra golpes (e pra evitar pagar a taxa da plataforma).
- **Moderação de mensagens** — detectar automaticamente tentativas de sair da plataforma antes da hora, linguagem abusiva, ou pedidos de pagamento fora do sistema.
- **Máscara de telefone** — meio-termo comum: permitir ligação por um número intermediário sem revelar o número real de nenhum dos dois lados até que haja confiança estabelecida.

### Proteção financeira
- **Pagamento com retenção (escrow)** — o valor fica retido pela plataforma até o cliente confirmar que o serviço foi concluído, protegendo os dois lados de calote.
- **Split de pagamento automatizado**, se a plataforma cobrar comissão.

### Denúncia, bloqueio e moderação
- Botão de **denunciar usuário** visível em qualquer conversa ou perfil.
- Sistema de **bloqueio mútuo**.
- **Fila de moderação humana** pra denúncias graves (assédio, fraude, discriminação) — não dá pra depender só de automação nisso.
- **Suspensão automática** de contas com múltiplas denúncias graves, até revisão manual.

### Avaliações confiáveis
- Só permitir avaliação de quem teve um agendamento confirmado de verdade com aquele profissional (evita avaliação falsa) — o protótipo já segue essa lógica.
- Detectar padrões suspeitos (mesma pessoa avaliando repetidamente, avaliações em massa no mesmo dia).

### Segurança física (pensando em quem presta o serviço em domicílio)
- Opção de **compartilhar localização em tempo real** com um contato de confiança durante o atendimento (recurso que apps de transporte já popularizaram).
- Canal de **suporte de emergência** disponível durante o horário do serviço agendado.

---

## Por onde começar (prioridade se o orçamento for limitado)

1. HTTPS + hash de senha + variáveis de ambiente para segredos — mínimo absoluto, sem isso nem lança.
2. Validação de idade e dados no servidor (não só no front-end).
3. Verificação de e-mail/telefone no cadastro.
4. Rate limiting básico nas rotas de login e cadastro.
5. Verificação de identidade (CPF real + selfie) antes de liberar perfil de profissional.
6. Sistema de denúncia/bloqueio.
7. Pagamento com retenção, se o modelo de negócio envolver processar pagamento pela plataforma.

O resto (2FA, antecedentes criminais, moderação automática de chat, compartilhamento de localização) pode entrar em fases seguintes, conforme a base de usuários crescer.

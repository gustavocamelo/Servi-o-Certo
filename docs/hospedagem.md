# Colocar o Serviço Certo no ar

O site e a API rodam juntos num único servidor. O repositório já tem tudo pronto (`Dockerfile` e `render.yaml`). Você só precisa criar a conta na hospedagem e conectar o GitHub.

## Antes de começar
- O banco (SQLite) e as fotos ficam num **disco do servidor**. Se o servidor não tiver disco persistente, **tudo some a cada reinício**. Por isso o plano grátis do Render **não serve** para dados de verdade (serve só para um teste rápido de ver o site no ar).
- Custo aproximado no Render: plano Starter (cerca de US$ 7/mês) com disco de 1 GB. Confira o preço atual em render.com/pricing.
- Estudante: veja o **GitHub Student Developer Pack** (education.github.com/pack). Ele costuma incluir créditos de hospedagem e um domínio grátis por um tempo. Confira as ofertas vigentes lá.

## Passo a passo no Render
1. Crie uma conta em render.com e escolha **entrar com o GitHub**.
2. Clique em **New +** → **Blueprint** e escolha o repositório `Servi-o-Certo`. O Render lê o `render.yaml` sozinho.
3. Quando pedir, preencha **ALLOWED_ORIGIN** com o endereço que o Render vai dar ao site (algo como `https://servico-certo.onrender.com`). Se ainda não souber, deixe um valor provisório e corrija depois em **Environment**.
4. Clique em **Apply**. Espere o primeiro deploy (alguns minutos).
5. Abra o endereço do serviço. O site deve carregar com os perfis de demonstração.
6. Pegue a senha da moderação: no painel do serviço, **Environment** → valor de `ADMIN_KEY`. Use em `seuendereco/admin.html`.

## Cuidados importantes
- **Não troque nem apague `DATA_KEY`.** Ela criptografa os CPFs. Sem ela, os CPFs já salvos ficam ilegíveis. Guarde uma cópia num lugar seguro (gerenciador de senhas).
- Faça **backup** do disco com frequência (o Render permite snapshots do disco).
- Para tirar os perfis de demonstração quando tiver profissionais reais, ponha `SEED_DEMO` como `0` e apague os perfis de exemplo do banco.
- Antes de divulgar de verdade: revisão jurídica dos Termos e da Política de Privacidade, e pagamento/e-mail reais (hoje são simulados).

## Domínio próprio
No Render: serviço → **Settings** → **Custom Domains**. Depois atualize `ALLOWED_ORIGIN` para o novo endereço.

## Outras opções
Fly.io e Railway também funcionam com o mesmo `Dockerfile`; ambos oferecem volumes persistentes. Lembre de montar o volume em `/data`.


## E-mail (obrigatório para abrir ao público)
Sem e-mail configurado, os códigos de verificação e de "esqueci minha senha" **não chegam** a ninguém.
1. Crie uma conta em resend.com e verifique seu domínio (ou use o domínio de teste deles só para experimentar).
2. Crie uma chave de API ("API Keys") e cole em `RESEND_API_KEY` nas variáveis do Render. Em `MAIL_FROM` coloque o remetente, por exemplo `Serviço Certo <nao-responda@seudominio.com.br>`.
3. Salve. O serviço reinicia e passa a enviar e-mails. A chave nunca vai para o GitHub.
SMS (verificação de telefone) ainda não está ligado a nenhum provedor.

## Modo apresentação (DEMO_MODE)

Para mostrar o protótipo sem e-mail real: deixe `DEMO_MODE=1` no Render. O código de verificação aparece na própria tela
(sem isso, ninguém consegue confirmar e-mail, pedir orçamento nem pagar). Defina também `DEMO_PASSWORD` (senha do
profissional de demonstração **Antônio Souza**, login `antonio.souza@demo.servicocerto.invalid`). Depois da apresentação,
configure o Resend e apague `DEMO_MODE`.

## Demonstração grátis no Render

O `render.yaml` está no plano **free**, sem disco: serve para apresentar. O site dorme após ~15 min sem acesso (o 1º acesso leva ~1 min) e os dados cadastrados somem a cada reinício; os 109 perfis de exemplo voltam sozinhos. Para uso real, volte para `plan: starter` e acrescente `disk:` (1 GB em `/data`).

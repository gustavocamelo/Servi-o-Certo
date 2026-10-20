# Serviço Certo

Marketplace de serviços: o cliente escolhe o serviço (pedreiro, pintor, diarista, mecânico e mais de 40 categorias) e encontra profissionais autônomos por localização, avaliação e especialização.

> Estado atual: **protótipo de front-end** (HTML/CSS/JS puro). Os dados são simulados no navegador; ainda não há backend, banco de dados nem pagamentos.

## Como abrir
Abra `site/servicos.html` no navegador. Não precisa instalar nada.

Para testar o login de profissional: `antonio.souza@exemplo.com` / `123456` (conta fictícia de demonstração).

## O que o protótipo tem
- Busca por serviço (sem acento), categorias em destaque, filtros e ordenação
- Cadastro de cliente e de profissional com validação de CPF, idade mínima de 18 anos e duplicidade
- Chat com orçamento, agendamento de dia/horário e avaliação com critérios e foto
- Caixa de entrada do profissional, painel de suporte, termos e privacidade (modelos)

## Estrutura
```
site/      protótipo do site (servicos.html)
backend/   API (Node + SQLite) com cadastro seguro, chat, agenda, pagamento retido, denúncias
docs/      Business Model Canvas, Value Proposition Canvas (cliente), guia de segurança do backend
arquivo/   primeira versão do protótipo (pedreiros.html)
```

## Próximos passos
- Integrar Google Maps real (chave em `.env`, ver `.env.example`)
- Construir o backend seguindo `docs/seguranca-backend.md`
- Upload real de fotos e verificação de identidade

## Aviso
Termos de uso e política de privacidade do protótipo são modelos e precisam de revisão jurídica antes do lançamento.

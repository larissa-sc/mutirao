# Deploy (Render + PostgreSQL gerenciado)

Passo a passo para publicar a API com HTTPS. Quem cria as contas e guarda os segredos é o T.I. da Associação; **nenhum segredo vai para o Git**.

## 1. Banco de dados

Crie um PostgreSQL gerenciado (Render PostgreSQL ou Supabase) e copie a **URL de conexão**. Em bancos que exigem TLS, use `DB_SSL=true`.

## 2. Serviço web (Render → New → Web Service)

| Campo | Valor |
| --- | --- |
| Repositório | `larissa-sc/mutirao`, branch `main` |
| Build command | `npm ci && npm run build -w backend` |
| Pre-deploy command | `npm run migration:run:prod -w backend` |
| Start command | `npm run start:prod -w backend` |
| Health check path | `/api/health` |

O Render entrega HTTPS automaticamente.

### Variáveis de ambiente

| Variável | Valor |
| --- | --- |
| `NODE_ENV` | `production` (liga cookie `Secure` e `trust proxy`) |
| `DATABASE_URL` | URL do banco (passo 1) |
| `DB_SSL` | `true` se o banco exigir TLS |
| `SESSION_SECRET` | texto aleatório com **32+ caracteres** (gere um novo; não reaproveite o de desenvolvimento) |
| `CORS_ORIGINS` | origem(ns) do frontend, separadas por vírgula (vazio = nenhuma origem externa) |
| `LIMITE_TENTATIVAS_LOGIN` | opcional (padrão 5 por minuto) |

Gerar um segredo: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

## 3. Primeiro usuário da Associação

O cadastro pela API só cria moradores. Para criar a conta da Associação, abra o **Shell** do serviço no Render (ou rode localmente apontando `DATABASE_URL` para o banco de produção) e execute:

```powershell
$env:ASSOCIACAO_EMAIL = "presidente@exemplo.org"
$env:ASSOCIACAO_NOME = "Nome da pessoa"
$env:ASSOCIACAO_SENHA = "uma-senha-longa-com-12-ou-mais"
npm run associacao:criar:prod -w backend
```

Se o e-mail já existir, ele é promovido a `associacao` e a senha é redefinida. No Shell do Render (Linux), use `ASSOCIACAO_EMAIL=... npm run ...`.

O catálogo (categorias e itens) é criado pela Associação pela própria API (`POST /api/categorias` e `POST /api/itens`). **Não rode `npm run seed` em produção**: ele cria usuários fictícios.

## 4. Conferir

```powershell
curl https://SEU-SERVICO.onrender.com/api/health
```

Esperado: `200`. A documentação interativa fica em `/api/docs` (Swagger).

## Backup e restauração

- **Backup:** `pg_dump --format=custom --no-owner "$env:DATABASE_URL" -f mutirao.dump`
- **Restauração (em um banco vazio):** `pg_restore --no-owner --dbname "$env:DATABASE_URL" mutirao.dump`
- O plano gratuito do Render PostgreSQL expira e **não** tem backup automático: faça o `pg_dump` periodicamente (ex.: toda semana) e guarde o arquivo fora do repositório (ele contém dados de moradores).
- Teste a restauração ao menos uma vez em um banco de teste e anote a data aqui: _a registrar_.

## Rotação de segredos

Trocar `SESSION_SECRET` invalida as sessões abertas (todos precisam entrar de novo). Para redefinir a senha da Associação, repita o passo 3.

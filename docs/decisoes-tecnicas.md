# Decisões técnicas

Decididas por Marcos Gomes (T.I. da Associação).

| Tema | Decisão | Observação |
| --- | --- | --- |
| Frontend | React com TypeScript | O professor deixa o frontend **fora do escopo** das etapas; fica como extra, depois da API |
| Backend | NestJS 12 com TypeScript (ESM), TypeORM | Autentica, autoriza por papel e por dono e aplica as regras de negócio |
| Login | **Sessão com cookie** + senha com **Argon2id** (ADR-01) | Substitui o Firebase Auth, previsto no início |
| Banco de dados | **PostgreSQL 16**, criado só por migrações | Em desenvolvimento roda em Docker (`docker-compose.yml`). Em produção, PostgreSQL gerenciado |
| Hospedagem | PaaS gratuita (Render) | Ver [deploy](deploy.md) |
| CI | GitHub Actions | Formatação, lint, build, migrações, testes, contrato OpenAPI e `npm audit` |

## ADR-01 — Sessão com cookie no lugar do Firebase Auth

**Contexto.** A primeira ideia era Firebase Auth (e-mail e Google). Para a Etapa 3 o professor pede autenticação com 2 ou mais papéis e autorização por dono, sem vulnerabilidades críticas. Com o Firebase, parte da segurança (guarda de senha, recuperação, bloqueio) fica fora do nosso código e do nosso banco, e os testes e2e dependeriam de um serviço externo.

**Decisão.** Sessão no servidor, identificada por um cookie:

- `express-session` com armazenamento no próprio PostgreSQL (`connect-pg-simple`, tabela `sessoes`, criada por migração). Reiniciar a API não derruba os logins.
- Cookie `mutirao.sid`: `HttpOnly`, `SameSite=Lax`, `Secure` em produção, validade de 8 horas.
- Senha guardada só como hash **Argon2id** (`senhaHash`, coluna `select: false`: nunca sai em consulta comum).
- A sessão é **regenerada** no login (evita fixação de sessão) e destruída no logout.
- Erro de login **genérico** ("E-mail ou senha incorretos.") e tempo de resposta equalizado com um hash de mentira quando o e-mail não existe (não revela quais e-mails têm conta).
- **Limite de tentativas** em `/auth/login` e `/auth/cadastro` (`@nestjs/throttler`, padrão 5 por minuto por IP, configurável).
- `helmet` para cabeçalhos de segurança e **CORS explícito** (`CORS_ORIGINS`), nunca `*`.
- `SESSION_SECRET` obrigatório (mínimo 32 caracteres) e sem valor padrão no código. Segredos só em variável de ambiente.

**Consequências.** O login por Google ficou fora (pode voltar depois como segundo meio de entrada). O frontend precisa enviar cookies (`credentials: 'include'`) e a origem dele precisa estar em `CORS_ORIGINS`.

## Papéis e autorização

Dois papéis: `morador` e `associacao`.

- Todo cadastro novo pela API entra como `morador`. O primeiro usuário `associacao` é criado pelo T.I. com o comando `associacao:criar:prod` (ver [deploy](deploy.md)); nunca pela API.
- Os guardas são globais: tudo exige login, exceto o que for marcado com `@Publico()` (`/health`, `/auth/cadastro`, `/auth/login`). `@Papeis(...)` restringe a rota por papel.
- **Autorização por dono:** o morador só enxerga e só cancela os próprios pedidos. Pedido de outro morador responde `404` (não revela que existe). A Associação enxerga todos e é a única que cria, altera e apaga categorias e itens e que muda o status de um pedido para os demais valores.
- O autor do pedido e o responsável pelo histórico vêm sempre da sessão, nunca do corpo da requisição.

A matriz completa (18 rotas × anônimo, dono, outro morador, Associação) é testada de forma automática em `backend/test/seguranca.e2e-spec.ts`.

## Fluxo de autenticação

```mermaid
sequenceDiagram
    participant U as Morador / Associação
    participant F as Frontend (React)
    participant B as Backend (NestJS)
    participant D as PostgreSQL

    U->>F: Informa e-mail e senha
    F->>B: POST /api/auth/login
    B->>D: Busca o usuário e confere o hash Argon2id
    B->>D: Cria a sessão (nova, regenerada)
    B-->>F: 200 + Set-Cookie mutirao.sid (HttpOnly)
    F->>B: Demais chamadas com o cookie
    B->>D: Carrega a sessão e o usuário
    B->>B: Confere papel e dono do recurso
    F->>B: POST /api/auth/logout
    B->>D: Destrói a sessão (204)
```

## Por que o frontend não fala direto com o banco

As regras de status, as transições permitidas e as permissões por papel ficam no backend, em um só lugar, seguindo o [contrato da API](contrato-api.md).

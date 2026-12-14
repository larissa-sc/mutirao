# Segurança do Mutirão

Este documento explica **como a API se protege** e **como conferir cada proteção**, à mão (curl ou Swagger) e pelos testes automáticos. As decisões de projeto estão em [`decisoes-tecnicas.md`](decisoes-tecnicas.md) (ADR-01) e o contrato das rotas em [`contrato-api.md`](contrato-api.md).

Nos exemplos, `API` é a base da API: `http://localhost:3000` no computador ou `https://mutirao-api.onrender.com` em produção.

## Resumo

| Proteção | Onde está no código | Teste automático |
| --- | --- | --- |
| Sessão em cookie | `backend/src/configurar-app.ts`, `auth/auth.controller.ts` | `test/seguranca.e2e-spec.ts` (Autenticação) |
| Guards (login e papel) | `auth/sessao.guard.ts` | `auth/sessao.guard.spec.ts`, matriz de acesso no e2e, `test/mudanca-de-papel.e2e-spec.ts` |
| Verificação de dono | `pedidos/pedidos.service.ts` (`obterDoUsuario`, `exigirDono`) | e2e: IDOR e matriz de acesso |
| Hash de senha | `auth/senha.ts` | `auth/senha.spec.ts`, e2e de cadastro e login |
| CORS | `configurar-app.ts` (`CORS_ORIGINS`) | e2e: CORS |

## 1. Sessão

**O que é.** Depois do login, o servidor guarda no PostgreSQL (tabela `sessoes`) apenas o **id do usuário** e entrega ao navegador um **cookie** `mutirao.sid`. A cada requisição o cookie volta, o servidor acha a sessão e sabe quem é. Não usamos JWT: a sessão fica no servidor e pode ser encerrada na hora.

**Como está configurada** (`configurar-app.ts`):

- `HttpOnly`: o JavaScript da página não consegue ler o cookie (limita o roubo por XSS).
- `SameSite=Lax`: outro site não consegue usar o cookie em requisições disparadas por ele (limita CSRF).
- `Secure` em produção: o cookie só viaja por HTTPS.
- Duração de 8 horas.
- `SESSION_SECRET` obrigatório, com 32+ caracteres, só no ambiente. Sem ele a API **não sobe**.
- A sessão é **recriada a cada login** (impede fixação de sessão) e destruída no logout.
- Erro de login é sempre "E-mail ou senha incorretos.", e o tempo de resposta é igualado para e-mail inexistente, para não revelar quem tem conta.
- Limite de 5 tentativas por minuto por IP no login e no cadastro (`429` depois disso); ajustável por `LIMITE_TENTATIVAS_LOGIN`.

**Mudança de papel com a sessão aberta.** A sessão **não guarda o papel**, só o id. O `SessaoGuard` relê o usuário no banco a cada requisição. Resultado: se um morador é promovido a Associação, ou a Associação é rebaixada a morador, **vale na hora, sem novo login**. O papel antigo não continua valendo. Se o usuário é apagado, a sessão passa a responder `401`. Está provado em `test/mudanca-de-papel.e2e-spec.ts`.

**Como testar**

```bash
# 1. Sem login: 401
curl -i API/api/pedidos

# 2. Login: 200 e um Set-Cookie com HttpOnly e SameSite=Lax (Secure em produção)
curl -i -c cookies.txt -X POST API/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"maria@exemplo.com","senha":"SuaSenha123"}'

# 3. Com o cookie: 200 e os dados do usuário (sem senha nem hash)
curl -b cookies.txt API/api/auth/eu

# 4. Logout: o mesmo cookie deixa de valer
curl -b cookies.txt -c cookies.txt -X POST API/api/auth/logout
curl -i -b cookies.txt API/api/auth/eu     # 401

# 5. Senha errada e e-mail inexistente: a MESMA mensagem
# 6. 6 logins errados em 1 minuto: 429
```

Automático: `npm run test:e2e -w backend` (grupo **Autenticação** e `mudanca-de-papel.e2e-spec.ts`).

## 2. Guards

**O que é.** Um guard é um porteiro que roda **antes** do controller. Os dois são globais (`APP_GUARD`), então uma rota nova já nasce protegida.

- `SessaoGuard`: sem sessão válida, `401`. Só passa sem login quem estiver marcado com `@Publico()` (`/api/health`, `/api/auth/cadastro`, `/api/auth/login`). Ele carrega o usuário do banco e o coloca na requisição.
- `PapeisGuard`: se a rota tem `@Papeis(...)`, confere o papel do usuário. Papel errado: `403`. Hoje só a Associação cria, edita e apaga categorias e itens, e só ela muda o status de pedidos de outras pessoas.

Os dois papéis são `morador` e `associacao`. Ninguém vira Associação pela API: o cadastro público sempre cria `morador`, e o papel enviado no corpo é recusado (`400`). A Associação nasce por script (`npm run associacao:criar:prod -w backend`).

**Códigos:** `401` = quem é você? | `403` = sei quem é, mas não pode | `404` = não existe para você.

**Como testar**

```bash
# Morador tentando criar categoria: 403
curl -i -b cookies-morador.txt -X POST API/api/categorias \
  -H "Content-Type: application/json" -d '{"nome":"Teste","tipo":"material"}'

# A mesma chamada logado como Associação: 201
```

Automático: a **matriz de acesso** em `test/seguranca.e2e-spec.ts` cruza 18 rotas com 4 atores (anônimo, dono, outro morador, Associação), 72 combinações. Unitário: `src/auth/sessao.guard.spec.ts`.

## 3. Verificação de dono

**O que é.** Estar logado não basta: o morador só mexe **nos próprios pedidos**. Sem isso, qualquer um trocaria o id na URL e veria o pedido do vizinho (falha chamada de IDOR).

- `obterDoUsuario`: ao buscar um pedido, se o usuário é morador e não é o autor, responde `404` (e não `403`), igual ao de um id que não existe. Assim ninguém descobre quais ids existem.
- `exigirDono`: para editar (`PATCH`) ou apagar (`DELETE`), só o dono. Outro morador recebe `404` (nem enxerga o pedido); a Associação enxerga, mas recebe `403`: ela não edita nem apaga o pedido de um morador, só muda o **status**.
- Na listagem, o filtro de autor é **forçado** para o morador logado, mesmo que ele peça `?autorId=` de outra pessoa. O autor de um pedido novo e o responsável por uma mudança de status vêm sempre da **sessão**, nunca do corpo da requisição.

**Como testar**

```bash
# Com a sessão do morador B, abrir um pedido do morador A: 404
curl -i -b cookies-b.txt API/api/pedidos/<id-do-pedido-de-A>

# Com a sessão do morador B, tentar editar o pedido de A: 404
# Como Associação, o mesmo GET: 200
# Listar como morador B com ?autorId=<id de A>: só aparecem os pedidos de B
```

Automático: grupo de **IDOR** em `test/seguranca.e2e-spec.ts` (o morador lista só os próprios pedidos, a Associação vê todos, o `404` do pedido alheio é igual ao de um id inexistente).

## 4. Hash de senha

**O que é.** A senha nunca é guardada: guardamos o **hash** (uma "impressão digital" irreversível). Usamos **Argon2id** (recomendação atual da OWASP), com sal aleatório embutido e custo de memória que torna o ataque por força bruta caro. Dois usuários com a mesma senha têm hashes diferentes.

- O hash (`senhaHash`) fica fora das consultas normais (`select: false`) e **nunca** aparece em resposta da API.
- Regras de senha no cadastro: mínimo de 8 caracteres, com letras e números; senha curta ou sem número responde `400`.
- O e-mail é normalizado (minúsculas) antes de comparar; e-mail repetido responde `409`.
- No banco de produção só existe o hash. A senha em texto não é recuperável: para trocar, redefine-se.

**Como testar**

```bash
# Cadastro: a resposta NÃO traz senha nem hash
curl -i -X POST API/api/auth/cadastro -H "Content-Type: application/json" \
  -d '{"nome":"Maria","email":"maria@exemplo.com","senha":"SuaSenha123"}'

# Senha fraca: 400
curl -i -X POST API/api/auth/cadastro -H "Content-Type: application/json" \
  -d '{"nome":"Maria","email":"m2@exemplo.com","senha":"abc"}'
```

No banco (só para estudo, em ambiente de desenvolvimento): `SELECT email, "senhaHash" FROM usuarios;` mostra valores que começam com `$argon2id$`.

Automático: `src/auth/senha.spec.ts` e os testes de cadastro e login em `test/seguranca.e2e-spec.ts`.

## 5. CORS

**O que é.** O navegador, por padrão, impede que uma página de **outro site** leia respostas da nossa API. O CORS é a lista de sites que **autorizamos** a fazer isso.

- A lista vem da variável `CORS_ORIGINS` (origens separadas por vírgula). **Vazia = nenhuma origem externa**. Nunca usamos `*`: com cookie de sessão, `*` seria perigoso.
- `credentials: true` permite o cookie, mas só para as origens da lista.
- Em produção hoje a lista está vazia, porque ainda não há frontend. Quando houver, ponha a URL dele (ex.: `https://mutirao.exemplo.com`) em `CORS_ORIGINS` e reinicie.
- Importante: CORS protege o **navegador**. Quem usa curl ou Postman não é barrado por ele; a proteção real da API é a sessão, os guards e a verificação de dono.

**Como testar**

```bash
# Origem não autorizada: a resposta NÃO traz Access-Control-Allow-Origin
curl -i -H "Origin: https://site-malicioso.com" API/api/health

# Com CORS_ORIGINS=http://localhost:5173, essa origem recebe o cabeçalho:
curl -i -H "Origin: http://localhost:5173" API/api/health
```

Automático: teste de CORS em `test/seguranca.e2e-spec.ts` (sem `CORS_ORIGINS`, nenhuma origem externa recebe permissão).

## Outras proteções (resumo)

- **Helmet:** cabeçalhos de segurança em todas as respostas e sem `X-Powered-By`.
- **Validação:** campo desconhecido no corpo é recusado com `400` (evita mass assignment).
- **Erros:** o filtro de exceções devolve só a mensagem, sem stack trace.
- **Segredos:** só em variáveis de ambiente; `.env` fica fora do Git. Troque `SESSION_SECRET` para encerrar todas as sessões.
- **Dependências:** `npm audit --omit=dev --audit-level=high` roda no CI e bloqueia vulnerabilidade alta ou crítica.
- **Telemetria opcional:** o NestJS Observe só liga com `OBSERVE_APP_KEY` e `OBSERVE_APP_SECRET`; as chaves ficam no ambiente (veja [`deploy.md`](deploy.md)).

## Rodar tudo

```bash
npm run test -w backend        # unitários
npm run test:e2e -w backend    # e2e, com o PostgreSQL do docker compose no ar
```

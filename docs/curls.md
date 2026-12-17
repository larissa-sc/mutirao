# Guia de teste da API (curl)

Como subir o sistema, rodar os testes automatizados e testar a API com `curl`, incluindo exemplos de autenticação por sessão e o resultado esperado de cada passo.

- Documentação interativa (Swagger): http://localhost:3000/api/docs
- Contrato completo das rotas: [contrato-api.md](contrato-api.md)
- Modelo de dados: [dominio.md](dominio.md) e [`backend/ENTIDADES.md`](../backend/ENTIDADES.md)

> Os comandos abaixo usam a sintaxe do **Git Bash** (Linux/macOS também). No PowerShell, use `curl.exe` em vez de `curl` e mande o JSON por arquivo (`--data "@pedido.json"`), por causa das aspas.

---

## 1. Subir o sistema

Requisitos: Node 24 (npm 11) e Docker.

```bash
docker compose up -d                  # PostgreSQL 16 na porta 5433
cp backend/.env.example backend/.env  # DATABASE_URL já aponta para o Docker
npm install                           # na raiz do repositório
npm run migration:run -w backend      # cria as tabelas num banco vazio
npm run seed -w backend               # dados de exemplo
npm run dev:api                       # http://localhost:3000
```

Conferir que está no ar:

```bash
curl -s http://localhost:3000/api/health
```

Resposta esperada: `{"status":"ok","banco":"ok"}`.

### Começar do zero

Apaga o banco e recria tudo (os dados criados nos testes somem):

```bash
docker compose down -v
docker compose up -d
npm run migration:run -w backend
npm run seed -w backend
```

---

## 2. Dados do seed

Usados nos exemplos abaixo (os ids valem para um banco recém-criado).

**Usuários de exemplo** (as senhas são definidas localmente em `SEED_SENHA`; o autor e o responsável pelas ações são obtidos da sessão)

| E-mail | Nome | Papel |
| --- | --- | --- |
| `jose.amaro@exemplo.local` | José Amaro | associação |
| `maria.silva@exemplo.local` | Maria Silva | morador |
| `joao.santos@exemplo.local` | João Santos | morador |

Essas contas são apenas dados fictícios para testar o ambiente local. Um
morador pode criar a própria conta com `POST /api/auth/cadastro`; o cadastro
público cria uma conta com papel `morador` e já inicia a sessão. Não rode o seed
em produção: ele cria usuários e dados de demonstração.

**Categorias**

| Nome | Tipo |
| --- | --- |
| Sementes | material |
| Adubo | material |
| Ferramentas | material |
| Serviço de trator | servico |
| Serviço de patrol | servico |
| Declaração | documento |
| Outros | material |

**Itens do catálogo** (cada item pertence à categoria indicada)

| Nome | Categoria | Unidade |
| --- | --- | --- |
| Semente de milho | Sementes | kg |
| Semente de feijão | Sementes | kg |
| Adubo orgânico | Adubo | saco |
| Adubo NPK | Adubo | saco |
| Enxada | Ferramentas | unidade |
| Foice | Ferramentas | unidade |
| Carrinho de mão | Ferramentas | unidade |
| Serviço de patrol | Serviço de patrol | hora |
| Declaração de morador | Declaração | unidade |

**Pedidos de exemplo**

| Autor | Tipo | Status |
| --- | --- | --- |
| Maria | material (sementes) | solicitado |
| João | serviço (patrol) | encaminhado |
| Maria | declaração | atendido |
| João | material (enxadas) | negado |

### Entrar e guardar as sessões

O seed local cria os usuários de exemplo com a senha definida em `SEED_SENHA` no
arquivo `backend/.env`. Leia essa senha no terminal; não a publique nem a use em
produção. Execute os comandos abaixo no mesmo terminal Git Bash que será usado
para os exemplos seguintes:

```bash
BASE_URL=http://localhost:3000/api
read -s -p "Digite SEED_SENHA: " SEED_SENHA
printf '\n'
COOKIE_ASSOCIACAO=$(mktemp)
COOKIE_MORADOR=$(mktemp)
COOKIE_OUTRO_MORADOR=$(mktemp)

curl -s -c "$COOKIE_ASSOCIACAO" -b "$COOKIE_ASSOCIACAO" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"jose.amaro@exemplo.local\",\"senha\":\"$SEED_SENHA\"}" \
  "$BASE_URL/auth/login"

curl -s -c "$COOKIE_MORADOR" -b "$COOKIE_MORADOR" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"maria.silva@exemplo.local\",\"senha\":\"$SEED_SENHA\"}" \
  "$BASE_URL/auth/login"

curl -s -c "$COOKIE_OUTRO_MORADOR" -b "$COOKIE_OUTRO_MORADOR" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"joao.santos@exemplo.local\",\"senha\":\"$SEED_SENHA\"}" \
  "$BASE_URL/auth/login"
```

Cada login deve retornar **200**. O cookie `mutirao.sid` é salvo em cada arquivo
temporário e enviado nas chamadas autenticadas. Para simplificar os exemplos:

```bash
api_associacao() { curl -s -b "$COOKIE_ASSOCIACAO" "$@"; }
api_morador() { curl -s -b "$COOKIE_MORADOR" "$@"; }
api_outro_morador() { curl -s -b "$COOKIE_OUTRO_MORADOR" "$@"; }
MORADOR_ID=$(api_morador "$BASE_URL/auth/eu" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).id")
```

Os IDs de Categoria, Item e Pedido são UUIDs gerados pelo banco. As consultas
abaixo localizam as categorias e os itens do seed pelo nome; mantenha a sessão
da Associação ativa:

```bash
CATEGORIA_ADUBO=$(api_associacao "$BASE_URL/categorias" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Adubo').id")
CATEGORIA_FERRAMENTAS=$(api_associacao "$BASE_URL/categorias" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Ferramentas').id")
CATEGORIA_PATROL=$(api_associacao "$BASE_URL/categorias" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Serviço de patrol').id")
CATEGORIA_DECLARACAO=$(api_associacao "$BASE_URL/categorias" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Declaração').id")
ITEM_ADUBO=$(api_associacao "$BASE_URL/itens" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Adubo orgânico').id")
ITEM_ADUBO_NPK=$(api_associacao "$BASE_URL/itens" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Adubo NPK').id")
ITEM_ENXADA=$(api_associacao "$BASE_URL/itens" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Enxada').id")
ITEM_FOICE=$(api_associacao "$BASE_URL/itens" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Foice').id")
ITEM_PATROL=$(api_associacao "$BASE_URL/itens" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Serviço de patrol').id")
ITEM_DECLARACAO=$(api_associacao "$BASE_URL/itens" | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).results.find(x => x.nome === 'Declaração de morador').id")
```

---

## 3. Testes automatizados

```bash
npm run test -w backend        # testes unitários, sem banco
npm run test:e2e -w backend    # testes ponta a ponta; exige o PostgreSQL e as migrações
```

Os unitários cobrem as entidades e relações, as regras de status, as regras por tipo de pedido, a validação dos DTOs e a paginação. Os e2e passam pela API real e pelo PostgreSQL.

---

## 4. Roteiro de demonstração (API autenticada)

Siga na ordem, com o banco recém-criado pelo seed. Cada passo mostra o status esperado.

### 4.1 Banco vazio → migrações → seed

Está na seção 1. O resultado esperado do `migration:run` é `Migration ... has been executed successfully`.

### 4.2 Listar

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/pedidos?pageSize=5"
```

Esperado: **200**, `count` 4, com a lista de pedidos do seed.

### 4.3 Criar um pedido de material

Guarda o id do pedido criado na variável `ID`.

```bash
ID=$(api_morador -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_ADUBO"'","titulo":"Adubo para a roca","itens":[{"itemId":"'"$ITEM_ADUBO"'","quantidade":10},{"itemId":"'"$ITEM_ADUBO_NPK"'","quantidade":5.5}]}' | grep -oE '"id":"[[:xdigit:]-]+"' | head -1 | cut -d'"' -f4); echo "pedido criado: $ID"
```

Esperado: um UUID (o id). O status HTTP é **201**; para ver a resposta completa:

```bash
api_morador -w "\nHTTP %{http_code}\n" "$BASE_URL/pedidos/$ID"
```

### 4.4 Entradas inválidas respondem 400

Material sem itens:

```bash
api_morador -w "\nHTTP %{http_code}\n" -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_ADUBO"'","titulo":"Material sem itens"}'
```

Esperado: **400** `{"itens":["Informe ao menos um item para pedidos de material."]}`.

Serviço sem localização:

```bash
api_morador -w "\nHTTP %{http_code}\n" -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_PATROL"'","titulo":"Patrol sem local","itens":[{"itemId":"'"$ITEM_PATROL"'"}]}'
```

Esperado: **400** `{"localizacao":["Informe a localização para pedidos de serviço de máquina."]}`.

Campo que não existe, título vazio e quantidade negativa:

```bash
api_morador -w "\nHTTP %{http_code}\n" -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_ADUBO"'","titulo":"","admin":true,"itens":[{"itemId":"'"$ITEM_ADUBO"'","quantidade":-2}]}'
```

Esperado: **400**, com mensagens em português nos três campos:

```json
{
  "admin": ["Campo não permitido."],
  "titulo": ["Não pode ficar vazio."],
  "itens.0.quantidade": ["Deve ser maior que zero."]
}
```

### 4.5 Status e permissões

O morador não analisa o pedido (403):

```bash
api_morador -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID/status" -H "Content-Type: application/json" -d '{"status":"emAnalise"}'
```

A Associação coloca em análise (200), aprova (200) e atende (200):

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID/status" -H "Content-Type: application/json" -d '{"status":"emAnalise"}'
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID/status" -H "Content-Type: application/json" -d '{"status":"aprovado","observacao":"Adubo separado"}'
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID/status" -H "Content-Type: application/json" -d '{"status":"atendido"}'
```

Voltar de um estado final é inválido (400):

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID/status" -H "Content-Type: application/json" -d '{"status":"emAnalise"}'
```

Esperado: **400** `{"status":["Não é possível mudar de \"atendido\" para \"emAnalise\"."]}`.

Histórico do pedido (200, com as 4 mudanças):

```bash
api_morador -w "\nHTTP %{http_code}\n" "$BASE_URL/pedidos/$ID/historico"
```

### 4.6 Alterar e apagar só enquanto "solicitado"

O pedido atendido não muda nem some (409):

```bash
api_morador -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID" -H "Content-Type: application/json" -d '{"titulo":"tarde demais"}'
```

```bash
api_morador -w "\nHTTP %{http_code}\n" -X DELETE "$BASE_URL/pedidos/$ID"
```

Um pedido novo, ainda "solicitado": altera (200), apaga (204) e depois não existe mais (404).

```bash
ID2=$(api_morador -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_FERRAMENTAS"'","titulo":"Foice para a roca","itens":[{"itemId":"'"$ITEM_FOICE"'","quantidade":2}]}' | grep -oE '"id":"[[:xdigit:]-]+"' | head -1 | cut -d'"' -f4); echo "pedido criado: $ID2"
```

```bash
api_morador -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID2" -H "Content-Type: application/json" -d '{"titulo":"Foices e enxadas","itens":[{"itemId":"'"$ITEM_FOICE"'","quantidade":2},{"itemId":"'"$ITEM_ENXADA"'","quantidade":3}]}'
```

```bash
api_morador -w "\nHTTP %{http_code}\n" -X DELETE "$BASE_URL/pedidos/$ID2"
```

```bash
api_morador -w "\nHTTP %{http_code}\n" "$BASE_URL/pedidos/$ID2"
```

### 4.7 Paginação com teto de tamanho

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/itens?page=1&pageSize=2"
```

Esperado: **200**, `page` 1, `pageSize` 2, `totalPages` 5 (9 itens).

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/itens?pageSize=1000"
```

Esperado: **400** `{"pageSize":["Deve ser no máximo 100."]}`.

---

## 5. Outros curls

### Consultas e filtros

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/pedidos?tipo=servico&status=encaminhado"
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/pedidos?autorId=$MORADOR_ID&ordering=dataCriacao"
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/pedidos?q=ramal"
```

A busca `q` olha o título e a descrição do pedido (aqui acha a rodagem do ramal do seed).

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/categorias?tipo=servico"
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" "$BASE_URL/itens?q=adubo"
```

### Pedido de serviço de máquina (exige localização)

```bash
api_morador -w "\nHTTP %{http_code}\n" -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_PATROL"'","titulo":"Rodagem do ramal norte","descricao":"Trecho com buracos","itens":[{"itemId":"'"$ITEM_PATROL"'"}],"localizacao":{"latitude":-8.12,"longitude":-34.98}}'
```

Encaminhar à Prefeitura (só serviço), depois de colocar em análise:

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/<id>/status" -H "Content-Type: application/json" -d '{"status":"emAnalise"}'
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/<id>/status" -H "Content-Type: application/json" -d '{"status":"encaminhado","observacao":"Oficio enviado a Prefeitura"}'
```

Aprovar um serviço é inválido (400): serviço é encaminhado, não aprovado.

### Pedido de declaração (com tipo de declaração e sem localização)

```bash
api_morador -w "\nHTTP %{http_code}\n" -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_DECLARACAO"'","titulo":"Declaracao de morador","descricao":"Para apresentar em banco","itens":[{"itemId":"'"$ITEM_DECLARACAO"'"}]}'
```

### Negar exige o motivo

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/<id>/status" -H "Content-Type: application/json" -d '{"status":"negado"}'
```

Esperado: **400** `{"observacao":["Informe o motivo ao negar um pedido."]}`. Com `"observacao":"Sem estoque neste mes"` passa (200).

### O morador cancela o próprio pedido

Crie um pedido novo para testar o cancelamento:

```bash
ID_CANCELAMENTO=$(api_morador -X POST "$BASE_URL/pedidos" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_ADUBO"'","titulo":"Pedido para testar cancelamento","itens":[{"itemId":"'"$ITEM_ADUBO"'","quantidade":1}]}' | grep -oE '"id":"[[:xdigit:]-]+"' | head -1 | cut -d'"' -f4); echo "pedido criado: $ID_CANCELAMENTO"
```

Outro morador não consegue cancelar esse pedido (404):

```bash
api_outro_morador -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID_CANCELAMENTO/status" -H "Content-Type: application/json" -d '{"status":"cancelado"}'
```

O autor cancela o próprio pedido (200):

```bash
api_morador -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/pedidos/$ID_CANCELAMENTO/status" -H "Content-Type: application/json" -d '{"status":"cancelado"}'
```

Só vale para o autor e enquanto o pedido está `solicitado` ou `emAnalise`. Para outro morador, a API responde **404** para não revelar que o pedido existe.

### Categorias e itens (CRUD)

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X POST "$BASE_URL/categorias" -H "Content-Type: application/json" -d '{"nome":"Mudas","tipo":"material"}'
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X PATCH "$BASE_URL/categorias/<id>" -H "Content-Type: application/json" -d '{"nome":"Mudas de fruteiras"}'
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X DELETE "$BASE_URL/categorias/<id>"
```

```bash
api_associacao -w "\nHTTP %{http_code}\n" -X POST "$BASE_URL/itens" -H "Content-Type: application/json" -d '{"categoriaId":"'"$CATEGORIA_FERRAMENTAS"'","nome":"Pulverizador costal","unidadePadrao":"unidade"}'
```

Repetir o mesmo nome dá **409**. Apagar uma categoria com pedidos ou itens de catálogo, ou mudar seu tipo enquanto tem itens, dá **409**. Um item só pode ser usado por pedidos de sua categoria; mover um item já pedido para outra categoria também dá **409**.

---

## 6. Resumo dos status

| Status | Quando |
| --- | --- |
| 200 | Consulta, alteração e mudança de status |
| 201 | Criação |
| 204 | Remoção (sem corpo) |
| 400 | Campo inválido, regra do tipo de pedido, transição inválida, motivo ausente |
| 403 | Morador tentando algo que só a Associação pode |
| 404 | Pedido, categoria ou item que não existe |
| 409 | Nome repetido, pedido fora de "solicitado", categoria ou item em uso |
| 503 | `/api/health` sem conexão com o banco |

---

## 7. Problemas comuns

| Sintoma | Causa e solução |
| --- | --- |
| `Acesso negado` ao rodar `npm run test` ou `npm run build` no Windows | A máquina bloqueia os atalhos `.cmd` de `node_modules/.bin`. Chame o programa direto: `node ../node_modules/vitest/vitest.mjs run` (dentro de `backend`). Os scripts `migration:*` e `seed` já fazem isso |
| `connect ECONNREFUSED` ao subir a API | O banco não está no ar: `docker compose up -d` e espere ficar `healthy` (`docker compose ps`) |
| `relation "..." does not exist` | Faltou aplicar as migrações: `npm run migration:run -w backend` |
| Porta 5433 ou 3000 ocupada | Troque a porta do Docker em `docker-compose.yml` (e a `DATABASE_URL`), ou a `PORT` no `backend/.env` |
| Acentos estranhos no pedido criado pelo `curl` | O terminal do Windows envia o texto em outra codificação. Use texto sem acento nos exemplos, ou envie o JSON por arquivo em UTF-8 |
| Primeira execução dos testes estoura o tempo | O disco sincronizado com OneDrive é lento na primeira vez. Rode de novo, ou aumente o tempo: `--hookTimeout=120000` |
| `DATABASE_URL` ausente | Copie `backend/.env.example` para `backend/.env` |

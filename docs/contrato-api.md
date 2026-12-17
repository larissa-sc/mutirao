# Contrato da API - Mutirão

## Objetivo

Este documento define o contrato da API do Mutirão: recursos, rotas, métodos HTTP, formatos de resposta, regras de acesso, paginação, filtros e formato dos erros. Ele foi **revisado contra a implementação** (Etapa 2): o que está aqui responde de fato assim, e os exemplos foram obtidos da API em execução.

A documentação interativa fica em **`/api/docs`** (Swagger) e o schema em **`/api/openapi.json`**.

> **Terminologia:** o termo oficial é **pedido**. Regras de negócio, atributos e transições estão em [dominio.md](dominio.md).

> **Autenticação (Etapa 3).** Todas as rotas exigem login, exceto `/api/health`, `/api/auth/cadastro` e `/api/auth/login`. O login cria uma sessão e devolve o cookie `mutirao.sid` (`HttpOnly`); o cliente deve reenviá-lo (`credentials: 'include'`). O autor de um pedido e o responsável por uma mudança de status vêm **sempre da sessão**: `autorId` e `responsavelId` não existem mais no corpo (enviá-los retorna `400`). Decisão em [decisoes-tecnicas.md](decisoes-tecnicas.md) (ADR-01).

### Rotas de autenticação

| Método | Rota                 | O que faz                                          | Sucesso | Erros                                              |
| ------ | -------------------- | -------------------------------------------------- | ------- | -------------------------------------------------- |
| POST   | `/api/auth/cadastro` | Cria conta de morador e já entra                   | 201     | `400` validação · `409` e-mail já cadastrado · `429` |
| POST   | `/api/auth/login`    | Entra (cria a sessão, define o cookie)             | 200     | `400` · `401` e-mail ou senha incorretos · `429`   |
| POST   | `/api/auth/logout`   | Sai (destrói a sessão)                             | 204     | `401` sem sessão                                   |
| GET    | `/api/auth/eu`       | Usuário da sessão atual (`id`, `nome`, `email`, `papel`) | 200 | `401`                                              |

Cadastro: `nome` (1–120), `email` e `senha` (8–128 caracteres, com letras e números). Login: `email` e `senha`. A senha nunca é devolvida. Login e cadastro têm limite de tentativas (`429`: "Muitas tentativas. Aguarde um minuto e tente de novo.").

## As decisões do contrato

|                            | Decisão                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prefixo e versão           | `/api` (sem versionamento na Etapa 2)                                                                                                                   |
| Barra final nas rotas      | NÃO                                                                                                                                                     |
| Nomes dos campos           | `camelCase`                                                                                                                                             |
| IDs em rotas e referências | UUID (Categoria, Item e Pedido)                                                                                                                           |
| Datas                      | ISO 8601 em UTC para data/hora (`2026-09-29T10:30:00Z`) e `AAAA-MM-DD` para `dataDesejada`                                                              |
| Valores monetários         | Não se aplica                                                                                                                                           |
| Paginação                  | `{ count, page, pageSize, totalPages, results }`; `?page=` (começa em 1) e `?pageSize=` (padrão 20, **máximo 100**)                                     |
| Filtros, busca e ordenação | Query string: `?q=`, `?ordering=` e filtros por campo (ver cada recurso)                                                                                |
| Validação                  | `400` com `{ "campo": ["mensagem", ...] }`, em português. Campos aninhados usam o caminho (`itens.0.quantidade`). Campo não declarado também é recusado |
| Demais erros               | `{ "detail": "mensagem" }`: `401` não autenticado, `403` sem permissão, `404` não encontrado (inclusive pedido de outro morador), `409` conflito, `429` muitas tentativas |
| Relações                   | Aninhadas na leitura (`categoria`, `autor`, `itens`, `localizacao`); na escrita, por id (`categoriaId`, `itemId`)                                       |

IDs malformados em rotas ou em `categoriaId`/`itemId` retornam `400`; UUID bem formado que não existe retorna `404` nas rotas de consulta.

## Tabela de recursos

Legenda de "Quem pode": **Qualquer** = qualquer usuário autenticado · **Morador\*** = apenas o autor do pedido · **Associação** = membro da Associação.

| Recurso   | Método | Rota                          | O que faz                                                                 | Sucesso             | Quem pode                                 |
| --------- | ------ | ----------------------------- | ------------------------------------------------------------------------- | ------------------- | ----------------------------------------- |
| Pedido    | GET    | `/api/pedidos`                | Lista (paginada, com filtros)                                             | 200                 | Morador (só os seus) · Associação (todos) |
|           | POST   | `/api/pedidos`                | Cria pedido                                                               | 201                 | Morador · Associação                      |
|           | GET    | `/api/pedidos/{id}`           | Consulta                                                                  | 200                 | Morador\* · Associação                    |
|           | PATCH  | `/api/pedidos/{id}`           | Altera título, descrição, data, localização ou itens (só se `solicitado`) | 200                 | Morador\*                                 |
|           | DELETE | `/api/pedidos/{id}`           | Apaga (só se `solicitado`)                                                | 204                 | Morador\*                                 |
|           | PATCH  | `/api/pedidos/{id}/status`    | Altera o status                                                           | 200                 | Associação · Morador\* (só `cancelado`)   |
|           | GET    | `/api/pedidos/{id}/historico` | Histórico de status                                                       | 200                 | Morador\* · Associação                    |
| Categoria | GET    | `/api/categorias`             | Lista (paginada)                                                          | 200                 | Qualquer                                  |
|           | GET    | `/api/categorias/{id}`        | Consulta                                                                  | 200                 | Qualquer                                  |
|           | POST   | `/api/categorias`             | Cria                                                                      | 201                 | Associação                                |
|           | PATCH  | `/api/categorias/{id}`        | Altera                                                                    | 200                 | Associação                                |
|           | DELETE | `/api/categorias/{id}`        | Apaga (se sem pedidos e sem itens)                                         | 204                 | Associação                                |
| Item      | GET    | `/api/itens`                  | Lista o catálogo (paginada)                                               | 200                 | Qualquer                                  |
|           | GET    | `/api/itens/{id}`             | Consulta                                                                  | 200                 | Qualquer                                  |
|           | POST   | `/api/itens`                  | Cria                                                                      | 201                 | Associação                                |
|           | PATCH  | `/api/itens/{id}`             | Altera                                                                    | 200                 | Associação                                |
|           | DELETE | `/api/itens/{id}`             | Apaga (se nunca pedido)                                                   | 204                 | Associação                                |
| Saúde     | GET    | `/api/health`                 | API e banco no ar                                                         | 200 (503 sem banco) | Público                                   |

## Filtros por recurso

| Recurso           | Parâmetros                                                                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/pedidos`    | `status`, `categoriaId`, `tipo` (`material`, `servico`, `documento`), `autorId`, `q` (busca em título e descrição), `ordering` (`dataCriacao` ou `-dataCriacao`, padrão `-dataCriacao`) |
| `/api/categorias` | `tipo`, `q` (busca no nome)                                                                                                                                                             |
| `/api/itens`      | `q` (busca no nome)                                                                                                                                                                     |

## Tipos de pedido e regras de preenchimento

O tipo vem da **categoria** escolhida (`tipo` = `material`, `servico` ou `documento`).

| Campo                                                     |                  Material                  |                 Serviço de máquina                  |                      Declaração                      |
| --------------------------------------------------------- | :----------------------------------------: | :-------------------------------------------------: | :--------------------------------------------------: |
| `categoriaId`, `titulo`                                   |                obrigatório                 |                     obrigatório                     |                     obrigatório                      |
| `itens`                                                   | **1 ou mais**, com `itemId` e `quantidade` | **exatamente 1**, com `itemId`; quantidade opcional | **exatamente 1**, com `itemId` do tipo de declaração |
| `localizacao`                                             |                  opcional                  |                   **obrigatória**                   |                    não se aplica                     |
| `descricao` (em declaração, a finalidade), `dataDesejada` |                  opcional                  |                      opcional                       |                       opcional                       |

O cliente não envia `unidade` no pedido. Em materiais, a quantidade é interpretada na `unidadePadrao` do item no catálogo; em serviços, quando há quantidade, a API também usa a unidade padrão. Consulte `GET /api/itens` para ver essa unidade antes de informar a quantidade. A resposta do pedido inclui a unidade usada. Serviços podem omitir quantidade; declarações não têm quantidade nem unidade. Cada item pertence a uma categoria e não pode ser usado em pedido de outra categoria. O mesmo item não pode se repetir no mesmo pedido.

## Estados de status do pedido

| Valor         | Significado                                                     | Vale para           | Pode ir para                                           |
| ------------- | --------------------------------------------------------------- | ------------------- | ------------------------------------------------------ |
| `solicitado`  | Estado inicial, definido ao criar                               | todos               | `emAnalise`, `negado`, `cancelado`                     |
| `emAnalise`   | Associação avaliando                                            | todos               | `aprovado`\*, `encaminhado`\*\*, `negado`, `cancelado` |
| `aprovado`    | Associação aprovou; falta entregar o item ou emitir o documento | material, documento | `atendido`, `negado`                                   |
| `encaminhado` | Associação encaminhou à Prefeitura                              | serviço             | `atendido`, `negado`                                   |
| `atendido`    | Item entregue, serviço realizado ou declaração entregue         | todos               | (final)                                                |
| `negado`      | Não será atendido; exige `observacao`                           | todos               | (final)                                                |
| `cancelado`   | Cancelado pelo morador                                          | todos               | (final)                                                |

\* somente material ou documento · \*\* somente serviço. Transição inválida retorna `400`; o morador tentando qualquer status além de `cancelado` (ou cancelando pedido alheio) retorna `403`. Toda mudança gera um registro de histórico.

## Exemplos

### Listagem (`GET /api/pedidos?status=solicitado&tipo=material&pageSize=5`)

```json
{
  "count": 2,
  "page": 1,
  "pageSize": 5,
  "totalPages": 1,
  "results": [
    {
      "id": "00000000-0000-4000-8000-000000000010",
      "categoria": { "id": "00000000-0000-4000-8000-000000000001", "nome": "Sementes", "tipo": "material" },
      "titulo": "Sementes para o plantio de março",
      "descricao": null,
      "dataDesejada": "2026-12-15",
      "localizacao": null,
      "itens": [
        {
          "item": { "id": "00000000-0000-4000-8000-000000000002", "nome": "Semente de milho" },
          "quantidade": 20,
          "unidade": "kg"
        },
        {
          "item": { "id": "00000000-0000-4000-8000-000000000003", "nome": "Semente de feijão" },
          "quantidade": 10,
          "unidade": "kg"
        }
      ],
      "autor": { "id": 2, "nome": "Maria Silva" },
      "status": "solicitado",
      "dataCriacao": "2026-11-11T02:29:42.924Z",
      "dataAtualizacao": "2026-11-11T02:29:42.924Z"
    }
  ]
}
```

### Criar pedido de material (`POST /api/pedidos`, 201)

```json
{
  "categoriaId": "00000000-0000-4000-8000-000000000004",
  "titulo": "Adubo para a roça",
  "dataDesejada": "2026-12-01",
  "itens": [
    { "itemId": "00000000-0000-4000-8000-000000000005", "quantidade": 10 },
    { "itemId": "00000000-0000-4000-8000-000000000006", "quantidade": 5.5 }
  ]
}
```

### Criar pedido de serviço de máquina (201)

```json
{
  "categoriaId": "00000000-0000-4000-8000-000000000007",
  "titulo": "Rodagem do ramal de acesso",
  "descricao": "Trecho com buracos, da porteira até a casa de farinha.",
  "itens": [{ "itemId": "00000000-0000-4000-8000-000000000008" }],
  "localizacao": { "latitude": -8.124321, "longitude": -34.986543 }
}
```

### Criar pedido de declaração (201)

```json
{
  "categoriaId": "00000000-0000-4000-8000-000000000009",
  "titulo": "Declaração de morador",
  "descricao": "Para apresentar em banco.",
  "itens": [{ "itemId": "00000000-0000-4000-8000-00000000000a" }]
}
```

### Alterar o status (`PATCH /api/pedidos/{id}/status`, 200)

```json
{
  "status": "encaminhado",
  "observacao": "Ofício enviado à Prefeitura."
}
```

`observacao` é obrigatória quando o status é `negado`. O morador só pode enviar `{ "status": "cancelado" }` e só no próprio pedido. O responsável do histórico é o usuário da sessão.

### Histórico (`GET /api/pedidos/{id}/historico`)

```json
[
  {
    "id": 12,
    "statusAnterior": null,
    "statusNovo": "solicitado",
    "observacao": null,
    "responsavel": { "id": 2, "nome": "Maria Silva" },
    "data": "2026-11-11T02:29:42.924Z"
  },
  {
    "id": 14,
    "statusAnterior": "solicitado",
    "statusNovo": "emAnalise",
    "observacao": null,
    "responsavel": { "id": 1, "nome": "José Amaro" },
    "data": "2026-11-11T02:29:56.248Z"
  }
]
```

### Categoria (`POST /api/categorias`, 201) e item (`POST /api/itens`, 201)

```json
{ "nome": "Sementes", "tipo": "material" }
```

```json
{ "categoriaId": "00000000-0000-4000-8000-000000000001", "nome": "Semente de milho", "unidadePadrao": "kg" }
```

`categoriaId` é obrigatório ao criar um item. A resposta do item também inclui `categoriaId`. Se houver pedidos associados, não é possível transferi-lo para outra categoria.

## Exemplos de erro

### Validação: 400

```json
{
  "titulo": ["Este campo é obrigatório."],
  "itens.0.quantidade": ["Deve ser maior que zero."],
  "admin": ["Campo não permitido."]
}
```

### Regra do tipo de pedido: 400

```json
{ "itens": ["Informe ao menos um item para pedidos de material."] }
```

```json
{ "localizacao": ["Informe a localização para pedidos de serviço de máquina."] }
```

```json
{ "itens": ["Item(ns) não pertencem à categoria selecionada: 00000000-0000-4000-8000-000000000005."] }
```

### Transição inválida ou motivo ausente: 400

```json
{ "status": ["Não é possível mudar de \"atendido\" para \"emAnalise\"."] }
```

```json
{ "observacao": ["Informe o motivo ao negar um pedido."] }
```

### Não autenticado: 401

```json
{ "detail": "Faça login para continuar." }
```

### Sem permissão: 403

```json
{ "detail": "Você não tem permissão para realizar esta operação." }
```

### Não encontrado: 404

```json
{ "detail": "Pedido não encontrado." }
```

### Conflito: 409

```json
{
  "detail": "O pedido só pode ser alterado ou apagado enquanto estiver \"solicitado\"."
}
```

```json
{ "detail": "Não é possível apagar uma categoria que já tem pedidos." }
```

```json
{ "detail": "Não é possível apagar uma categoria que ainda tem itens de catálogo." }
```

```json
{ "detail": "Já existe um item com esse nome." }
```

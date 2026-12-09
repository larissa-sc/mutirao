# Modelo de dados do Mutirão

Este documento registra o modelo de domínio implementado nas entidades TypeORM.
Ele cobre as histórias Must do [backlog](backlog.md), as relações, as decisões
de exclusão e as regras de integridade. O detalhamento das regras de negócio
está em [dominio.md](dominio.md).

> **Estado das migrações:** a migração de conversão está criada, mas ainda não
> foi executada. Ela preserva registros e referências, atribui itens legados
> sem categoria à categoria `Outros` (material) e aborta se detectar conflitos
> de categoria nos pedidos existentes. Não habilite `synchronize` para
> contornar a migração. Os timestamps antigos são interpretados no fuso da
> sessão PostgreSQL; o rollback recusa continuar se houver itens, pois o modelo
> anterior não tem onde preservar suas categorias.

## Entidades e histórias Must

| História                            | Entidades que dão suporte                                             | Responsabilidade no domínio                                                             |
| ----------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| US01 — criar conta e entrar         | `Usuario`                                                             | Identidade, papel, e-mail e vínculo com o provedor de autenticação.                     |
| US02 — fazer pedido                 | `Pedido`, `Categoria`, `Item`, `PedidoItem`, `Localizacao`, `Usuario` | Registrar o solicitante, o tipo, os itens/quantidades e a localização quando aplicável. |
| US03 — consultar e cancelar         | `Pedido`, `HistoricoStatus`, `Usuario`                                | Consultar o estado e o histórico; preservar quem solicitou e quem alterou.              |
| US04 — organizar pedidos            | `Pedido`, `Categoria`, `Item`, `PedidoItem`, `Usuario`                | Filtrar e consultar pedidos com contexto de catálogo e autoria.                         |
| US05 — responder e atualizar status | `Pedido`, `HistoricoStatus`, `Usuario`                                | Aplicar transições e manter registro de responsável, data e observação.                 |

O modelo tem sete entidades. `PedidoItem` é a entidade associativa entre
`Pedido` e `Item`: a relação N-N possui quantidade e unidade, portanto não é
uma junção sem atributos.

## Diagrama ER

```mermaid
erDiagram
    USUARIO ||--o{ PEDIDO : solicita
    USUARIO ||--o{ HISTORICO_STATUS : responde
    CATEGORIA ||--o{ PEDIDO : classifica
    CATEGORIA ||--o{ ITEM : cataloga
    PEDIDO ||--o{ PEDIDO_ITEM : contem
    ITEM ||--o{ PEDIDO_ITEM : solicitado_em
    PEDIDO ||--o{ HISTORICO_STATUS : registra
    PEDIDO |o--o| LOCALIZACAO : situa

    USUARIO {
        int id PK
        string senhaHash
        string nome
        string email UK
        enum papel
        timestamptz dataCriacao
    }
    CATEGORIA {
        uuid id PK
        string nome UK
        enum tipo
    }
    ITEM {
        uuid id PK
        uuid categoriaId FK
        string nome UK
        string unidadePadrao
    }
    PEDIDO {
        uuid id PK
        uuid categoriaId FK
        int autorId FK
        int localizacaoId FK,UK
        string titulo
        text descricao "opcional"
        date dataDesejada "opcional"
        enum status
        timestamptz dataCriacao
        timestamptz dataAtualizacao
    }
    PEDIDO_ITEM {
        int id PK
        uuid pedidoId FK
        uuid itemId FK
        numeric quantidade "opcional"
        string unidade "opcional"
    }
    LOCALIZACAO {
        int id PK
        double latitude
        double longitude
    }
    HISTORICO_STATUS {
        int id PK
        uuid pedidoId FK
        int responsavelId FK
        enum statusAnterior "opcional"
        enum statusNovo
        text observacao "opcional"
        timestamptz data
    }
```

`Pedido` pode ter zero ou uma localização. As regras de preenchimento exigem
localização para serviço de máquina; ela é opcional para material e não se
aplica a declaração. Os pedidos de material exigem um ou mais itens; serviço
e declaração exigem exatamente um. Essas cardinalidades mínimas são validadas
pela aplicação, não pelo diagrama relacional.

## Antes × depois

“Antes” compara com o modelo do último commit; “depois” descreve as entidades
atuais, ainda sem migração correspondente.

| Aspecto                  | Antes                                                                                           | Depois                                                                                                                                         | Motivo da decisão                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Catálogo de itens        | `Item` existia sem referência a `Categoria`.                                                    | Cada item tem `categoriaId` obrigatório; uma categoria cataloga vários itens.                                                                  | Evita item sem classificação e permite validar que o pedido usa itens da mesma categoria.                   |
| Itens por tipo de pedido | Todos os tipos já exigiam item, mas não havia vínculo entre o catálogo e a categoria do pedido. | Mantém a regra: material aceita uma ou mais linhas; serviço e declaração exigem uma linha; item e pedido precisam pertencer à mesma categoria. | Identifica o que será fornecido, executado ou emitido e impede seleção de item incompatível.                |
| Relação Pedido–Item      | Já era N-N por `PedidoItem`, com quantidade e unidade e chaves inteiras.                        | Continua como entidade associativa; `pedidoId` e `itemId` usam UUID junto com seus recursos.                                                   | Preserva os dados próprios da linha e mantém chaves de tipos compatíveis.                                   |
| IDs usados em rotas      | Categoria, item e pedido usavam inteiros sequenciais.                                           | Esses três recursos usam UUID; IDs internos de usuário, localização, linha e histórico continuam inteiros.                                     | Alinha a chave persistida ao identificador exposto pela API sem alterar desnecessariamente chaves internas. |
| Datas de eventos         | Criação/alteração/histórico eram timestamps sem fuso explícito.                                 | Instantes usam `timestamptz`; `dataDesejada` permanece `date`.                                                                                 | Instantes devem ser inequívocos entre fusos; a data desejada é uma data civil, não um instante.             |

Na conversão, os itens conhecidos do seed são associados às categorias pelo
nome; itens em pedidos de uma única categoria podem herdar essa categoria.
Itens sem uso ou sem mapeamento vão para `Outros` (material), conforme decisão
da equipe. Se um item tiver pedidos em categorias diferentes — ou um item
conhecido contradisser sua categoria de uso — a migração falha antes de trocar
as chaves, para evitar uma classificação silenciosamente incorreta.

## Colunas e nulabilidade

`NOT NULL` significa que a propriedade TypeScript é não anulável. `NULL`
corresponde a `T | null` e à coluna anulável. Datas de evento são instantes
com fuso; `dataDesejada` é uma data civil.

| Entidade          | Coluna            | Tipo no PostgreSQL | Nulabilidade / tipo TS          | Regra                                                                |
| ----------------- | ----------------- | ------------------ | ------------------------------- | -------------------------------------------------------------------- |
| `Usuario`         | `id`              | `serial`           | `NOT NULL` / `number`           | Chave interna gerada.                                                |
| `Usuario`         | `senhaHash`       | `varchar(255)`     | `NOT NULL` / `string`           | Hash Argon2id da senha; `select: false`, nunca sai em consulta comum. |
| `Usuario`         | `nome`            | `varchar(120)`     | `NOT NULL` / `string`           | Nome para identificar o autor/responsável.                           |
| `Usuario`         | `email`           | `varchar(255)`     | `NOT NULL` / `string`           | Obrigatório e único para a conta.                                    |
| `Usuario`         | `papel`           | `simple-enum`      | `NOT NULL` / `PapelUsuario`     | Papel necessário às permissões; padrão `morador`.                    |
| `Usuario`         | `dataCriacao`     | `timestamptz`      | `NOT NULL` / `Date`             | Instante gerado pelo banco.                                          |
| `Categoria`       | `id`              | `uuid`             | `NOT NULL` / `string`           | Identificador exposto em rota.                                       |
| `Categoria`       | `nome`            | `varchar(80)`      | `NOT NULL` / `string`           | Nome obrigatório e único no catálogo.                                |
| `Categoria`       | `tipo`            | `simple-enum`      | `NOT NULL` / `TipoCategoria`    | Define as regras de preenchimento do pedido.                         |
| `Item`            | `id`              | `uuid`             | `NOT NULL` / `string`           | Identificador exposto em rota.                                       |
| `Item`            | `categoriaId`     | `uuid`             | `NOT NULL` / `string`           | Todo item pertence a uma categoria.                                  |
| `Item`            | `nome`            | `varchar(120)`     | `NOT NULL` / `string`           | Nome único do catálogo.                                              |
| `Item`            | `unidadePadrao`   | `varchar(30)`      | `NOT NULL` / `string`           | Unidade sugerida para pedidos de material/serviço.                   |
| `Pedido`          | `id`              | `uuid`             | `NOT NULL` / `string`           | Identificador exposto em rota.                                       |
| `Pedido`          | `categoriaId`     | `uuid`             | `NOT NULL` / `string`           | Categoria obrigatória do pedido.                                     |
| `Pedido`          | `titulo`          | `varchar(120)`     | `NOT NULL` / `string`           | Resumo necessário para identificar a solicitação.                    |
| `Pedido`          | `descricao`       | `text`             | `NULL` / `string \| null`       | Detalhes/finalidade, quando necessários.                             |
| `Pedido`          | `dataDesejada`    | `date`             | `NULL` / `string \| null`       | Data civil opcional, sem conversão para instante.                    |
| `Pedido`          | `localizacaoId`   | `int`              | `NULL` / `number \| null`       | Só se aplica quando há localização.                                  |
| `Pedido`          | `autorId`         | `int`              | `NOT NULL` / `number`           | O autor é necessário para prestação de contas.                       |
| `Pedido`          | `status`          | `simple-enum`      | `NOT NULL` / `StatusPedido`     | Estado obrigatório; padrão `solicitado`.                             |
| `Pedido`          | `dataCriacao`     | `timestamptz`      | `NOT NULL` / `Date`             | Instante de criação gerado pelo banco.                               |
| `Pedido`          | `dataAtualizacao` | `timestamptz`      | `NOT NULL` / `Date`             | Instante da última alteração gerado pelo banco.                      |
| `Localizacao`     | `id`              | `serial`           | `NOT NULL` / `number`           | Chave interna gerada.                                                |
| `Localizacao`     | `latitude`        | `double precision` | `NOT NULL` / `number`           | Coordenada com limite validado por `CHECK`.                          |
| `Localizacao`     | `longitude`       | `double precision` | `NOT NULL` / `number`           | Coordenada com limite validado por `CHECK`.                          |
| `PedidoItem`      | `id`              | `serial`           | `NOT NULL` / `number`           | Chave interna da linha associativa.                                  |
| `PedidoItem`      | `pedidoId`        | `uuid`             | `NOT NULL` / `string`           | Pedido ao qual a linha pertence.                                     |
| `PedidoItem`      | `itemId`          | `uuid`             | `NOT NULL` / `string`           | Item de catálogo solicitado.                                         |
| `PedidoItem`      | `quantidade`      | `numeric(12,2)`    | `NULL` / `number \| null`       | Obrigatória em material; opcional em serviço; ausente em declaração. |
| `PedidoItem`      | `unidade`         | `varchar(30)`      | `NULL` / `string \| null`       | Opcional em serviço e não aplicável a declaração.                    |
| `HistoricoStatus` | `id`              | `serial`           | `NOT NULL` / `number`           | Chave interna gerada.                                                |
| `HistoricoStatus` | `pedidoId`        | `uuid`             | `NOT NULL` / `string`           | Pedido cujo histórico é registrado.                                  |
| `HistoricoStatus` | `statusAnterior`  | `simple-enum`      | `NULL` / `StatusPedido \| null` | Nulo somente no registro inicial.                                    |
| `HistoricoStatus` | `statusNovo`      | `simple-enum`      | `NOT NULL` / `StatusPedido`     | Estado que passou a vigorar.                                         |
| `HistoricoStatus` | `observacao`      | `text`             | `NULL` / `string \| null`       | Motivo/nota; exigido pela regra da aplicação ao negar.               |
| `HistoricoStatus` | `responsavelId`   | `int`              | `NOT NULL` / `number`           | Responsável pela mudança.                                            |
| `HistoricoStatus` | `data`            | `timestamptz`      | `NOT NULL` / `Date`             | Instante gerado pelo banco.                                          |

Os enums são declarados como `simple-enum` no TypeORM: armazenam os valores
textuais do domínio. `dataDesejada` não recebe fuso porque representa apenas
um dia de calendário.

## Chaves estrangeiras e `onDelete`

| Relação / chave estrangeira                    | Cardinalidade | `onDelete` | Justificativa de negócio                                                                         |
| ---------------------------------------------- | ------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| `Item.categoriaId` → `Categoria.id`            | N:1           | `RESTRICT` | Apagar a categoria deixaria itens ativos sem classificação e significado no catálogo.            |
| `Pedido.categoriaId` → `Categoria.id`          | N:1           | `RESTRICT` | A Associação precisa preservar o tipo/categoria que contextualiza pedidos já registrados.        |
| `Pedido.autorId` → `Usuario.id`                | N:1           | `RESTRICT` | Remover o autor apagaria a atribuição de responsabilidade pelo pedido.                           |
| `Pedido.localizacaoId` → `Localizacao.id`      | 1:0..1        | `SET NULL` | Se a localização for removida, o pedido e seu histórico continuam úteis sem a coordenada.        |
| `PedidoItem.pedidoId` → `Pedido.id`            | N:1           | `CASCADE`  | Uma linha de itens não tem significado sem o pedido a que pertence.                              |
| `PedidoItem.itemId` → `Item.id`                | N:1           | `RESTRICT` | Não apagar do catálogo um item citado em pedidos; isso preserva a interpretação do registro.     |
| `HistoricoStatus.pedidoId` → `Pedido.id`       | N:1           | `CASCADE`  | O histórico descreve o pedido; pedidos só podem ser removidos enquanto ainda estão `solicitado`. |
| `HistoricoStatus.responsavelId` → `Usuario.id` | N:1           | `RESTRICT` | A Associação precisa manter a autoria das mudanças de status para auditoria.                     |

## Restrições de integridade

| Restrição no banco                                    | Regra que protege                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `UNIQUE (usuarios.email)` (já existente acima) e tabela `sessoes` | Sessões de login guardadas no banco (`sid`, `sess`, `expire`), criada por migração. |
| `UNIQUE (usuarios.email)`                             | Um e-mail identifica uma única conta.                                               |
| `UNIQUE (categorias.nome)`                            | Não duplicar categorias com o mesmo nome.                                           |
| `UNIQUE (itens.nome)`                                 | Não duplicar itens no catálogo.                                                     |
| `UNIQUE (pedido_itens.pedidoId, pedido_itens.itemId)` | O mesmo item só aparece uma vez em cada pedido.                                     |
| `UNIQUE (pedidos.localizacaoId)`                      | Uma localização não pode ser compartilhada por pedidos distintos (relação 1:1).     |
| `CHECK (quantidade IS NULL OR quantidade > 0)`        | Quantidade informada deve ser positiva; `NULL` é permitido para serviço/declaração. |
| `CHECK (latitude BETWEEN -90 AND 90)`                 | Latitude precisa estar no intervalo geográfico válido.                              |
| `CHECK (longitude BETWEEN -180 AND 180)`              | Longitude precisa estar no intervalo geográfico válido.                             |

As regras de quantidade por tipo (material obrigatório, serviço opcional,
declaração não aplicável), a correspondência entre categoria e item e as
transições de status são verificadas pela aplicação além das restrições acima.

## Verificação

### Migrações em banco vazio

Em PostgreSQL 16 temporário, sem tabelas e sem dados, a sequência exibiu:

```text
2 migrations are new migrations must be executed.
Migration Inicial1794353055390 has been executed successfully.
Migration ModeloDominioUuidTimestamptz1796167147591 has been executed successfully.
query: COMMIT
```

O banco final contém as sete entidades e a tabela de controle `migrations`.
Também foram confirmados `uuid` em `pedidos.id`, `pedidos.categoriaId`,
`itens.id` e `itens.categoriaId`, além de `timestamp with time zone` em
`pedidos.dataCriacao`, `pedidos.dataAtualizacao` e `usuarios.dataCriacao`.

### Reversão da última migração

Na reversão, a migração restaurou os IDs inteiros da migração inicial e
retornou os timestamps para `timestamp`, sem erro:

```text
ModeloDominioUuidTimestamptz1796167147591 is the last executed migration.
Now reverting it...
Migration ModeloDominioUuidTimestamptz1796167147591 has been reverted successfully.
query: COMMIT
```

Como o esquema antigo exigia `quantidade` e `unidade` em toda linha,
`migration.down()` converte valores nulos em `1` e na `unidadePadrao` do item
para não violar o esquema anterior. Essa normalização é registrada e limitada
à reversão; o caminho normal mantém quantidade/unidade opcionais.

Depois do revert, a migração foi reaplicada e manteve os dados existentes:
4 pedidos, 9 itens e 5 linhas de `pedido_itens`. Em seguida o banco voltou a
conter UUID nas chaves esperadas.

### Seed e relações

O comando `npm run seed -w backend` criou dados exercitando todos os tipos de
pedido e todas as relações:

```text
usuarios            3
categorias          7
itens               9
pedidos             4
pedido_itens        5
historico_status    11
localizacoes        1
```

O seed cobre materiais, serviço de máquina e declaração; usuário autor,
responsável pelo status, categoria, item, localização opcional e histórico
estão representados. A relação N-N é exercitada por `pedido_itens`.

### Listagem paginada sem N+1

Com `TYPEORM_LOGGING=true`, esta requisição foi registrada:

```bash
curl -s "http://localhost:3000/api/pedidos?page=1&pageSize=5"
```

A listagem disparou **duas consultas SQL** para obter e montar a página:

1. `SELECT DISTINCT ...` com joins e `LIMIT/OFFSET` para identificar os pedidos
   da página;
2. `SELECT ... FROM pedidos ...` com os mesmos joins para carregar categoria,
   autor, localização e itens.

Não houve uma consulta adicional por pedido para resolver suas relações.

### Violação de restrição

O banco rejeitou uma duplicata real em `categorias.nome`:

```sql
INSERT INTO categorias (nome,tipo) VALUES ('Sementes','material');
```

```text
ERROR: duplicate key value violates unique constraint
"UQ_de8a2d8979f7820616e31dc1e15"
DETAIL: Key (nome)=(Sementes) already exists.
```

A API respondeu como conflito sem expor erro SQL:

```bash
curl -s -w "\nHTTP %{http_code}\n" \
  -X POST http://localhost:3000/api/categorias \
  -H "Content-Type: application/json" \
  -d '{"nome":"Sementes","tipo":"material"}'
```

```text
{"detail":"Já existe uma categoria com esse nome."}
HTTP 409
```

Também foi provada a proteção `RESTRICT` no PostgreSQL: apagar `Sementes`
com itens associados foi recusada pela chave estrangeira de `itens`. A API
retornou `409` com a mensagem "Não é possível apagar uma categoria que ainda
tem itens de catálogo." Os testes e2e terminaram com 8 testes aprovados no
banco migrado.

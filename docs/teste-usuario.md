# Teste com usuário

API testada em produção: https://mutirao-api.onrender.com/api/docs (Swagger).

## 1. Rodada técnica prévia

Feita antes do teste com a pessoa de fora, para garantir que as 3 tarefas eram possíveis.

| Tarefa                                  | Resultado                                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| Cadastrar um morador e entrar           | 201 no cadastro (papel `morador`, sem senha nem hash na resposta); `GET /api/auth/eu` 200 |
| Criar um pedido de material com 2 itens | 201, status `solicitado`                                                                  |
| Consultar o pedido e o histórico        | 200; histórico com 1 linha (`null → solicitado`)                                          |
| Cancelar o próprio pedido               | 200, status `cancelado`; histórico com 2 linhas                                           |

Problema achado e resolvido: o catálogo de produção estava **sem nenhum item**, então nenhum pedido podia ser criado. Foram cadastradas 6 categorias (Sementes, Adubo, Ferramentas, Serviço de trator, Serviço de patrol, Declaração) e 10 itens pela conta da Associação, e uma categoria de teste antiga foi apagada.

Conferências de segurança na mesma rodada: sem login `GET /api/pedidos` dá 401; morador criando categoria dá 403; morador mudando o status para `emAnalise` no próprio pedido dá 403; outro morador cancelando o pedido alheio dá 404 (a API não revela que o pedido existe); cancelar um pedido já cancelado dá 400 com `Não é possível mudar de "cancelado" para "cancelado".`

## 2. Simulação de morador iniciante (feita com IA, sem dados pessoais)

Perfil simulado (fictício): morador que nunca viu a API, entra pelo Swagger e executa as rotas com o que vem preenchido em "Try it out". Contas de teste usadas: `teste-...@mutirao.local`.

| #   | Tarefa                               | O que deu errado                                                                                                                                                                | O que mudou                                                                                                                 |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | Criar conta e entrar                 | No cadastro e no login, o campo `senha` vinha com o texto `string`: no cadastro isso é recusado (a senha exige letras e números), e quem não lê a descrição não entende por quê | `senha` passou a ter exemplo válido (`Mutirao2026`) no cadastro e no login                                                  |
| 2   | Fazer um pedido de sementes          | `categoriaId` e `itemId` vinham com ids de exemplo inventados (`00000000-...`); ao executar, a API responde "Categoria não encontrada." e nada diz de onde pegar o id certo     | A descrição dos dois campos agora diz: copie o id de `GET /api/categorias` e de `GET /api/itens` (o exemplo é só um modelo) |
| 3   | Ver o pedido, o histórico e cancelar | Sem problema encontrado                                                                                                                                                         | —                                                                                                                           |

Correção coberta por teste: `backend/test/documentacao.e2e-spec.ts` (3 testes).

## 3. Teste com pessoa de fora da equipe

**Perfil:** Usuário de 28 anos com familiaridade com tecnologia que nunca teve acesso a API
**Como foi aplicado:** a pessoa usou o Swagger (`/api/docs`) sozinha; a integrante só observou e anotou, sem ajudar.

| #   | Tarefa dada                                   | Conseguiu? | O que deu errado                                                                                                | O que vai mudar                                                                                             |
| --- | --------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | Criar uma conta e entrar                      | Sim        | Nenhum erro encontrado                                                                                          | Não haverá mudança                                                                                          |
| 2   | Fazer um pedido de sementes (2 itens)         | Sim        | O pedido aceitava uma unidade diferente da cadastrada no item, por exemplo, litro para um item cadastrado em kg | A unidade agora vem do catálogo; a pessoa informa a quantidade usando a unidade exibida em `GET /api/itens` |
| 3   | Ver o pedido, o histórico e cancelar o pedido | Sim        | Nenhum erro encontrado                                                                                          | Não haverá mudança                                                                                          |

## 4. Correções feitas no código

Problema da seção 2 (exemplos do Swagger que levavam o iniciante ao erro): corrigido em `backend/src/auth/auth.dto.ts` (exemplo de senha), `backend/src/pedidos/pedido.dto.ts` (descrição de `categoriaId` e `itemId`) e `backend/openapi.json` (contrato regenerado). Teste: `backend/test/documentacao.e2e-spec.ts`.

Problema da seção 3 (unidade diferente da cadastrada no catálogo): a API não aceita mais `unidade` no corpo do pedido e preenche esse valor a partir de `unidadePadrao`; a descrição de `quantidade` informa que a quantidade deve usar a unidade do item. Coberto por testes e2e e de documentação.

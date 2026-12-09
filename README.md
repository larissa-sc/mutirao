# Mutirão

[![CI](https://github.com/larissa-sc/mutirao/actions/workflows/ci.yml/badge.svg)](https://github.com/larissa-sc/mutirao/actions/workflows/ci.yml)

Sistema web para a Associação dos Moradores e Agricultores Familiares da Vila Nova de Cana Brava. Moradores e agricultores fazem pedidos de material (sementes, adubo, ferramentas) , de serviço de máquina (trator e patrol) e de declarações (morador, convivência), e a Associação os analisa, aprova ou encaminha à Prefeitura, registrando o andamento de cada um.
Um projeto desenvolvido na disciplina DPW.

## Equipe:

Larissa Cavalcante
Marcos Gomes

## Como rodar

Requisitos: Node 24 (npm 11) e Docker.

```bash
docker compose up -d                  # PostgreSQL 16 (porta 5433)
cp backend/.env.example backend/.env  # depois preencha SESSION_SECRET e SEED_SENHA (ver abaixo)
npm install                           # na raiz do repositório
npm run migration:run -w backend      # cria as tabelas num banco vazio
npm run seed -w backend               # dados de exemplo
npm run dev:api                       # http://localhost:3000
```

No `backend/.env`, `SESSION_SECRET` (32+ caracteres aleatórios, ex.:
`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`)
é obrigatório para a API subir, e `SEED_SENHA` (8+ caracteres) é a senha dos
usuários de exemplo criados pelo seed (`jose.amaro@exemplo.local` é da
Associação; `maria.silva@exemplo.local` e `joao.santos@exemplo.local` são
moradores). Nenhuma senha fica no código. A autenticação é por sessão com
cookie; veja [decisões técnicas](docs/decisoes-tecnicas.md).

Para desfazer somente a última migração:

```bash
npm run migration:revert -w backend
```

Nunca use `synchronize: true` para criar ou alterar tabelas. Mantenha
`synchronize: false` e revise o SQL gerado antes de aplicar uma migração.

Para medir as consultas da listagem de pedidos, copie a variável
`TYPEORM_LOGGING=true` no `backend/.env` antes de subir a API. O log SQL
mostra um único `SELECT` de contagem e um `SELECT` com os joins do recurso
principal; não há consultas por pedido para montar categoria, autor,
localização ou itens.

Com a API no ar:

- **Swagger:** http://localhost:3000/api/docs (schema em `/api/openapi.json`)
- **Saúde:** http://localhost:3000/api/health

Testes (os e2e exigem o banco no ar e migrado):

```bash
npm run test -w backend
npm run test:e2e -w backend
```

Detalhes do modelo de dados e das migrações em [`backend/ENTIDADES.md`](backend/ENTIDADES.md).

## Documentação

| Documento                                                | Conteúdo                                                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Canvas](docs/canvas.md)                                 | Problema, solução, escopo e riscos                                          |
| [MVP](docs/MVP.md)                                       | Escopo e critérios de sucesso                                               |
| [Personas e cenários](docs/personas-e-cenarios.md)       | Perfis de uso e cenário principal                                           |
| [Backlog e plano de trabalho](docs/backlog.md)           | Histórias, estimativas, responsáveis e critérios de aceite                  |
| [Domínio](docs/dominio.md)                               | Entidades, relações e regras                                                |
| [Modelo de dados e verificação](docs/modelo-de-dados.md) | Modelo ER, migrações, seed, consultas e restrições                          |
| [Contrato da API](docs/contrato-api.md)                  | Rotas, permissões, status e formatos                                        |
| [Guia de teste (curls)](docs/curls.md)                   | Como subir, rodar os testes e testar a API na mão, com o roteiro da Etapa 2 |
| [Decisões técnicas](docs/decisoes-tecnicas.md)           | Login por sessão (ADR-01), papéis e autorização por dono                    |
| [Deploy](docs/deploy.md)                                 | Render, variáveis, primeiro usuário da Associação, backup e restauração     |
| [Acordo de equipe](docs/acordo-de-equipe.md)             | Responsabilidades, revisão e Definition of Done                             |
| [Cronograma](docs/cronograma.md)                         | Entregas, prazos e plano B                                                  |
| [Metas](docs/metas.md)                                   | Como as metas serão medidas                                                 |
| [Atas](docs/atas)                                        | Registros das reuniões                                                      |

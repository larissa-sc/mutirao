import { type INestApplication, ValidationPipe } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';
import helmet from 'helmet';
import { NOME_DO_COOKIE } from './auth/auth.controller.js';
import { PoolDeSessao } from './auth/pool-de-sessao.js';
import {
  erroDeValidacao,
  FiltroDeExcecoes,
} from './common/filtro-de-excecoes.js';

const OITO_HORAS_EM_MS = 8 * 60 * 60 * 1000;

// Configuração comum da aplicação: usada pelo main.ts e pelos testes e2e,
// para os dois enxergarem a mesma API.
export function configurarApp(app: INestApplication): void {
  const producao = process.env.NODE_ENV === 'production';

  // O segredo só vem do ambiente: nenhum valor padrão no código.
  const segredo = process.env.SESSION_SECRET;
  if (!segredo || segredo.length < 32) {
    throw new Error(
      'Defina SESSION_SECRET com pelo menos 32 caracteres (veja backend/.env.example).',
    );
  }

  // Atrás do proxy HTTPS da plataforma de deploy, o Express precisa confiar
  // nele para saber que a conexão é segura (cookie Secure) e o IP do cliente.
  if (producao || process.env.TRUST_PROXY === 'true') {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }

  // Cabeçalhos de segurança (CSP, HSTS, X-Content-Type-Options...).
  app.use(helmet());

  // CORS explícito: só as origens listadas em CORS_ORIGINS (separadas por
  // vírgula). Sem a variável, nenhuma origem externa é aceita.
  const origens = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origem) => origem.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origens.length > 0 ? origens : false,
    credentials: true,
  });

  // Sessão em cookie HttpOnly (JavaScript da página não lê), SameSite=Lax e
  // Secure em produção; as sessões ficam na tabela `sessoes` do PostgreSQL.
  const ArmazemPg = connectPgSimple(session);
  app.use(
    session({
      name: NOME_DO_COOKIE,
      secret: segredo,
      resave: false,
      saveUninitialized: false,
      store: new ArmazemPg({
        pool: app.get(PoolDeSessao).pool,
        tableName: 'sessoes',
        createTableIfMissing: false, // a tabela nasce por migração
      }),
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: producao,
        maxAge: OITO_HORAS_EM_MS,
      },
    }),
  );

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new FiltroDeExcecoes());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // remove campo não declarado (mass assignment)
      forbidNonWhitelisted: true, // e responde 400 em vez de ignorar
      transform: true, // converte para a classe do DTO
      exceptionFactory: erroDeValidacao, // { campo: ["mensagem"] }
    }),
  );
}

// O contrato (OpenAPI) gerado a partir do código. É o mesmo documento que o
// Swagger mostra em /api/docs e que o `npm run gerar:schema` grava em
// backend/openapi.json.
export function criarDocumento(app: INestApplication): OpenAPIObject {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Mutirão')
      .setDescription(
        [
          'Pedidos de material, serviço de máquina e declaração à Associação dos Moradores e Agricultores Familiares da Vila Nova de Cana Brava.',
          '',
          'Autenticação: sessão em cookie (`mutirao.sid`), criada em `POST /api/auth/login`. Toda rota exige login, exceto `/api/health`, `/api/auth/cadastro` e `/api/auth/login`.',
          '',
          'Formato dos erros: `400` (validação) devolve `{ "campo": ["mensagem"] }`; os demais (`401`, `403`, `404`, `409`, `429`, `503`) devolvem `{ "detail": "mensagem" }`.',
        ].join('\n'),
      )
      .setVersion('0.2.0')
      .addCookieAuth(NOME_DO_COOKIE)
      .build(),
  );
}

// Swagger em /api/docs e o schema em /api/openapi.json.
export function configurarDocumentacao(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, criarDocumento(app), {
    jsonDocumentUrl: 'api/openapi.json',
  });
}

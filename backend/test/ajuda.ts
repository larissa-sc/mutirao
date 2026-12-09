import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import {
  configurarApp,
  configurarDocumentacao,
} from '../src/configurar-app.js';
import { PapelUsuario } from '../src/usuarios/papel-usuario.enum.js';

export type Agente = ReturnType<typeof request.agent>;

// Sobe a aplicação como em produção (mesma configuração do main.ts), conectada
// ao PostgreSQL real. `limiteLogin` é o teto de tentativas de login/cadastro
// por minuto: alto nos testes comuns, baixo no teste do limite.
export async function criarApp(
  limiteLogin = '1000',
): Promise<INestApplication> {
  process.env.SESSION_SECRET ??=
    'segredo-de-teste-com-mais-de-trinta-e-dois-caracteres';
  process.env.LIMITE_TENTATIVAS_LOGIN = limiteLogin;
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = modulo.createNestApplication();
  configurarApp(app);
  configurarDocumentacao(app);
  await app.init();
  return app;
}

export interface Participante {
  id: number;
  email: string;
  senha: string;
  // Guarda o cookie de sessão: cada agente é "uma pessoa logada".
  agente: Agente;
}

export const SENHA_DE_TESTE = 'Senha-e2e-123';

// Cria uma conta de verdade pelo endpoint público de cadastro (que já entra no
// sistema). Para a Associação, o papel é promovido direto no banco, como na
// administração real (ninguém vira Associação pela API).
export async function criarParticipante(
  app: INestApplication,
  ds: DataSource,
  rotulo: string,
  papel: PapelUsuario = PapelUsuario.MORADOR,
): Promise<Participante> {
  const sufixo = Math.random().toString(36).slice(2, 6);
  const email = `${rotulo}-${Date.now().toString(36)}-${sufixo}@e2e.local`;
  const agente = request.agent(app.getHttpServer());
  const r = await agente
    .post('/api/auth/cadastro')
    .send({ nome: `E2E ${rotulo}`, email, senha: SENHA_DE_TESTE })
    .expect(201);
  if (papel !== PapelUsuario.MORADOR) {
    await ds.query('UPDATE usuarios SET papel = $1 WHERE id = $2', [
      papel,
      r.body.id,
    ]);
  }
  return { id: r.body.id, email, senha: SENHA_DE_TESTE, agente };
}

export interface Criados {
  pedidos: string[];
  itens: string[];
  categorias: string[];
  usuarios: number[];
}

export function novoRegistro(): Criados {
  return { pedidos: [], itens: [], categorias: [], usuarios: [] };
}

// Apaga o que o teste criou, na ordem que as chaves estrangeiras exigem.
export async function limpar(ds: DataSource, criados: Criados): Promise<void> {
  const usuarios = criados.usuarios;
  if (usuarios.length) {
    await ds.query('DELETE FROM pedidos WHERE "autorId" = ANY($1)', [usuarios]);
    await ds.query(
      'DELETE FROM historico_status WHERE "responsavelId" = ANY($1)',
      [usuarios],
    );
  }
  if (criados.pedidos.length) {
    await ds.query('DELETE FROM pedidos WHERE id = ANY($1::uuid[])', [
      criados.pedidos,
    ]);
  }
  if (criados.itens.length) {
    await ds.query('DELETE FROM itens WHERE id = ANY($1::uuid[])', [
      criados.itens,
    ]);
  }
  if (criados.categorias.length) {
    await ds.query('DELETE FROM categorias WHERE id = ANY($1::uuid[])', [
      criados.categorias,
    ]);
  }
  if (usuarios.length) {
    await ds.query(
      `DELETE FROM sessoes WHERE (sess->>'usuarioId')::int = ANY($1)`,
      [usuarios],
    );
    await ds.query('DELETE FROM usuarios WHERE id = ANY($1)', [usuarios]);
  }
}

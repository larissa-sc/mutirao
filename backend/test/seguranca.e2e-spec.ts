import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { PapelUsuario } from '../src/usuarios/papel-usuario.enum.js';
import {
  type Agente,
  criarApp,
  criarParticipante,
  limpar,
  novoRegistro,
  type Participante,
  SENHA_DE_TESTE,
} from './ajuda.js';

// Segurança da API contra o PostgreSQL real:
//   autenticação, matriz de acesso (papel × rota × método) e IDOR.
describe('Segurança (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const criados = novoRegistro();
  const sufixo = Date.now().toString(36);
  let contador = 0;
  const unico = (base: string) => `${base} ${sufixo} ${++contador}`;

  let dono: Participante; // morador autor dos pedidos
  let outro: Participante; // outro morador
  let associacao: Participante;
  let categoriaId: string; // categoria de material
  let itemId: string;

  const anonimo = () => request(app.getHttpServer()) as unknown as Agente;

  async function novaCategoria(): Promise<string> {
    const r = await associacao.agente
      .post('/api/categorias')
      .send({ nome: unico('Cat'), tipo: 'material' })
      .expect(201);
    criados.categorias.push(r.body.id);
    return r.body.id;
  }

  async function novoItem(): Promise<string> {
    const r = await associacao.agente
      .post('/api/itens')
      .send({ nome: unico('Item'), categoriaId, unidadePadrao: 'kg' })
      .expect(201);
    criados.itens.push(r.body.id);
    return r.body.id;
  }

  // Um pedido novo do `dono`, para cada teste mexer no seu.
  async function novoPedido(): Promise<string> {
    const r = await dono.agente
      .post('/api/pedidos')
      .send({
        categoriaId,
        titulo: unico('Pedido'),
        itens: [{ itemId, quantidade: 1 }],
      })
      .expect(201);
    criados.pedidos.push(r.body.id);
    return r.body.id;
  }

  beforeAll(async () => {
    app = await criarApp();
    ds = app.get(DataSource);
    dono = await criarParticipante(app, ds, 'dono');
    outro = await criarParticipante(app, ds, 'outro');
    associacao = await criarParticipante(
      app,
      ds,
      'associacao',
      PapelUsuario.ASSOCIACAO,
    );
    criados.usuarios.push(dono.id, outro.id, associacao.id);
    categoriaId = await novaCategoria();
    itemId = await novoItem();
  });

  afterAll(async () => {
    await limpar(ds, criados);
    await app.close();
  });

  describe('Autenticação', () => {
    it('cadastro cria um MORADOR, entra no sistema e nunca devolve senha nem hash', async () => {
      const email = `novo-${sufixo}@e2e.local`;
      const agente = request.agent(app.getHttpServer());
      const r = await agente
        .post('/api/auth/cadastro')
        .send({ nome: 'Novo', email, senha: SENHA_DE_TESTE })
        .expect(201);
      criados.usuarios.push(r.body.id);
      expect(r.body).toMatchObject({ email, papel: 'morador' });
      expect(JSON.stringify(r.body)).not.toMatch(/senha|hash|argon/i);
      // Já saiu logado.
      await agente.get('/api/auth/eu').expect(200);
    });

    it('ninguém vira Associação pelo cadastro: o papel enviado é recusado', async () => {
      const r = await anonimo()
        .post('/api/auth/cadastro')
        .send({
          nome: 'Espertinho',
          email: `espertinho-${sufixo}@e2e.local`,
          senha: SENHA_DE_TESTE,
          papel: 'associacao',
        })
        .expect(400);
      expect(r.body.papel).toEqual(['Campo não permitido.']);
    });

    it('e-mail repetido (mesmo com outra caixa) responde 409', async () => {
      await anonimo()
        .post('/api/auth/cadastro')
        .send({
          nome: 'Repetido',
          email: dono.email.toUpperCase(),
          senha: SENHA_DE_TESTE,
        })
        .expect(409);
    });

    it('senha fraca (curta ou sem número) responde 400', async () => {
      const base = { nome: 'Fraca', email: `fraca-${sufixo}@e2e.local` };
      await anonimo()
        .post('/api/auth/cadastro')
        .send({ ...base, senha: 'curta1' })
        .expect(400);
      await anonimo()
        .post('/api/auth/cadastro')
        .send({ ...base, senha: 'somenteletras' })
        .expect(400);
    });

    it('login certo entra; /auth/eu mostra quem é', async () => {
      const agente = request.agent(app.getHttpServer());
      await agente
        .post('/api/auth/login')
        .send({ email: dono.email, senha: dono.senha })
        .expect(200);
      const eu = await agente.get('/api/auth/eu').expect(200);
      expect(eu.body).toMatchObject({ id: dono.id, papel: 'morador' });
    });

    it('login errado e e-mail inexistente dão a MESMA resposta (não revela quem tem conta)', async () => {
      const senhaErrada = await anonimo()
        .post('/api/auth/login')
        .send({ email: dono.email, senha: 'errada-123' })
        .expect(401);
      const emailInexistente = await anonimo()
        .post('/api/auth/login')
        .send({ email: `ninguem-${sufixo}@e2e.local`, senha: 'errada-123' })
        .expect(401);
      expect(senhaErrada.body).toEqual(emailInexistente.body);
      expect(senhaErrada.body.detail).toBe('E-mail ou senha incorretos.');
    });

    it('o cookie de sessão é HttpOnly e SameSite=Lax', async () => {
      const r = await anonimo()
        .post('/api/auth/login')
        .send({ email: dono.email, senha: dono.senha })
        .expect(200);
      const cookie = String(r.headers['set-cookie']);
      expect(cookie).toContain('mutirao.sid=');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    });

    it('cada login gera um id de sessão novo (sem fixação de sessão)', async () => {
      const agente = request.agent(app.getHttpServer());
      const sid = (r: { headers: Record<string, unknown> }) =>
        /mutirao\.sid=([^;]+)/.exec(String(r.headers['set-cookie']))?.[1];
      const primeiro = await agente
        .post('/api/auth/login')
        .send({ email: dono.email, senha: dono.senha })
        .expect(200);
      const segundo = await agente
        .post('/api/auth/login')
        .send({ email: dono.email, senha: dono.senha })
        .expect(200);
      expect(sid(primeiro)).toBeDefined();
      expect(sid(segundo)).toBeDefined();
      expect(sid(segundo)).not.toBe(sid(primeiro));
    });

    it('logout encerra a sessão: o mesmo cookie deixa de valer', async () => {
      const login = await anonimo()
        .post('/api/auth/login')
        .send({ email: dono.email, senha: dono.senha })
        .expect(200);
      const cookie = String(login.headers['set-cookie']).split(';')[0];
      await anonimo().get('/api/auth/eu').set('Cookie', cookie).expect(200);
      await anonimo()
        .post('/api/auth/logout')
        .set('Cookie', cookie)
        .expect(204);
      // Reusar o cookie antigo (roubado, por exemplo) não funciona mais.
      await anonimo().get('/api/auth/eu').set('Cookie', cookie).expect(401);
    });

    it('um cookie inventado não autentica', async () => {
      await anonimo()
        .get('/api/auth/eu')
        .set('Cookie', 'mutirao.sid=s%3Ainventado.assinatura-falsa')
        .expect(401);
    });

    it('o Helmet põe cabeçalhos de segurança e esconde o X-Powered-By', async () => {
      const r = await anonimo().get('/api/health').expect(200);
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['x-powered-by']).toBeUndefined();
      expect(r.headers['content-security-policy']).toBeDefined();
    });

    it('sem CORS_ORIGINS, nenhuma origem externa recebe permissão de CORS', async () => {
      const r = await anonimo()
        .get('/api/health')
        .set('Origin', 'https://site-qualquer.example')
        .expect(200);
      expect(r.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  // Cada linha é uma rota; cada coluna, quem chama. O número é o status que a
  // API deve devolver. Autorização por papel E por dono: um morador só alcança o
  // que é dele (o de outro responde 404, como se não existisse), e só a
  // Associação mexe em categorias e itens.
  describe('Matriz de acesso (papel × rota × método)', () => {
    type Ator = 'anônimo' | 'dono' | 'outro' | 'associação';
    const atores = (): Record<Ator, Agente> => ({
      anônimo: anonimo(),
      dono: dono.agente,
      outro: outro.agente,
      associação: associacao.agente,
    });

    interface Linha {
      rota: string;
      esperado: Record<Ator, number>;
      chamar: (cliente: Agente, ator: Ator) => Promise<{ status: number }>;
    }

    const linhas: Linha[] = [
      {
        rota: 'GET /health (público)',
        esperado: { anônimo: 200, dono: 200, outro: 200, associação: 200 },
        chamar: (c) => c.get('/api/health'),
      },
      {
        rota: 'GET /auth/eu',
        esperado: { anônimo: 401, dono: 200, outro: 200, associação: 200 },
        chamar: (c) => c.get('/api/auth/eu'),
      },
      {
        rota: 'GET /categorias',
        esperado: { anônimo: 401, dono: 200, outro: 200, associação: 200 },
        chamar: (c) => c.get('/api/categorias'),
      },
      {
        rota: 'POST /categorias',
        esperado: { anônimo: 401, dono: 403, outro: 403, associação: 201 },
        chamar: async (c, ator) => {
          const r = await c
            .post('/api/categorias')
            .send({ nome: unico('Matriz'), tipo: 'material' });
          if (ator === 'associação') criados.categorias.push(r.body.id);
          return r;
        },
      },
      {
        rota: 'PATCH /categorias/:id',
        esperado: { anônimo: 401, dono: 403, outro: 403, associação: 200 },
        chamar: async (c) =>
          c
            .patch(`/api/categorias/${await novaCategoria()}`)
            .send({ nome: unico('Renomeada') }),
      },
      {
        rota: 'DELETE /categorias/:id',
        esperado: { anônimo: 401, dono: 403, outro: 403, associação: 204 },
        chamar: async (c) =>
          c.delete(`/api/categorias/${await novaCategoria()}`),
      },
      {
        rota: 'GET /itens',
        esperado: { anônimo: 401, dono: 200, outro: 200, associação: 200 },
        chamar: (c) => c.get('/api/itens'),
      },
      {
        rota: 'POST /itens',
        esperado: { anônimo: 401, dono: 403, outro: 403, associação: 201 },
        chamar: async (c, ator) => {
          const r = await c
            .post('/api/itens')
            .send({ nome: unico('Item'), categoriaId, unidadePadrao: 'kg' });
          if (ator === 'associação') criados.itens.push(r.body.id);
          return r;
        },
      },
      {
        rota: 'PATCH /itens/:id',
        esperado: { anônimo: 401, dono: 403, outro: 403, associação: 200 },
        chamar: async (c) =>
          c
            .patch(`/api/itens/${await novoItem()}`)
            .send({ nome: unico('Renomeado') }),
      },
      {
        rota: 'DELETE /itens/:id',
        esperado: { anônimo: 401, dono: 403, outro: 403, associação: 204 },
        chamar: async (c) => c.delete(`/api/itens/${await novoItem()}`),
      },
      {
        rota: 'GET /pedidos',
        esperado: { anônimo: 401, dono: 200, outro: 200, associação: 200 },
        chamar: (c) => c.get('/api/pedidos'),
      },
      {
        rota: 'POST /pedidos',
        esperado: { anônimo: 401, dono: 201, outro: 201, associação: 201 },
        chamar: (c) =>
          c.post('/api/pedidos').send({
            categoriaId,
            titulo: unico('Novo pedido'),
            itens: [{ itemId, quantidade: 1 }],
          }),
      },
      {
        rota: 'GET /pedidos/:id',
        esperado: { anônimo: 401, dono: 200, outro: 404, associação: 200 },
        chamar: async (c) => c.get(`/api/pedidos/${await novoPedido()}`),
      },
      {
        rota: 'PATCH /pedidos/:id (só o autor altera)',
        esperado: { anônimo: 401, dono: 200, outro: 404, associação: 403 },
        chamar: async (c) =>
          c
            .patch(`/api/pedidos/${await novoPedido()}`)
            .send({ titulo: unico('Editado') }),
      },
      {
        rota: 'DELETE /pedidos/:id (só o autor apaga)',
        esperado: { anônimo: 401, dono: 204, outro: 404, associação: 403 },
        chamar: async (c) => c.delete(`/api/pedidos/${await novoPedido()}`),
      },
      {
        rota: 'PATCH /pedidos/:id/status → emAnalise',
        esperado: { anônimo: 401, dono: 403, outro: 404, associação: 200 },
        chamar: async (c) =>
          c
            .patch(`/api/pedidos/${await novoPedido()}/status`)
            .send({ status: 'emAnalise' }),
      },
      {
        rota: 'PATCH /pedidos/:id/status → cancelado',
        esperado: { anônimo: 401, dono: 200, outro: 404, associação: 200 },
        chamar: async (c) =>
          c
            .patch(`/api/pedidos/${await novoPedido()}/status`)
            .send({ status: 'cancelado' }),
      },
      {
        rota: 'GET /pedidos/:id/historico',
        esperado: { anônimo: 401, dono: 200, outro: 404, associação: 200 },
        chamar: async (c) =>
          c.get(`/api/pedidos/${await novoPedido()}/historico`),
      },
    ];

    for (const linha of linhas) {
      for (const ator of ['anônimo', 'dono', 'outro', 'associação'] as Ator[]) {
        it(`${linha.rota}: ${ator} → ${linha.esperado[ator]}`, async () => {
          const r = await linha.chamar(atores()[ator], ator);
          expect(r.status).toBe(linha.esperado[ator]);
        });
      }
    }
  });

  describe('Dono do recurso (IDOR)', () => {
    it('o morador lista só os próprios pedidos, mesmo pedindo os de outro por ?autorId', async () => {
      const p1 = await novoPedido();
      const p2 = await novoPedido();
      const idsDoDono = [p1, p2];

      const doOutro = await outro.agente.get('/api/pedidos').expect(200);
      for (const pedido of doOutro.body.results) {
        expect(pedido.autor.id).toBe(outro.id);
        expect(idsDoDono).not.toContain(pedido.id);
      }

      const bisbilhotando = await outro.agente
        .get(`/api/pedidos?autorId=${dono.id}`)
        .expect(200);
      for (const pedido of bisbilhotando.body.results) {
        expect(pedido.autor.id).toBe(outro.id);
        expect(idsDoDono).not.toContain(pedido.id);
      }

      const doDono = await dono.agente.get('/api/pedidos').expect(200);
      expect(doDono.body.count).toBeGreaterThanOrEqual(2);
      for (const pedido of doDono.body.results) {
        expect(pedido.autor.id).toBe(dono.id);
      }
    });

    it('a Associação enxerga os pedidos de todos', async () => {
      const id = await novoPedido();
      const r = await associacao.agente
        .get(`/api/pedidos?autorId=${dono.id}&pageSize=100`)
        .expect(200);
      expect(r.body.results.map((p: { id: string }) => p.id)).toContain(id);
    });

    it('o 404 do pedido alheio é igual ao de um id que não existe (não revela que ele existe)', async () => {
      const id = await novoPedido();
      const alheio = await outro.agente.get(`/api/pedidos/${id}`).expect(404);
      const inexistente = await outro.agente
        .get('/api/pedidos/00000000-0000-4000-8000-000000000000')
        .expect(404);
      expect(alheio.body).toEqual(inexistente.body);
    });
  });
});

// Usa um app próprio, com limite baixo (3 por minuto).
describe('Limite de tentativas de login (e2e)', () => {
  it('na 4ª tentativa dentro de um minuto, responde 429 em português', async () => {
    const anterior = process.env.LIMITE_TENTATIVAS_LOGIN;
    const app = await criarApp('3');
    try {
      const http = request(app.getHttpServer());
      const tentativa = () =>
        http
          .post('/api/auth/login')
          .send({ email: 'ninguem@e2e.local', senha: 'errada-123' });

      for (let i = 0; i < 3; i++) {
        await tentativa().expect(401);
      }
      const bloqueada = await tentativa().expect(429);
      expect(bloqueada.body.detail).toContain('Muitas tentativas');
    } finally {
      await app.close();
      if (anterior === undefined) delete process.env.LIMITE_TENTATIVAS_LOGIN;
      else process.env.LIMITE_TENTATIVAS_LOGIN = anterior;
    }
  });
});

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { PapelUsuario } from '../src/usuarios/papel-usuario.enum.js';
import {
  criarApp,
  criarParticipante,
  limpar,
  novoRegistro,
  type Participante,
} from './ajuda.js';

// Teste de ponta a ponta contra o PostgreSQL real, com login de verdade:
//   docker compose up -d && npm run migration:run -w backend
//   npm run test:e2e -w backend
describe('API (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const sufixo = Date.now().toString(36);
  const criados = novoRegistro();
  let morador: Participante;
  let associacao: Participante;

  beforeAll(async () => {
    app = await criarApp();
    ds = app.get(DataSource);
    morador = await criarParticipante(app, ds, 'morador');
    associacao = await criarParticipante(
      app,
      ds,
      'associacao',
      PapelUsuario.ASSOCIACAO,
    );
    criados.usuarios.push(morador.id, associacao.id);
  });

  afterAll(async () => {
    await limpar(ds, criados);
    await app.close();
  });

  it('GET /api/health é público e responde 200 com o banco', async () => {
    const r = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(r.body).toEqual({ status: 'ok', banco: 'ok' });
  });

  it('CRUD de categorias (pela Associação): 201, 409, 400, 200, 204, 404', async () => {
    const http = associacao.agente;
    const nome = `Categoria E2E ${sufixo}`;

    const criada = await http
      .post('/api/categorias')
      .send({ nome, tipo: 'material' })
      .expect(201);
    criados.categorias.push(criada.body.id);

    await http
      .post('/api/categorias')
      .send({ nome, tipo: 'material' })
      .expect(409);
    const invalida = await http
      .post('/api/categorias')
      .send({ nome: '', tipo: 'outro' })
      .expect(400);
    expect(Object.keys(invalida.body)).toEqual(
      expect.arrayContaining(['nome', 'tipo']),
    );

    await http
      .patch(`/api/categorias/${criada.body.id}`)
      .send({ nome: `${nome} editada` })
      .expect(200);
    await http.get(`/api/categorias/${criada.body.id}`).expect(200);
    await http.delete(`/api/categorias/${criada.body.id}`).expect(204);
    await http.get(`/api/categorias/${criada.body.id}`).expect(404);
    await http.get('/api/categorias/id-invalido').expect(400);
  });

  it('CRUD de itens e listagem paginada com teto de tamanho', async () => {
    const http = associacao.agente;
    const categoria = await http
      .post('/api/categorias')
      .send({ nome: `Cat Item E2E ${sufixo}`, tipo: 'material' })
      .expect(201);
    criados.categorias.push(categoria.body.id);
    const criado = await http
      .post('/api/itens')
      .send({
        nome: `Item E2E ${sufixo}`,
        categoriaId: categoria.body.id,
        unidadePadrao: 'kg',
      })
      .expect(201);
    criados.itens.push(criado.body.id);
    expect(criado.body.categoriaId).toBe(categoria.body.id);

    await http.delete(`/api/categorias/${categoria.body.id}`).expect(409);
    await http
      .patch(`/api/categorias/${categoria.body.id}`)
      .send({ tipo: 'servico' })
      .expect(409);

    const pagina = await http.get('/api/itens?page=1&pageSize=2').expect(200);
    expect(pagina.body).toMatchObject({ page: 1, pageSize: 2 });
    expect(pagina.body.results.length).toBeLessThanOrEqual(2);

    await http.get('/api/itens?pageSize=1000').expect(400);
    await http.get('/api/itens/id-invalido').expect(400);
    await http
      .post('/api/itens')
      .send({ nome: 'x', unidadePadrao: 'kg' })
      .expect(400);
    await http
      .post('/api/itens')
      .send({
        nome: 'x',
        categoriaId: categoria.body.id,
        unidadePadrao: 'kg',
        admin: true,
      })
      .expect(400);
  });

  it('pedido de material: cria com itens, filtra, altera, e não apaga fora de "solicitado"', async () => {
    const adm = associacao.agente;
    const mor = morador.agente;
    const cat = await adm
      .post('/api/categorias')
      .send({ nome: `Mat E2E ${sufixo}`, tipo: 'material' })
      .expect(201);
    criados.categorias.push(cat.body.id);
    const item = await adm
      .post('/api/itens')
      .send({
        nome: `Semente E2E ${sufixo}`,
        categoriaId: cat.body.id,
        unidadePadrao: 'kg',
      })
      .expect(201);
    criados.itens.push(item.body.id);

    const outraCategoria = await adm
      .post('/api/categorias')
      .send({ nome: `Outra Mat E2E ${sufixo}`, tipo: 'material' })
      .expect(201);
    criados.categorias.push(outraCategoria.body.id);

    await mor
      .post('/api/pedidos')
      .send({
        categoriaId: outraCategoria.body.id,
        titulo: 'Item de categoria incompatível',
        itens: [{ itemId: item.body.id, quantidade: 1 }],
      })
      .expect(400);

    await mor
      .post('/api/pedidos')
      .send({ categoriaId: cat.body.id, titulo: 'Sem itens' })
      .expect(400);

    const unidadeEnviada = await mor
      .post('/api/pedidos')
      .send({
        categoriaId: cat.body.id,
        titulo: 'Unidade enviada pelo morador',
        itens: [{ itemId: item.body.id, quantidade: 1, unidade: 'litro' }],
      })
      .expect(400);
    expect(unidadeEnviada.body).toHaveProperty('itens.0.unidade');

    const pedido = await mor
      .post('/api/pedidos')
      .send({
        categoriaId: cat.body.id,
        titulo: 'Sementes E2E',
        itens: [{ itemId: item.body.id, quantidade: 12.5 }],
      })
      .expect(201);
    await mor.get('/api/pedidos/id-invalido').expect(400);
    criados.pedidos.push(pedido.body.id);
    // O autor é quem está logado, sem precisar (nem poder) informar.
    expect(pedido.body).toMatchObject({
      status: 'solicitado',
      autor: { id: morador.id },
    });
    expect(pedido.body.itens[0]).toMatchObject({
      quantidade: 12.5,
      unidade: 'kg',
    });

    const unidadeAlterada = await mor
      .patch(`/api/pedidos/${pedido.body.id}`)
      .send({
        itens: [{ itemId: item.body.id, quantidade: 12.5, unidade: 'litro' }],
      })
      .expect(400);
    expect(unidadeAlterada.body).toHaveProperty('itens.0.unidade');

    const filtrado = await adm
      .get(`/api/pedidos?autorId=${morador.id}&status=solicitado&tipo=material`)
      .expect(200);
    expect(filtrado.body.count).toBe(1);

    await mor
      .patch(`/api/pedidos/${pedido.body.id}`)
      .send({ titulo: 'Sementes E2E (editado)' })
      .expect(200);

    await adm
      .patch(`/api/pedidos/${pedido.body.id}/status`)
      .send({ status: 'emAnalise' })
      .expect(200);
    await mor
      .patch(`/api/pedidos/${pedido.body.id}`)
      .send({ titulo: 'tarde demais' })
      .expect(409);
    await mor.delete(`/api/pedidos/${pedido.body.id}`).expect(409);

    await adm
      .patch(`/api/itens/${item.body.id}`)
      .send({ categoriaId: outraCategoria.body.id })
      .expect(409);
  });

  it('status: morador não analisa (403), transição inválida (400), motivo obrigatório ao negar, histórico registrado', async () => {
    const adm = associacao.agente;
    const mor = morador.agente;
    const cat = await adm
      .post('/api/categorias')
      .send({ nome: `Serv E2E ${sufixo}`, tipo: 'servico' })
      .expect(201);
    criados.categorias.push(cat.body.id);
    const item = await adm
      .post('/api/itens')
      .send({
        nome: `Serviço E2E ${sufixo}`,
        categoriaId: cat.body.id,
        unidadePadrao: 'serviço',
      })
      .expect(201);
    criados.itens.push(item.body.id);

    const pedido = await mor
      .post('/api/pedidos')
      .send({
        categoriaId: cat.body.id,
        titulo: 'Patrol E2E',
        itens: [{ itemId: item.body.id }],
        localizacao: { latitude: -8.1, longitude: -34.9 },
      })
      .expect(201);
    criados.pedidos.push(pedido.body.id);
    expect(pedido.body.itens[0]).toMatchObject({
      item: { id: item.body.id },
      quantidade: null,
      unidade: null,
    });
    const base = `/api/pedidos/${pedido.body.id}`;

    await mor.patch(`${base}/status`).send({ status: 'emAnalise' }).expect(403);
    await adm.patch(`${base}/status`).send({ status: 'atendido' }).expect(400);
    await adm.patch(`${base}/status`).send({ status: 'emAnalise' }).expect(200);
    await adm.patch(`${base}/status`).send({ status: 'aprovado' }).expect(400);
    await adm.patch(`${base}/status`).send({ status: 'negado' }).expect(400);
    await adm
      .patch(`${base}/status`)
      .send({ status: 'encaminhado', observacao: 'Ofício enviado.' })
      .expect(200);

    const historico = await mor.get(`${base}/historico`).expect(200);
    expect(
      historico.body.map((h: { statusNovo: string }) => h.statusNovo),
    ).toEqual(['solicitado', 'emAnalise', 'encaminhado']);
    // Quem mudou o status é o usuário logado, e não alguém informado no corpo.
    expect(historico.body[2].responsavel.id).toBe(associacao.id);
  });

  it('pedido de serviço exige localização e o morador cancela o próprio pedido', async () => {
    const adm = associacao.agente;
    const mor = morador.agente;
    const cat = await adm
      .post('/api/categorias')
      .send({ nome: `Trator E2E ${sufixo}`, tipo: 'servico' })
      .expect(201);
    criados.categorias.push(cat.body.id);
    const item = await adm
      .post('/api/itens')
      .send({
        nome: `Trator E2E ${sufixo}`,
        categoriaId: cat.body.id,
        unidadePadrao: 'hora',
      })
      .expect(201);
    criados.itens.push(item.body.id);

    const semLocal = await mor
      .post('/api/pedidos')
      .send({ categoriaId: cat.body.id, titulo: 'Sem local' })
      .expect(400);
    expect(semLocal.body).toHaveProperty('localizacao');

    const pedido = await mor
      .post('/api/pedidos')
      .send({
        categoriaId: cat.body.id,
        titulo: 'Trator E2E',
        itens: [{ itemId: item.body.id }],
        localizacao: { latitude: -8, longitude: -35 },
      })
      .expect(201);
    criados.pedidos.push(pedido.body.id);
    expect(pedido.body.itens[0]).toMatchObject({
      item: { id: item.body.id },
      quantidade: null,
      unidade: null,
    });

    const cancelado = await mor
      .patch(`/api/pedidos/${pedido.body.id}/status`)
      .send({ status: 'cancelado' })
      .expect(200);
    expect(cancelado.body.status).toBe('cancelado');
    await mor
      .get('/api/pedidos/00000000-0000-4000-8000-000000000000')
      .expect(404);
  });

  it('pedido de declaração exige o tipo de declaração sem quantidade ou unidade', async () => {
    const adm = associacao.agente;
    const mor = morador.agente;
    const cat = await adm
      .post('/api/categorias')
      .send({ nome: `Declaração E2E ${sufixo}`, tipo: 'documento' })
      .expect(201);
    criados.categorias.push(cat.body.id);
    const item = await adm
      .post('/api/itens')
      .send({
        nome: `Declaração de morador E2E ${sufixo}`,
        categoriaId: cat.body.id,
        unidadePadrao: 'unidade',
      })
      .expect(201);
    criados.itens.push(item.body.id);

    const semTipo = await mor
      .post('/api/pedidos')
      .send({ categoriaId: cat.body.id, titulo: 'Declaração de morador' })
      .expect(400);
    expect(semTipo.body).toHaveProperty('itens');

    const pedido = await mor
      .post('/api/pedidos')
      .send({
        categoriaId: cat.body.id,
        titulo: 'Declaração de morador',
        descricao: 'Para apresentar em banco.',
        itens: [{ itemId: item.body.id }],
      })
      .expect(201);
    criados.pedidos.push(pedido.body.id);
    expect(pedido.body.itens[0]).toMatchObject({
      item: { id: item.body.id },
      quantidade: null,
      unidade: null,
    });
  });

  it('serve o Swagger e o schema OpenAPI com as rotas dos recursos e da autenticação', async () => {
    const http = request(app.getHttpServer());
    await http.get('/api/docs').expect(200);
    const schema = await http.get('/api/openapi.json').expect(200);
    expect(Object.keys(schema.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/pedidos',
        '/api/pedidos/{id}/status',
        '/api/categorias',
        '/api/itens',
        '/api/health',
        '/api/auth/login',
        '/api/auth/cadastro',
        '/api/auth/eu',
      ]),
    );
  });
});

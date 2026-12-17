import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { PapelUsuario } from '../src/usuarios/papel-usuario.enum.js';
import {
  criarApp,
  criarParticipante,
  limpar,
  novoRegistro,
  type Participante,
} from './ajuda.js';

// Transições de status e histórico, contra o PostgreSQL real:
// uma transição válida, uma inválida (com o erro que a API já usa), o morador
// cancelando o próprio pedido, outro morador sem conseguir cancelar, e uma
// linha de histórico para cada mudança.
describe('Status do pedido e histórico (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const criados = novoRegistro();
  const sufixo = randomUUID();
  let contador = 0;
  const unico = (base: string) => `${base} ${sufixo} ${++contador}`;

  let dono: Participante;
  let outro: Participante;
  let associacao: Participante;
  let categoriaId: string;
  let itemId: string;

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

  async function historicoDe(id: string) {
    const r = await dono.agente.get(`/api/pedidos/${id}/historico`).expect(200);
    return r.body as {
      statusAnterior: string | null;
      statusNovo: string;
      observacao: string | null;
      responsavel: { id: number };
    }[];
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
    const categoria = await associacao.agente
      .post('/api/categorias')
      .send({ nome: unico('Cat'), tipo: 'material' })
      .expect(201);
    criados.categorias.push(categoria.body.id);
    categoriaId = categoria.body.id;
    const item = await associacao.agente
      .post('/api/itens')
      .send({ nome: unico('Item'), categoriaId, unidadePadrao: 'kg' })
      .expect(201);
    criados.itens.push(item.body.id);
    itemId = item.body.id;
  });

  afterAll(async () => {
    await limpar(ds, criados);
    await app.close();
  });

  it('transição válida: a Associação muda solicitado → emAnalise', async () => {
    const id = await novoPedido();
    const r = await associacao.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'emAnalise' })
      .expect(200);
    expect(r.body.status).toBe('emAnalise');
  });

  it('transição inválida: solicitado → atendido responde 400 com a mensagem da API', async () => {
    const id = await novoPedido();
    const r = await associacao.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'atendido' })
      .expect(400);
    expect(r.body).toEqual({
      status: ['Não é possível mudar de "solicitado" para "atendido".'],
    });
    // O status não mudou.
    const atual = await dono.agente.get(`/api/pedidos/${id}`).expect(200);
    expect(atual.body.status).toBe('solicitado');
  });

  it('o morador cancela o próprio pedido', async () => {
    const id = await novoPedido();
    const r = await dono.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'cancelado' })
      .expect(200);
    expect(r.body.status).toBe('cancelado');
  });

  it('o morador só pode cancelar: qualquer outra mudança no próprio pedido é 403', async () => {
    const id = await novoPedido();
    const r = await dono.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'emAnalise' })
      .expect(403);
    expect(r.body).toEqual({
      detail: 'Você não tem permissão para realizar esta operação.',
    });
  });

  it('outro morador não consegue cancelar o pedido alheio (e o pedido continua igual)', async () => {
    const id = await novoPedido();
    // A API responde 404, como se o pedido não existisse para ele, para não
    // revelar que o id é válido (ver docs/seguranca.md).
    const r = await outro.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'cancelado' })
      .expect(404);
    expect(r.body).toEqual({ detail: 'Pedido não encontrado.' });
    const atual = await dono.agente.get(`/api/pedidos/${id}`).expect(200);
    expect(atual.body.status).toBe('solicitado');
  });

  it('cada mudança de status gera uma linha no histórico (e a recusada, nenhuma)', async () => {
    const id = await novoPedido();

    // Criação: uma linha (null → solicitado), pelo autor.
    let linhas = await historicoDe(id);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      statusAnterior: null,
      statusNovo: 'solicitado',
      responsavel: { id: dono.id },
    });

    // 1ª mudança válida.
    await associacao.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'emAnalise' })
      .expect(200);
    linhas = await historicoDe(id);
    expect(linhas).toHaveLength(2);
    expect(linhas[1]).toMatchObject({
      statusAnterior: 'solicitado',
      statusNovo: 'emAnalise',
      responsavel: { id: associacao.id },
    });

    // Mudança recusada (inválida): o histórico não cresce.
    await associacao.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'solicitado' })
      .expect(400);
    expect(await historicoDe(id)).toHaveLength(2);

    // 2ª mudança válida, com observação.
    await associacao.agente
      .patch(`/api/pedidos/${id}/status`)
      .send({ status: 'aprovado', observacao: 'Há estoque.' })
      .expect(200);
    linhas = await historicoDe(id);
    expect(linhas).toHaveLength(3);
    expect(linhas[2]).toMatchObject({
      statusAnterior: 'emAnalise',
      statusNovo: 'aprovado',
      observacao: 'Há estoque.',
      responsavel: { id: associacao.id },
    });

    // 3ª: o morador cancela outro pedido; a linha é do morador.
    const outroPedido = await novoPedido();
    await dono.agente
      .patch(`/api/pedidos/${outroPedido}/status`)
      .send({ status: 'cancelado' })
      .expect(200);
    const l2 = await historicoDe(outroPedido);
    expect(l2).toHaveLength(2);
    expect(l2[1]).toMatchObject({
      statusAnterior: 'solicitado',
      statusNovo: 'cancelado',
      responsavel: { id: dono.id },
    });
  });
});

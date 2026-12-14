import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PapelUsuario } from '../src/usuarios/papel-usuario.enum.js';
import {
  criarApp,
  criarParticipante,
  limpar,
  novoRegistro,
  type Participante,
} from './ajuda.js';

// O que acontece com uma sessão ABERTA quando o papel do usuário muda?
// A sessão guarda só o id do usuário; o papel é lido do banco a cada
// requisição (SessaoGuard). Logo, a mudança vale na hora, sem novo login:
// promover libera, rebaixar bloqueia.
describe('Mudança de papel com sessão aberta (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const criados = novoRegistro();
  const sufixo = Date.now().toString(36);
  let contador = 0;
  const nomeUnico = () => `Cat papel ${sufixo} ${++contador}`;

  async function mudarPapel(usuario: Participante, papel: PapelUsuario) {
    await ds.query('UPDATE usuarios SET papel = $1 WHERE id = $2', [
      papel,
      usuario.id,
    ]);
  }

  async function tentarCriarCategoria(usuario: Participante) {
    const r = await usuario.agente
      .post('/api/categorias')
      .send({ nome: nomeUnico(), tipo: 'material' });
    if (r.status === 201) {
      criados.categorias.push(r.body.id);
    }
    return r.status;
  }

  beforeAll(async () => {
    app = await criarApp();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    await limpar(ds, criados);
    await app.close();
  });

  it('promover MORADOR a ASSOCIACAO vale na hora, sem novo login', async () => {
    const pessoa = await criarParticipante(app, ds, 'promovido');
    criados.usuarios.push(pessoa.id);

    expect(await tentarCriarCategoria(pessoa)).toBe(403);

    await mudarPapel(pessoa, PapelUsuario.ASSOCIACAO);

    // Mesma sessão (mesmo cookie), papel novo.
    expect(await tentarCriarCategoria(pessoa)).toBe(201);
    const eu = await pessoa.agente.get('/api/auth/eu').expect(200);
    expect(eu.body.papel).toBe(PapelUsuario.ASSOCIACAO);
  });

  it('rebaixar ASSOCIACAO a MORADOR bloqueia na hora: o papel antigo não continua valendo', async () => {
    const pessoa = await criarParticipante(
      app,
      ds,
      'rebaixado',
      PapelUsuario.ASSOCIACAO,
    );
    criados.usuarios.push(pessoa.id);

    expect(await tentarCriarCategoria(pessoa)).toBe(201);

    await mudarPapel(pessoa, PapelUsuario.MORADOR);

    // Mesma sessão (mesmo cookie), papel antigo NÃO vale mais.
    expect(await tentarCriarCategoria(pessoa)).toBe(403);
    const eu = await pessoa.agente.get('/api/auth/eu').expect(200);
    expect(eu.body.papel).toBe(PapelUsuario.MORADOR);
  });

  it('usuário apagado perde a sessão aberta (401)', async () => {
    const pessoa = await criarParticipante(app, ds, 'apagado');
    await pessoa.agente.get('/api/auth/eu').expect(200);

    await ds.query(`DELETE FROM sessoes WHERE (sess->>'usuarioId')::int = $1`, [
      pessoa.id,
    ]);
    await ds.query('DELETE FROM usuarios WHERE id = $1', [pessoa.id]);

    await pessoa.agente.get('/api/auth/eu').expect(401);
  });
});

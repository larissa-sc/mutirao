import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { criarApp } from './ajuda.js';

// Quem abre o Swagger pela primeira vez clica em "Try it out" e executa com o
// que vem preenchido. Estes testes garantem que o preenchimento ajuda:
// a senha de exemplo é válida e os ids dizem de onde copiar.
describe('Documentação (Swagger) para quem nunca viu a API (e2e)', () => {
  let app: INestApplication;
  let esquemas: Record<string, { properties: Record<string, any> }>;

  beforeAll(async () => {
    app = await criarApp();
    const r = await request(app.getHttpServer())
      .get('/api/openapi.json')
      .expect(200);
    esquemas = r.body.components.schemas;
  });

  afterAll(async () => {
    await app.close();
  });

  it('a senha de exemplo do cadastro já cumpre a regra (8+ caracteres, letras e números)', () => {
    const exemplo = esquemas.CadastrarDto.properties.senha.example;
    expect(exemplo).toMatch(/^(?=.*[A-Za-z])(?=.*\d).{8,}$/);
  });

  it('o login também traz uma senha de exemplo (em vez de "string")', () => {
    expect(esquemas.LoginDto.properties.senha.example).toBeTruthy();
  });

  it('categoriaId e itemId dizem de onde copiar o id', () => {
    expect(
      esquemas.CriarPedidoDto.properties.categoriaId.description,
    ).toContain('GET /api/categorias');
    expect(esquemas.ItemDoPedidoDto.properties.itemId.description).toContain(
      'GET /api/itens',
    );
  });

  it('quantidade informa que usa a unidade padrão e não recebe unidade no pedido', () => {
    expect(
      esquemas.ItemDoPedidoDto.properties.quantidade.description,
    ).toContain('unidade padrão do item');
    expect(esquemas.ItemDoPedidoDto.properties.unidade).toBeUndefined();
  });
});

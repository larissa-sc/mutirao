import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CadastrarDto } from '../auth/auth.dto.js';
import { ListarPedidosDto, CriarPedidoDto } from '../pedidos/pedido.dto.js';
import { erroDeValidacao } from './filtro-de-excecoes.js';
import { montarPagina, deslocamento, PaginacaoDto } from './paginacao.js';

// O mesmo pipe configurado no main.ts.
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: erroDeValidacao,
});

async function validar<T>(
  metatype: new () => T,
  valor: unknown,
  type: 'body' | 'query' = 'body',
) {
  return pipe.transform(valor, { type, metatype });
}

async function erroDe<T>(
  metatype: new () => T,
  valor: unknown,
  type: 'body' | 'query' = 'body',
) {
  try {
    await validar(metatype, valor, type);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).getResponse() as Record<string, string[]>;
  }
  throw new Error('Era esperado um erro de validação');
}

const pedidoValido = {
  categoriaId: '00000000-0000-4000-8000-000000000001',
  titulo: 'Sementes',
  itens: [{ itemId: '00000000-0000-4000-8000-000000000002', quantidade: 20 }],
};

describe('Validação dos DTOs (ValidationPipe)', () => {
  it('aceita um pedido válido', async () => {
    const dto = await validar(CriarPedidoDto, pedidoValido);
    expect(dto.titulo).toBe('Sementes');
  });

  it('devolve { campo: [mensagens] } para campos obrigatórios ausentes', async () => {
    const erros = await erroDe(CriarPedidoDto, {});
    expect(Object.keys(erros)).toEqual(
      expect.arrayContaining(['categoriaId', 'titulo']),
    );
    expect(Array.isArray(erros.titulo)).toBe(true);
  });

  it('o autor não vem no corpo: mandar autorId é recusado', async () => {
    const erros = await erroDe(CriarPedidoDto, { ...pedidoValido, autorId: 1 });
    expect(erros).toHaveProperty('autorId');
  });

  it('rejeita campo não declarado (whitelist)', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      admin: true,
    });
    expect(erros).toHaveProperty('admin');
  });

  it('exige UUID para categoria e itens', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      categoriaId: 'nao-e-uuid',
      itens: [{ itemId: 'nao-e-uuid' }],
    });
    expect(erros).toHaveProperty('categoriaId');
    expect(erros).toHaveProperty('itens.0.itemId');
  });

  it('aponta o caminho do erro em itens aninhados', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      itens: [
        { itemId: '00000000-0000-4000-8000-000000000002', quantidade: -3 },
      ],
    });
    expect(erros).toHaveProperty(['itens.0.quantidade']);
  });

  it('valida a faixa da localização', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      localizacao: { latitude: 120, longitude: 0 },
    });
    expect(erros).toHaveProperty(['localizacao.latitude']);
  });

  it('exige a data no formato AAAA-MM-DD', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      dataDesejada: '15/12/2026',
    });
    expect(erros).toHaveProperty('dataDesejada');
  });
});

describe('Mensagens de validação em português', () => {
  it('campo ausente tem uma única mensagem de obrigatório', async () => {
    const erros = await erroDe(CriarPedidoDto, {});
    expect(erros.titulo).toEqual(['Este campo é obrigatório.']);
    expect(erros.categoriaId).toEqual(['Este campo é obrigatório.']);
  });

  it('traduz tipo, tamanho, faixa e valor positivo', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      titulo: 'x'.repeat(121),
      categoriaId: 'abc',
      itens: [
        { itemId: '00000000-0000-4000-8000-000000000002', quantidade: -3 },
      ],
    });
    expect(erros.titulo).toEqual(['Use no máximo 120 caracteres.']);
    expect(erros.categoriaId).toContain('Deve ser um UUID válido.');
    expect(erros['itens.0.quantidade']).toEqual(['Deve ser maior que zero.']);
  });

  it('texto vazio diz que não pode ficar vazio', async () => {
    const erros = await erroDe(CriarPedidoDto, { ...pedidoValido, titulo: '' });
    expect(erros.titulo).toEqual(['Não pode ficar vazio.']);
  });

  it('traduz a faixa da localização e o campo não permitido', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      admin: true,
      localizacao: { latitude: 120, longitude: 0 },
    });
    expect(erros['localizacao.latitude']).toEqual(['Deve ser no máximo 90.']);
    expect(erros.admin).toEqual(['Campo não permitido.']);
  });

  it('mantém a mensagem que o DTO já escreveu em português', async () => {
    const erros = await erroDe(CriarPedidoDto, {
      ...pedidoValido,
      dataDesejada: '15/12/2026',
    });
    expect(erros.dataDesejada).toContain('Use o formato AAAA-MM-DD.');
  });

  it('lista os valores aceitos de um enum', async () => {
    const erros = await erroDe(ListarPedidosDto, { status: 'voando' }, 'query');
    expect(erros.status[0]).toMatch(
      /^Valor inválido\. Valores aceitos: solicitado,/,
    );
  });
});

describe('Paginação', () => {
  it('usa página 1 e 20 itens por padrão e converte a query string', async () => {
    const filtros = await validar(ListarPedidosDto, {}, 'query');
    expect(filtros.page).toBe(1);
    expect(filtros.pageSize).toBe(20);
    expect(filtros.ordering).toBe('-dataCriacao');

    const comValores = await validar(
      ListarPedidosDto,
      { page: '3', pageSize: '10' },
      'query',
    );
    expect(comValores.page).toBe(3);
    expect(comValores.pageSize).toBe(10);
  });

  it('recusa tamanho de página acima do teto de 100', async () => {
    const erros = await erroDe(ListarPedidosDto, { pageSize: '1000' }, 'query');
    expect(erros).toHaveProperty('pageSize');
  });

  it('recusa página zero e ordenação desconhecida', async () => {
    expect(
      await erroDe(ListarPedidosDto, { page: '0' }, 'query'),
    ).toHaveProperty('page');
    expect(
      await erroDe(ListarPedidosDto, { ordering: 'senha' }, 'query'),
    ).toHaveProperty('ordering');
  });

  it('calcula deslocamento e total de páginas', () => {
    const p = Object.assign(new PaginacaoDto(), { page: 3, pageSize: 10 });
    expect(deslocamento(p)).toBe(20);
    const pagina = montarPagina(['a'], 25, p);
    expect(pagina).toMatchObject({
      count: 25,
      page: 3,
      pageSize: 10,
      totalPages: 3,
    });
    expect(montarPagina([], 0, p).totalPages).toBe(1);
  });
});

describe('Cadastro: e-mail e política de senha', () => {
  const valido = {
    nome: 'Maria Silva',
    email: 'maria@exemplo.com',
    senha: 'senha1234',
  };

  it('aceita dados válidos', async () => {
    const dto = await validar(CadastrarDto, valido);
    expect(dto.email).toBe('maria@exemplo.com');
  });

  it('recusa senha curta, mesmo com letras e números', async () => {
    const erros = await erroDe(CadastrarDto, { ...valido, senha: 'ab12' });
    expect(erros.senha[0]).toMatch(/mínimo 8/);
  });

  it('exige letras e números na senha', async () => {
    const soLetras = await erroDe(CadastrarDto, {
      ...valido,
      senha: 'somenteletras',
    });
    const soNumeros = await erroDe(CadastrarDto, {
      ...valido,
      senha: '1234567890',
    });
    expect(soLetras.senha).toContain('A senha deve ter letras e números.');
    expect(soNumeros.senha).toContain('A senha deve ter letras e números.');
  });

  it('recusa e-mail inválido, em português', async () => {
    const erros = await erroDe(CadastrarDto, {
      ...valido,
      email: 'isso-nao-e-email',
    });
    expect(erros.email).toContain('Informe um e-mail válido.');
  });

  it('o papel não vem do cliente: quem tenta virar associação é recusado', async () => {
    const erros = await erroDe(CadastrarDto, {
      ...valido,
      papel: 'associacao',
    });
    expect(erros.papel).toEqual(['Campo não permitido.']);
  });
});

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Categoria } from '../categorias/categoria.entity.js';
import { TipoCategoria } from '../categorias/tipo-categoria.enum.js';
import {
  deslocamento,
  montarPagina,
  type Pagina,
} from '../common/paginacao.js';
import { Item } from '../itens/item.entity.js';
import { PapelUsuario } from '../usuarios/papel-usuario.enum.js';
import type { Usuario } from '../usuarios/usuario.entity.js';
import { HistoricoStatus } from './historico-status.entity.js';
import { Localizacao } from './localizacao.entity.js';
import { PedidoItem } from './pedido-item.entity.js';
import {
  type AlterarStatusDto,
  type AtualizarPedidoDto,
  type CriarPedidoDto,
  HistoricoResposta,
  type ItemDoPedidoDto,
  type ListarPedidosDto,
  PedidoResposta,
} from './pedido.dto.js';
import { Pedido } from './pedido.entity.js';
import { StatusPedido } from './status-pedido.enum.js';
import {
  validarPermissao,
  validarPreenchimento,
  validarTransicao,
} from './status-pedido.regras.js';

const MENSAGEM_SO_SOLICITADO =
  'O pedido só pode ser alterado ou apagado enquanto estiver "solicitado".';

// Todas as regras de negócio dos pedidos ficam aqui, não no controller.
@Injectable()
export class PedidosService {
  constructor(
    @InjectRepository(Pedido) private readonly pedidos: Repository<Pedido>,
    @InjectRepository(Categoria)
    private readonly categorias: Repository<Categoria>,
    @InjectRepository(Item) private readonly itens: Repository<Item>,
    @InjectRepository(HistoricoStatus)
    private readonly historicos: Repository<HistoricoStatus>,
    private readonly dataSource: DataSource,
  ) {}

  async listar(
    filtros: ListarPedidosDto,
    usuario: Usuario,
  ): Promise<Pagina<PedidoResposta>> {
    // O morador só enxerga os próprios pedidos, qualquer que seja a query.
    const autorId =
      usuario.papel === PapelUsuario.MORADOR ? usuario.id : filtros.autorId;

    // Um SELECT com contagem e um SELECT com todos os joins: sem N+1 ao
    // montar categoria, autor, localização e itens da página.
    const consulta = this.pedidos
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.categoria', 'c')
      .innerJoinAndSelect('p.autor', 'a')
      .leftJoinAndSelect('p.localizacao', 'l')
      .leftJoinAndSelect('p.itens', 'pi')
      .leftJoinAndSelect('pi.item', 'i');

    if (filtros.status) {
      consulta.andWhere('p.status = :status', { status: filtros.status });
    }
    if (filtros.categoriaId) {
      consulta.andWhere('p.categoriaId = :categoriaId', {
        categoriaId: filtros.categoriaId,
      });
    }
    if (filtros.tipo) {
      consulta.andWhere('c.tipo = :tipo', { tipo: filtros.tipo });
    }
    if (autorId) {
      consulta.andWhere('p.autorId = :autorId', { autorId });
    }
    if (filtros.q) {
      consulta.andWhere('(p.titulo ILIKE :q OR p.descricao ILIKE :q)', {
        q: `%${filtros.q}%`,
      });
    }

    const sentido = filtros.ordering.startsWith('-') ? 'DESC' : 'ASC';
    const [lista, total] = await consulta
      .orderBy('p.dataCriacao', sentido)
      .addOrderBy('p.id', sentido)
      .skip(deslocamento(filtros))
      .take(filtros.pageSize)
      .getManyAndCount();

    return montarPagina(
      lista.map((pedido) => PedidoResposta.de(pedido)),
      total,
      filtros,
    );
  }

  async buscarUm(id: string, usuario: Usuario): Promise<PedidoResposta> {
    return PedidoResposta.de(await this.obterDoUsuario(id, usuario));
  }

  async criar(dto: CriarPedidoDto, autor: Usuario): Promise<PedidoResposta> {
    const categoria = await this.categorias.findOneBy({ id: dto.categoriaId });
    if (!categoria) {
      throw erroDeCampo('categoriaId', 'Categoria não encontrada.');
    }

    const itensDoPedido = dto.itens ?? [];
    this.exigirPreenchimento(categoria, itensDoPedido, !!dto.localizacao);
    const linhas = await this.montarLinhas(
      itensDoPedido,
      categoria.id,
      categoria.tipo,
    );

    const id = await this.dataSource.transaction(async (em) => {
      const pedido = em.create(Pedido, {
        categoriaId: categoria.id,
        autorId: autor.id,
        titulo: dto.titulo,
        descricao: dto.descricao ?? null,
        dataDesejada: dto.dataDesejada ?? null,
        status: StatusPedido.SOLICITADO,
        localizacao: dto.localizacao
          ? em.create(Localizacao, dto.localizacao)
          : null,
        itens: linhas.map((l) => em.create(PedidoItem, l)),
      });
      const salvo = await em.save(pedido);
      await em.save(
        em.create(HistoricoStatus, {
          pedidoId: salvo.id,
          statusAnterior: null,
          statusNovo: StatusPedido.SOLICITADO,
          observacao: null,
          responsavelId: autor.id,
        }),
      );
      return salvo.id;
    });

    return this.buscarUm(id, autor);
  }

  async atualizar(
    id: string,
    dto: AtualizarPedidoDto,
    usuario: Usuario,
  ): Promise<PedidoResposta> {
    const pedido = await this.obterDoUsuario(id, usuario);
    this.exigirDono(pedido, usuario);
    if (pedido.status !== StatusPedido.SOLICITADO) {
      throw new ConflictException(MENSAGEM_SO_SOLICITADO);
    }

    // As regras por tipo valem para o pedido já com as mudanças aplicadas.
    const itensDoPedido = dto.itens ?? pedido.itens;
    const temLocalizacao =
      dto.localizacao !== undefined ? !!dto.localizacao : !!pedido.localizacao;
    this.exigirPreenchimento(pedido.categoria, itensDoPedido, temLocalizacao);
    const linhas = dto.itens
      ? await this.montarLinhas(
          dto.itens,
          pedido.categoriaId,
          pedido.categoria.tipo,
        )
      : null;

    await this.dataSource.transaction(async (em) => {
      if (dto.titulo !== undefined) pedido.titulo = dto.titulo;
      if (dto.descricao !== undefined) pedido.descricao = dto.descricao;
      if (dto.dataDesejada !== undefined) {
        pedido.dataDesejada = dto.dataDesejada;
      }

      if (dto.localizacao) {
        if (pedido.localizacao) {
          Object.assign(pedido.localizacao, dto.localizacao);
        } else {
          pedido.localizacao = em.create(Localizacao, dto.localizacao);
        }
      }

      // A localização nova ou alterada é salva em cascata junto com o pedido.
      await em.save(pedido);

      if (linhas) {
        await em.delete(PedidoItem, { pedidoId: id });
        await em.save(
          PedidoItem,
          linhas.map((l) => em.create(PedidoItem, { ...l, pedidoId: id })),
        );
      }
    });

    return this.buscarUm(id, usuario);
  }

  async remover(id: string, usuario: Usuario): Promise<void> {
    const pedido = await this.obterDoUsuario(id, usuario);
    this.exigirDono(pedido, usuario);
    if (pedido.status !== StatusPedido.SOLICITADO) {
      throw new ConflictException(MENSAGEM_SO_SOLICITADO);
    }
    await this.dataSource.transaction(async (em) => {
      // Itens e histórico caem junto (CASCADE); a localização é do pedido.
      await em.delete(Pedido, { id });
      if (pedido.localizacaoId) {
        await em.delete(Localizacao, { id: pedido.localizacaoId });
      }
    });
  }

  // Quem muda o status é o usuário logado (fica no histórico como responsável).
  async alterarStatus(
    id: string,
    dto: AlterarStatusDto,
    responsavel: Usuario,
  ): Promise<PedidoResposta> {
    const pedido = await this.obterDoUsuario(id, responsavel);

    const semPermissao = validarPermissao(
      dto.status,
      responsavel.papel,
      responsavel.id === pedido.autorId,
    );
    if (semPermissao) {
      throw new ForbiddenException(semPermissao);
    }

    const transicaoInvalida = validarTransicao(
      pedido.status,
      dto.status,
      pedido.categoria.tipo,
    );
    if (transicaoInvalida) {
      throw erroDeCampo('status', transicaoInvalida);
    }
    if (dto.status === StatusPedido.NEGADO && !dto.observacao) {
      throw erroDeCampo('observacao', 'Informe o motivo ao negar um pedido.');
    }

    await this.dataSource.transaction(async (em) => {
      await em.update(Pedido, { id }, { status: dto.status });
      await em.save(
        em.create(HistoricoStatus, {
          pedidoId: id,
          statusAnterior: pedido.status,
          statusNovo: dto.status,
          observacao: dto.observacao ?? null,
          responsavelId: responsavel.id,
        }),
      );
    });

    return this.buscarUm(id, responsavel);
  }

  async historico(id: string, usuario: Usuario): Promise<HistoricoResposta[]> {
    await this.obterDoUsuario(id, usuario);
    const registros = await this.historicos.find({
      where: { pedidoId: id },
      relations: { responsavel: true },
      order: { id: 'ASC' },
    });
    return registros.map((registro) => HistoricoResposta.de(registro));
  }

  // Controle de acesso por dono: pedido de outro morador responde 404, como se
  // não existisse (não revela que o id é válido). A Associação vê todos.
  private async obterDoUsuario(id: string, usuario: Usuario): Promise<Pedido> {
    const pedido = await this.obter(id);
    if (
      usuario.papel === PapelUsuario.MORADOR &&
      pedido.autorId !== usuario.id
    ) {
      throw new NotFoundException('Pedido não encontrado.');
    }
    return pedido;
  }

  // Reescrever ou apagar um pedido é do autor. A Associação responde ao pedido
  // (muda o status), mas não altera o que o morador pediu.
  private exigirDono(pedido: Pedido, usuario: Usuario): void {
    if (pedido.autorId !== usuario.id) {
      throw new ForbiddenException(
        'Você não tem permissão para realizar esta operação.',
      );
    }
  }

  private async obter(id: string): Promise<Pedido> {
    const pedido = await this.pedidos.findOne({
      where: { id },
      relations: {
        categoria: true,
        autor: true,
        localizacao: true,
        itens: { item: true },
      },
      order: { itens: { id: 'ASC' } },
    });
    if (!pedido) {
      throw new NotFoundException('Pedido não encontrado.');
    }
    return pedido;
  }

  private exigirPreenchimento(
    categoria: Categoria,
    itens: { quantidade?: number | null; unidade?: string | null }[],
    temLocalizacao: boolean,
  ): void {
    const erros = validarPreenchimento({
      tipo: categoria.tipo,
      itens,
      temLocalizacao,
    });
    if (Object.keys(erros).length > 0) {
      throw new BadRequestException(erros);
    }
  }

  // Confere o catálogo e usa sua unidade padrão quando há quantidade.
  private async montarLinhas(
    itens: ItemDoPedidoDto[],
    categoriaId: string,
    tipo: Categoria['tipo'],
  ): Promise<
    {
      itemId: string;
      quantidade: number | null;
      unidade: string | null;
    }[]
  > {
    if (itens.length === 0) {
      return [];
    }
    const ids = itens.map((i) => i.itemId);
    if (new Set(ids).size !== ids.length) {
      throw erroDeCampo('itens', 'O mesmo item aparece mais de uma vez.');
    }
    const catalogo = await this.itens.findBy({ id: In(ids) });
    const porId = new Map(catalogo.map((i) => [i.id, i]));
    const ausentes = ids.filter((id) => !porId.has(id));
    if (ausentes.length > 0) {
      throw erroDeCampo(
        'itens',
        `Item(ns) não encontrado(s) no catálogo: ${ausentes.join(', ')}.`,
      );
    }
    const deOutraCategoria = ids.filter(
      (id) => porId.get(id)?.categoriaId !== categoriaId,
    );
    if (deOutraCategoria.length > 0) {
      throw erroDeCampo(
        'itens',
        `Item(ns) não pertencem à categoria selecionada: ${deOutraCategoria.join(', ')}.`,
      );
    }
    return itens.map((i) => ({
      itemId: i.itemId,
      quantidade:
        tipo === TipoCategoria.DOCUMENTO ? null : (i.quantidade ?? null),
      unidade:
        tipo === TipoCategoria.DOCUMENTO
          ? null
          : i.quantidade == null
            ? null
            : porId.get(i.itemId)!.unidadePadrao,
    }));
  }
}

function erroDeCampo(campo: string, mensagem: string): BadRequestException {
  return new BadRequestException({ [campo]: [mensagem] });
}

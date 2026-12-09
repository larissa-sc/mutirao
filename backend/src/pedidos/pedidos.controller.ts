import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UsuarioAtual } from '../auth/decoradores.js';
import { paginaResposta } from '../common/paginacao.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import {
  AlterarStatusDto,
  AtualizarPedidoDto,
  CriarPedidoDto,
  HistoricoResposta,
  ListarPedidosDto,
  PedidoResposta,
} from './pedido.dto.js';
import { PedidosService } from './pedidos.service.js';

class PaginaPedidos extends paginaResposta(PedidoResposta) {}

// Toda rota daqui exige login. O morador só enxerga e mexe nos próprios
// pedidos (de outro morador responde 404); a Associação vê todos.
@ApiTags('pedidos')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller('pedidos')
export class PedidosController {
  constructor(private readonly pedidos: PedidosService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lista os pedidos (paginada, com filtros). O morador vê só os seus.',
  })
  @ApiOkResponse({ type: PaginaPedidos })
  @ApiBadRequestResponse({
    description: 'Parâmetros de paginação ou busca inválidos',
  })
  listar(@Query() filtros: ListarPedidosDto, @UsuarioAtual() usuario: Usuario) {
    return this.pedidos.listar(filtros, usuario);
  }

  @Get(':id')
  @ApiOkResponse({ type: PedidoResposta })
  @ApiBadRequestResponse({ description: 'O id não é um UUID' })
  @ApiNotFoundResponse({
    description: 'Pedido não encontrado (ou de outro morador)',
  })
  buscarUm(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioAtual() usuario: Usuario,
  ) {
    return this.pedidos.buscarUm(id, usuario);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Cria um pedido de material, serviço de máquina ou declaração. O autor é o usuário logado.',
  })
  @ApiCreatedResponse({ type: PedidoResposta })
  @ApiBadRequestResponse({
    description: 'Campos inválidos ou incompatíveis com o tipo da categoria',
  })
  criar(@Body() dto: CriarPedidoDto, @UsuarioAtual() usuario: Usuario) {
    return this.pedidos.criar(dto, usuario);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Altera o pedido (só o autor, e só enquanto "solicitado")',
  })
  @ApiOkResponse({ type: PedidoResposta })
  @ApiBadRequestResponse({ description: 'Entrada ou id inválido' })
  @ApiForbiddenResponse({ description: 'Só o autor altera o pedido' })
  @ApiNotFoundResponse({
    description: 'Pedido não encontrado (ou de outro morador)',
  })
  @ApiConflictResponse({ description: 'O pedido já saiu de "solicitado"' })
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarPedidoDto,
    @UsuarioAtual() usuario: Usuario,
  ) {
    return this.pedidos.atualizar(id, dto, usuario);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Apaga o pedido (só o autor, e só enquanto "solicitado")',
  })
  @ApiNoContentResponse({ description: 'Pedido removido' })
  @ApiBadRequestResponse({ description: 'O id não é um UUID' })
  @ApiForbiddenResponse({ description: 'Só o autor apaga o pedido' })
  @ApiNotFoundResponse({
    description: 'Pedido não encontrado (ou de outro morador)',
  })
  @ApiConflictResponse({ description: 'O pedido já saiu de "solicitado"' })
  remover(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioAtual() usuario: Usuario,
  ) {
    return this.pedidos.remover(id, usuario);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary:
      'Altera o status, respeitando as transições. A Associação faz qualquer mudança válida; o morador só cancela o próprio pedido.',
  })
  @ApiOkResponse({ type: PedidoResposta })
  @ApiBadRequestResponse({
    description: 'Transição inválida, motivo ausente ou id inválido',
  })
  @ApiForbiddenResponse({ description: 'Sem permissão para esta mudança' })
  @ApiNotFoundResponse({
    description: 'Pedido não encontrado (ou de outro morador)',
  })
  alterarStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AlterarStatusDto,
    @UsuarioAtual() usuario: Usuario,
  ) {
    return this.pedidos.alterarStatus(id, dto, usuario);
  }

  @Get(':id/historico')
  @ApiOkResponse({ type: [HistoricoResposta] })
  @ApiBadRequestResponse({ description: 'O id não é um UUID' })
  @ApiNotFoundResponse({
    description: 'Pedido não encontrado (ou de outro morador)',
  })
  historico(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioAtual() usuario: Usuario,
  ) {
    return this.pedidos.historico(id, usuario);
  }
}

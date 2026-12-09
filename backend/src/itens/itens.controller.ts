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
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Papeis } from '../auth/decoradores.js';
import { paginaResposta } from '../common/paginacao.js';
import { PapelUsuario } from '../usuarios/papel-usuario.enum.js';
import {
  AtualizarItemDto,
  CriarItemDto,
  ItemResposta,
  ListarItensDto,
} from './item.dto.js';
import { ItensService } from './itens.service.js';

class PaginaItens extends paginaResposta(ItemResposta) {}

@ApiTags('itens')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller('itens')
export class ItensController {
  constructor(private readonly itens: ItensService) {}

  @Get()
  @ApiOperation({ summary: 'Lista os itens do catálogo (paginada)' })
  @ApiOkResponse({ type: PaginaItens })
  listar(@Query() filtros: ListarItensDto) {
    return this.itens.listar(filtros);
  }

  @Get(':id')
  @ApiOkResponse({ type: ItemResposta })
  @ApiNotFoundResponse({ description: 'Item não encontrado' })
  buscarUm(@Param('id', ParseUUIDPipe) id: string) {
    return this.itens.buscarUm(id);
  }

  @Post()
  @Papeis(PapelUsuario.ASSOCIACAO)
  @ApiForbiddenResponse({ description: 'Somente a Associação' })
  @HttpCode(201)
  @ApiCreatedResponse({ type: ItemResposta })
  @ApiConflictResponse({ description: 'Já existe um item com esse nome' })
  criar(@Body() dto: CriarItemDto) {
    return this.itens.criar(dto);
  }

  @Patch(':id')
  @Papeis(PapelUsuario.ASSOCIACAO)
  @ApiForbiddenResponse({ description: 'Somente a Associação' })
  @ApiOkResponse({ type: ItemResposta })
  @ApiNotFoundResponse({ description: 'Item não encontrado' })
  @ApiConflictResponse({
    description: 'Nome repetido ou item associado a pedidos',
  })
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarItemDto,
  ) {
    return this.itens.atualizar(id, dto);
  }

  @Delete(':id')
  @Papeis(PapelUsuario.ASSOCIACAO)
  @ApiForbiddenResponse({ description: 'Somente a Associação' })
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Item removido' })
  @ApiNotFoundResponse({ description: 'Item não encontrado' })
  @ApiConflictResponse({ description: 'O item já foi pedido' })
  remover(@Param('id', ParseUUIDPipe) id: string) {
    return this.itens.remover(id);
  }
}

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
  AtualizarCategoriaDto,
  CategoriaResposta,
  CriarCategoriaDto,
  ListarCategoriasDto,
} from './categoria.dto.js';
import { CategoriasService } from './categorias.service.js';

class PaginaCategorias extends paginaResposta(CategoriaResposta) {}

@ApiTags('categorias')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller('categorias')
export class CategoriasController {
  constructor(private readonly categorias: CategoriasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as categorias (paginada)' })
  @ApiOkResponse({ type: PaginaCategorias })
  listar(@Query() filtros: ListarCategoriasDto) {
    return this.categorias.listar(filtros);
  }

  @Get(':id')
  @ApiOkResponse({ type: CategoriaResposta })
  @ApiNotFoundResponse({ description: 'Categoria não encontrada' })
  buscarUm(@Param('id', ParseUUIDPipe) id: string) {
    return this.categorias.buscarUm(id);
  }

  @Post()
  @Papeis(PapelUsuario.ASSOCIACAO)
  @ApiForbiddenResponse({ description: 'Somente a Associação' })
  @HttpCode(201)
  @ApiCreatedResponse({ type: CategoriaResposta })
  @ApiConflictResponse({ description: 'Já existe uma categoria com esse nome' })
  criar(@Body() dto: CriarCategoriaDto) {
    return this.categorias.criar(dto);
  }

  @Patch(':id')
  @Papeis(PapelUsuario.ASSOCIACAO)
  @ApiForbiddenResponse({ description: 'Somente a Associação' })
  @ApiOkResponse({ type: CategoriaResposta })
  @ApiNotFoundResponse({ description: 'Categoria não encontrada' })
  @ApiConflictResponse({ description: 'Nome repetido ou categoria em uso' })
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarCategoriaDto,
  ) {
    return this.categorias.atualizar(id, dto);
  }

  @Delete(':id')
  @Papeis(PapelUsuario.ASSOCIACAO)
  @ApiForbiddenResponse({ description: 'Somente a Associação' })
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Categoria removida' })
  @ApiNotFoundResponse({ description: 'Categoria não encontrada' })
  @ApiConflictResponse({ description: 'A categoria já tem pedidos ou itens' })
  remover(@Param('id', ParseUUIDPipe) id: string) {
    return this.categorias.remover(id);
  }
}

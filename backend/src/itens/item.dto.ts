import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { PaginacaoDto } from '../common/paginacao.js';
import type { Item } from './item.entity.js';

export class CriarItemDto {
  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000001',
    description: 'Categoria à qual o item pertence',
  })
  @IsUUID()
  categoriaId: string;

  @ApiProperty({ example: 'Semente de milho' })
  @IsString()
  @Length(1, 120)
  nome: string;

  @ApiProperty({ example: 'kg', description: 'Unidade sugerida no pedido' })
  @IsString()
  @Length(1, 30)
  unidadePadrao: string;
}

// PATCH: tudo opcional, validações preservadas.
export class AtualizarItemDto extends PartialType(CriarItemDto) {}

export class ListarItensDto extends PaginacaoDto {
  @ApiPropertyOptional({ description: 'Busca no nome' })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  q?: string;
}

export class ItemResposta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) categoriaId: string;
  @ApiProperty() nome: string;
  @ApiProperty() unidadePadrao: string;

  static de(item: Item): ItemResposta {
    const r = new ItemResposta();
    r.id = item.id;
    r.categoriaId = item.categoriaId;
    r.nome = item.nome;
    r.unidadePadrao = item.unidadePadrao;
    return r;
  }
}

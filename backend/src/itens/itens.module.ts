import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Categoria } from '../categorias/categoria.entity.js';
import { PedidoItem } from '../pedidos/pedido-item.entity.js';
import { Item } from './item.entity.js';
import { ItensController } from './itens.controller.js';
import { ItensService } from './itens.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Categoria, Item, PedidoItem])],
  controllers: [ItensController],
  providers: [ItensService],
})
export class ItensModule {}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Item } from '../itens/item.entity.js';
import { Pedido } from '../pedidos/pedido.entity.js';
import { Categoria } from './categoria.entity.js';
import { CategoriasController } from './categorias.controller.js';
import { CategoriasService } from './categorias.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Categoria, Item, Pedido])],
  controllers: [CategoriasController],
  providers: [CategoriasService],
})
export class CategoriasModule {}

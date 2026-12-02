import {
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Item } from '../itens/item.entity.js';
import { Pedido } from '../pedidos/pedido.entity.js';
import { TipoCategoria } from './tipo-categoria.enum.js';

@Entity('categorias')
export class Categoria {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 80, unique: true })
  nome: string;

  // Define as regras de preenchimento do pedido (material, serviço ou documento).
  @Column({ type: 'simple-enum', enum: TipoCategoria })
  tipo: TipoCategoria;

  @OneToMany(() => Pedido, (pedido) => pedido.categoria)
  pedidos: Relation<Pedido[]>;

  @OneToMany(() => Item, (item) => item.categoria)
  itens: Relation<Item[]>;
}

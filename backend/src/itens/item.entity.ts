import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Categoria } from '../categorias/categoria.entity.js';
import { PedidoItem } from '../pedidos/pedido-item.entity.js';

// Catálogo do que a Associação pode atender (sementes, adubo, ferramentas...).
@Entity('itens')
export class Item {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Categoria, (categoria) => categoria.itens, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'categoriaId' })
  categoria: Relation<Categoria>;

  @Column({ type: 'uuid' })
  categoriaId: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  nome: string;

  // Unidade sugerida no pedido (kg, saco, unidade...).
  @Column({ type: 'varchar', length: 30 })
  unidadePadrao: string;

  @OneToMany(() => PedidoItem, (linha) => linha.item)
  pedidos: Relation<PedidoItem[]>;
}

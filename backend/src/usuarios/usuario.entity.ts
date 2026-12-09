import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { HistoricoStatus } from '../pedidos/historico-status.entity.js';
import { Pedido } from '../pedidos/pedido.entity.js';
import { PapelUsuario } from './papel-usuario.enum.js';

@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn()
  id: number;

  // Hash Argon2id da senha. `select: false`: nunca vem numa consulta comum, só
  // quando o login pede explicitamente (addSelect). Nunca sai na API.
  @Column({ type: 'varchar', length: 255, select: false })
  senhaHash: string;

  @Column({ type: 'varchar', length: 120 })
  nome: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Column({
    type: 'simple-enum',
    enum: PapelUsuario,
    default: PapelUsuario.MORADOR,
  })
  papel: PapelUsuario;

  @CreateDateColumn({ type: 'timestamptz' })
  dataCriacao: Date;

  @OneToMany(() => Pedido, (pedido) => pedido.autor)
  pedidos: Relation<Pedido[]>;

  @OneToMany(() => HistoricoStatus, (historico) => historico.responsavel)
  alteracoesDeStatus: Relation<HistoricoStatus[]>;
}

import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PapelUsuario } from '../usuarios/papel-usuario.enum.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { PAPEIS_PERMITIDOS, ROTA_PUBLICA } from './decoradores.js';
import type { Requisicao } from './requisicao.js';

// Guard global: sem login não entra, a não ser que a rota seja @Publico().
// Carrega o usuário do banco a cada requisição (o papel é sempre o atual).
@Injectable()
export class SessaoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const publica = this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (publica) {
      return true;
    }

    const requisicao = contexto.switchToHttp().getRequest<Requisicao>();
    const usuarioId = requisicao.session?.usuarioId;
    if (usuarioId === undefined) {
      throw new UnauthorizedException('Faça login para continuar.');
    }

    const usuario = await this.usuarios.findOneBy({ id: usuarioId });
    if (!usuario) {
      throw new UnauthorizedException('Sessão inválida. Faça login de novo.');
    }
    requisicao.usuario = usuario;
    return true;
  }
}

// Guard global: confere o papel exigido por @Papeis(...). Roda depois do
// SessaoGuard, então o usuário já está na requisição.
@Injectable()
export class PapeisGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const exigidos = this.reflector.getAllAndOverride<PapelUsuario[]>(
      PAPEIS_PERMITIDOS,
      [contexto.getHandler(), contexto.getClass()],
    );
    if (!exigidos?.length) {
      return true;
    }
    const usuario = contexto.switchToHttp().getRequest<Requisicao>().usuario;
    if (!usuario || !exigidos.includes(usuario.papel)) {
      throw new ForbiddenException(
        'Você não tem permissão para realizar esta operação.',
      );
    }
    return true;
  }
}

import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { PapelUsuario } from '../usuarios/papel-usuario.enum.js';
import type { Usuario } from '../usuarios/usuario.entity.js';
import type { Requisicao } from './requisicao.js';

export const ROTA_PUBLICA = 'rotaPublica';
export const PAPEIS_PERMITIDOS = 'papeisPermitidos';

// Por padrão TODA rota exige login. Só o que for marcado com @Publico() abre.
export const Publico = () => SetMetadata(ROTA_PUBLICA, true);

// Restringe a rota a certos papéis (ex.: @Papeis(PapelUsuario.ASSOCIACAO)).
export const Papeis = (...papeis: PapelUsuario[]) =>
  SetMetadata(PAPEIS_PERMITIDOS, papeis);

// O usuário logado, já carregado do banco pelo SessaoGuard.
export const UsuarioAtual = createParamDecorator(
  (_dados: unknown, contexto: ExecutionContext): Usuario | undefined =>
    contexto.switchToHttp().getRequest<Requisicao>().usuario,
);

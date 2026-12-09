import 'reflect-metadata';
import {
  type ExecutionContext,
  ForbiddenException,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Repository } from 'typeorm';
import { PapelUsuario } from '../usuarios/papel-usuario.enum.js';
import type { Usuario } from '../usuarios/usuario.entity.js';
import { PAPEIS_PERMITIDOS, ROTA_PUBLICA } from './decoradores.js';
import type { Requisicao } from './requisicao.js';
import { PapeisGuard, SessaoGuard } from './sessao.guard.js';

function contexto(
  requisicao: Partial<Requisicao>,
  handler: () => void,
): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => requisicao }),
    getHandler: () => handler,
    getClass: () => class Controller {},
  } as unknown as ExecutionContext;
}

function usuario(papel: PapelUsuario): Usuario {
  return { id: 7, nome: 'Fulano', email: 'f@e.com', papel } as Usuario;
}

describe('SessaoGuard (quem não fez login não entra)', () => {
  const reflector = new Reflector();
  const findOneBy = vi.fn();
  const guard = new SessaoGuard(reflector, {
    findOneBy,
  } as unknown as Repository<Usuario>);

  function rota(publica = false) {
    const handler = () => {};
    if (publica) SetMetadata(ROTA_PUBLICA, true)(handler);
    return handler;
  }

  beforeEach(() => findOneBy.mockReset());

  it('deixa passar a rota marcada como @Publico, sem sessão', async () => {
    const requisicao = { session: {} } as Partial<Requisicao>;
    await expect(
      guard.canActivate(contexto(requisicao, rota(true))),
    ).resolves.toBe(true);
    expect(findOneBy).not.toHaveBeenCalled();
  });

  it('nega com 401 quando não há sessão (a rota exige login por padrão)', async () => {
    const requisicao = { session: {} } as Partial<Requisicao>;
    await expect(
      guard.canActivate(contexto(requisicao, rota())),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('nega com 401 quando a sessão aponta para um usuário que não existe mais', async () => {
    findOneBy.mockResolvedValue(null);
    const requisicao = { session: { usuarioId: 99 } } as Partial<Requisicao>;
    await expect(
      guard.canActivate(contexto(requisicao, rota())),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findOneBy).toHaveBeenCalledWith({ id: 99 });
  });

  it('com sessão válida, deixa passar e põe o usuário atual na requisição', async () => {
    const morador = usuario(PapelUsuario.MORADOR);
    findOneBy.mockResolvedValue(morador);
    const requisicao = { session: { usuarioId: 7 } } as Partial<Requisicao>;
    await expect(guard.canActivate(contexto(requisicao, rota()))).resolves.toBe(
      true,
    );
    expect(requisicao.usuario).toBe(morador);
  });
});

describe('PapeisGuard (papel × rota)', () => {
  const guard = new PapeisGuard(new Reflector());

  function rotaComPapeis(...papeis: PapelUsuario[]) {
    const handler = () => {};
    if (papeis.length) SetMetadata(PAPEIS_PERMITIDOS, papeis)(handler);
    return handler;
  }

  it('sem @Papeis, qualquer usuário logado passa', () => {
    const requisicao = {
      usuario: usuario(PapelUsuario.MORADOR),
    } as Partial<Requisicao>;
    expect(guard.canActivate(contexto(requisicao, rotaComPapeis()))).toBe(true);
  });

  it('morador numa rota só da Associação recebe 403', () => {
    const requisicao = {
      usuario: usuario(PapelUsuario.MORADOR),
    } as Partial<Requisicao>;
    expect(() =>
      guard.canActivate(
        contexto(requisicao, rotaComPapeis(PapelUsuario.ASSOCIACAO)),
      ),
    ).toThrow(ForbiddenException);
  });

  it('a Associação passa numa rota só dela', () => {
    const requisicao = {
      usuario: usuario(PapelUsuario.ASSOCIACAO),
    } as Partial<Requisicao>;
    expect(
      guard.canActivate(
        contexto(requisicao, rotaComPapeis(PapelUsuario.ASSOCIACAO)),
      ),
    ).toBe(true);
  });

  it('sem usuário na requisição, uma rota restrita é negada', () => {
    expect(() =>
      guard.canActivate(contexto({}, rotaComPapeis(PapelUsuario.ASSOCIACAO))),
    ).toThrow(ForbiddenException);
  });
});

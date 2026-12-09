import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import type { Usuario } from '../usuarios/usuario.entity.js';
import { CadastrarDto, LoginDto, UsuarioResposta } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { Publico, UsuarioAtual } from './decoradores.js';
import type { Requisicao } from './requisicao.js';

export const NOME_DO_COOKIE = 'mutirao.sid';

// Gera um id de sessão novo ao entrar: impede a fixação de sessão (alguém
// que já conhecia o id antigo não herda o login).
function regenerar(requisicao: Requisicao): Promise<void> {
  return new Promise((resolver, rejeitar) =>
    requisicao.session.regenerate((erro) =>
      erro ? rejeitar(erro) : resolver(),
    ),
  );
}

function destruir(requisicao: Requisicao): Promise<void> {
  return new Promise((resolver, rejeitar) =>
    requisicao.session.destroy((erro) => (erro ? rejeitar(erro) : resolver())),
  );
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // Limite de tentativas por IP (LIMITE_TENTATIVAS_LOGIN por minuto): protege
  // contra tentativa de adivinhar senha e contra criação de contas em massa.
  @Post('cadastro')
  @Publico()
  @UseGuards(ThrottlerGuard)
  @HttpCode(201)
  @ApiOperation({ summary: 'Cria uma conta de morador e já entra no sistema' })
  @ApiCreatedResponse({ type: UsuarioResposta })
  @ApiBadRequestResponse({ description: 'Entrada inválida (ex.: senha fraca)' })
  @ApiConflictResponse({ description: 'Já existe uma conta com esse e-mail' })
  @ApiTooManyRequestsResponse({ description: 'Muitas tentativas' })
  async cadastrar(
    @Body() dto: CadastrarDto,
    @Req() requisicao: Requisicao,
  ): Promise<UsuarioResposta> {
    const usuario = await this.auth.cadastrar(dto);
    await regenerar(requisicao);
    requisicao.session.usuarioId = usuario.id;
    return UsuarioResposta.de(usuario);
  }

  @Post('login')
  @Publico()
  @UseGuards(ThrottlerGuard)
  @HttpCode(200)
  @ApiOperation({ summary: 'Entra no sistema (cria a sessão, em cookie)' })
  @ApiOkResponse({ type: UsuarioResposta })
  @ApiBadRequestResponse({ description: 'Entrada inválida' })
  @ApiUnauthorizedResponse({ description: 'E-mail ou senha incorretos' })
  @ApiTooManyRequestsResponse({ description: 'Muitas tentativas de login' })
  async entrar(
    @Body() dto: LoginDto,
    @Req() requisicao: Requisicao,
  ): Promise<UsuarioResposta> {
    const usuario = await this.auth.autenticar(dto);
    await regenerar(requisicao);
    requisicao.session.usuarioId = usuario.id;
    return UsuarioResposta.de(usuario);
  }

  @Post('logout')
  @HttpCode(204)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Sai do sistema (apaga a sessão)' })
  @ApiNoContentResponse({ description: 'Sessão encerrada' })
  @ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
  async sair(
    @Req() requisicao: Requisicao,
    @Res({ passthrough: true }) resposta: Response,
  ): Promise<void> {
    await destruir(requisicao);
    resposta.clearCookie(NOME_DO_COOKIE);
  }

  @Get('eu')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Dados do usuário logado' })
  @ApiOkResponse({ type: UsuarioResposta })
  @ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
  eu(@UsuarioAtual() usuario: Usuario): UsuarioResposta {
    return UsuarioResposta.de(usuario);
  }
}

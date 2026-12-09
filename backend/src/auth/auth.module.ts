import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Usuario } from '../usuarios/usuario.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PoolDeSessao } from './pool-de-sessao.js';
import { PapeisGuard, SessaoGuard } from './sessao.guard.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario]),
    // O limite vale só onde o ThrottlerGuard é aplicado (cadastro e login).
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: 60_000,
            limit: Number(config.get('LIMITE_TENTATIVAS_LOGIN') ?? 5),
          },
        ],
        errorMessage: 'Muitas tentativas. Aguarde um minuto e tente de novo.',
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PoolDeSessao,
    // A ordem importa: primeiro confere o login, depois o papel.
    { provide: APP_GUARD, useClass: SessaoGuard },
    { provide: APP_GUARD, useClass: PapeisGuard },
  ],
  exports: [PoolDeSessao],
})
export class AuthModule {}

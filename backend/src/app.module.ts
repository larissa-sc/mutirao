import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module.js';
import { CategoriasModule } from './categorias/categorias.module.js';
import { ENTIDADES } from './database/entidades.js';
import { HealthController } from './health/health.controller.js';
import { ItensModule } from './itens/itens.module.js';
import { PedidosModule } from './pedidos/pedidos.module.js';
import { configObserve, ObserveModule } from './observe.js';

@Module({
  imports: [
    // Telemetria (NestJS Observe): só entra quando OBSERVE_APP_KEY e
    // OBSERVE_APP_SECRET existem. Sem as duas, a API sobe normalmente.
    ...(configObserve ? [ObserveModule.forRoot(configObserve)] : []),
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        // Sem DATABASE_URL a API não sobe: erro claro em vez de falha obscura.
        url: config.getOrThrow<string>('DATABASE_URL'),
        ssl:
          config.get('DB_SSL') === 'true'
            ? { rejectUnauthorized: false }
            : false,
        entities: ENTIDADES,
        // O banco só muda por migração (npm run migration:run).
        synchronize: false,
        logging: config.get('TYPEORM_LOGGING') === 'true',
        migrations: ['dist/migracoes/*.js'],
      }),
    }),
    AuthModule,
    CategoriasModule,
    ItensModule,
    PedidosModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

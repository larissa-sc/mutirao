import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';

// Conexões do PostgreSQL usadas só pelo armazenamento das sessões. É um
// provider (e não uma variável solta) para o Nest fechar o pool no
// encerramento da aplicação, inclusive nos testes.
@Injectable()
export class PoolDeSessao implements OnModuleDestroy {
  readonly pool: pg.Pool;

  constructor(config: ConfigService) {
    this.pool = new pg.Pool({
      connectionString: config.getOrThrow<string>('DATABASE_URL'),
      ssl:
        config.get('DB_SSL') === 'true' ? { rejectUnauthorized: false } : false,
      max: 3,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}

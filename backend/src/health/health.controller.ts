import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Publico } from '../auth/decoradores.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  // Confere que a API está de pé e que o banco responde. Público: é o que a
  // plataforma de deploy chama para saber se a API está viva.
  @Get()
  @Publico()
  @ApiOkResponse({ description: 'API e banco funcionando' })
  async verificar() {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('Banco de dados indisponível.');
    }
    return { status: 'ok', banco: 'ok' };
  }
}

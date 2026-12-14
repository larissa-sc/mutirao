import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configurarApp, configurarDocumentacao } from './configurar-app.js';
import { configObserve, ObserveInstrument } from './observe.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // A instrumentação só é ligada junto com o módulo (chave e segredo).
    instrument: configObserve ? ObserveInstrument : undefined,
  });
  configurarApp(app);
  configurarDocumentacao(app);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

import { createObserveModule } from '@nestjs/observe';

// O .env precisa estar carregado antes de ler a chave e o segredo (este arquivo
// é importado antes do ConfigModule). Não sobrescreve variáveis já definidas.
try {
  process.loadEnvFile();
} catch {
  // Sem arquivo .env (ex.: produção, onde as variáveis vêm da plataforma).
}

export interface ConfigObserve {
  appKey: string;
  appSecret: string;
  serviceId: string;
}

// O Observe só liga quando a chave E o segredo existem. Faltando qualquer um
// (ou vazio), devolve null e a API sobe normalmente, sem telemetria.
export function lerConfigObserve(
  env: NodeJS.ProcessEnv = process.env,
): ConfigObserve | null {
  const appKey = env.OBSERVE_APP_KEY?.trim();
  const appSecret = env.OBSERVE_APP_SECRET?.trim();
  if (!appKey || !appSecret) {
    return null;
  }
  return {
    appKey,
    appSecret,
    serviceId: env.OBSERVE_SERVICE_ID?.trim() || 'mutirao-api',
  };
}

export const configObserve = lerConfigObserve();

export const { ObserveModule, ObserveInstrument } = createObserveModule();

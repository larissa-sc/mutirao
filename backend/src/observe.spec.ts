import { lerConfigObserve } from './observe.js';

describe('lerConfigObserve (o módulo só liga com chave e segredo)', () => {
  it('liga quando a chave e o segredo existem', () => {
    expect(
      lerConfigObserve({
        OBSERVE_APP_KEY: 'chave',
        OBSERVE_APP_SECRET: 'segredo',
      }),
    ).toEqual({
      appKey: 'chave',
      appSecret: 'segredo',
      serviceId: 'mutirao-api',
    });
  });

  it('usa OBSERVE_SERVICE_ID quando informado', () => {
    expect(
      lerConfigObserve({
        OBSERVE_APP_KEY: 'chave',
        OBSERVE_APP_SECRET: 'segredo',
        OBSERVE_SERVICE_ID: 'outro',
      })?.serviceId,
    ).toBe('outro');
  });

  it('não liga sem nenhuma das duas', () => {
    expect(lerConfigObserve({})).toBeNull();
  });

  it('não liga só com a chave', () => {
    expect(lerConfigObserve({ OBSERVE_APP_KEY: 'chave' })).toBeNull();
  });

  it('não liga só com o segredo', () => {
    expect(lerConfigObserve({ OBSERVE_APP_SECRET: 'segredo' })).toBeNull();
  });

  it('não liga com valores vazios ou só espaços', () => {
    expect(
      lerConfigObserve({ OBSERVE_APP_KEY: '  ', OBSERVE_APP_SECRET: 'x' }),
    ).toBeNull();
    expect(
      lerConfigObserve({ OBSERVE_APP_KEY: 'x', OBSERVE_APP_SECRET: '' }),
    ).toBeNull();
  });
});

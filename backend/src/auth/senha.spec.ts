import {
  conferirSenha,
  gerarHash,
  normalizarEmail,
  SENHA_NAO_DEFINIDA,
} from './senha.js';

describe('Senha (Argon2id)', () => {
  it('guarda a senha como hash argon2id, nunca em texto', async () => {
    const hash = await gerarHash('senha1234');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('senha1234');
  });

  it('a mesma senha gera hashes diferentes (sal aleatório)', async () => {
    const [a, b] = await Promise.all([
      gerarHash('senha1234'),
      gerarHash('senha1234'),
    ]);
    expect(a).not.toBe(b);
  });

  it('confere a senha certa e recusa a errada', async () => {
    const hash = await gerarHash('senha1234');
    await expect(conferirSenha(hash, 'senha1234')).resolves.toBe(true);
    await expect(conferirSenha(hash, 'senha12345')).resolves.toBe(false);
  });

  it('o marcador de "sem senha" e hashes malformados nunca conferem', async () => {
    await expect(conferirSenha(SENHA_NAO_DEFINIDA, '!')).resolves.toBe(false);
    await expect(conferirSenha('lixo', 'qualquer')).resolves.toBe(false);
  });
});

describe('E-mail', () => {
  it('normaliza para minúsculas e sem espaços, para o login não depender da caixa', () => {
    expect(normalizarEmail('  Maria.Silva@Exemplo.COM ')).toBe(
      'maria.silva@exemplo.com',
    );
  });
});

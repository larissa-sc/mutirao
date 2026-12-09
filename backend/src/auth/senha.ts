import argon2 from 'argon2';

// Marcador de usuário sem senha definida (veja a migração de autenticação).
// Não é um hash válido: o login com ele nunca confere.
export const SENHA_NAO_DEFINIDA = '!';

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Argon2id: o algoritmo recomendado pela OWASP para guardar senhas. O hash já
// leva o sal e os parâmetros dentro dele.
export function gerarHash(senha: string): Promise<string> {
  return argon2.hash(senha, { type: argon2.argon2id });
}

export async function conferirSenha(
  hash: string,
  senha: string,
): Promise<boolean> {
  try {
    return await argon2.verify(hash, senha);
  } catch {
    return false; // hash malformado (ex.: o marcador "!") nunca confere
  }
}

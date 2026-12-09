/**
 * Cria (ou promove) o primeiro usuário da Associação em um banco novo, por
 * exemplo o de produção. O cadastro pela API só cria moradores; este comando é
 * o único jeito de nascer um usuário com o papel ASSOCIACAO.
 *
 *     ASSOCIACAO_EMAIL=... ASSOCIACAO_NOME="..." ASSOCIACAO_SENHA=... \
 *       npm run associacao:criar:prod -w backend
 *
 * Nada fica escrito no código: tudo vem do ambiente. Se o e-mail já existe, o
 * usuário vira ASSOCIACAO e a senha é redefinida.
 */
import { gerarHash, normalizarEmail } from './auth/senha.js';
import dataSource from './data-source.js';
import { PapelUsuario } from './usuarios/papel-usuario.enum.js';
import { Usuario } from './usuarios/usuario.entity.js';

const { ASSOCIACAO_EMAIL, ASSOCIACAO_NOME, ASSOCIACAO_SENHA } = process.env;
if (!ASSOCIACAO_EMAIL || !ASSOCIACAO_NOME || !ASSOCIACAO_SENHA) {
  throw new Error(
    'Defina ASSOCIACAO_EMAIL, ASSOCIACAO_NOME e ASSOCIACAO_SENHA no ambiente.',
  );
}
if (ASSOCIACAO_SENHA.length < 12) {
  throw new Error(
    'Use uma senha de pelo menos 12 caracteres para a Associação.',
  );
}

const email = normalizarEmail(ASSOCIACAO_EMAIL);
const senhaHash = await gerarHash(ASSOCIACAO_SENHA);

await dataSource.initialize();
const repo = dataSource.getRepository(Usuario);
const existente = await repo.findOneBy({ email });
if (existente) {
  await repo.update(
    { id: existente.id },
    { papel: PapelUsuario.ASSOCIACAO, senhaHash },
  );
  console.log('Usuário existente promovido a ASSOCIACAO (senha redefinida).');
} else {
  await repo.save(
    repo.create({
      nome: ASSOCIACAO_NOME,
      email,
      papel: PapelUsuario.ASSOCIACAO,
      senhaHash,
    }),
  );
  console.log('Usuário da Associação criado.');
}
await dataSource.destroy();

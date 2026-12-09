import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PapelUsuario } from '../usuarios/papel-usuario.enum.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import type { CadastrarDto, LoginDto } from './auth.dto.js';
import {
  conferirSenha,
  gerarHash,
  normalizarEmail,
  SENHA_NAO_DEFINIDA,
} from './senha.js';

@Injectable()
export class AuthService {
  // Hash de uma senha que ninguém usa: serve para gastar o mesmo tempo quando
  // o e-mail não existe, para o tempo de resposta não revelar se ele existe.
  private readonly hashDeComparacao = gerarHash('senha-que-ninguem-usa-1');

  constructor(
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
  ) {}

  // Todo cadastro público cria um MORADOR. O papel não vem do cliente.
  async cadastrar(dto: CadastrarDto): Promise<Usuario> {
    const email = normalizarEmail(dto.email);
    if (await this.usuarios.existsBy({ email })) {
      throw new ConflictException('Já existe uma conta com esse e-mail.');
    }
    const salvo = await this.usuarios.save(
      this.usuarios.create({
        nome: dto.nome.trim(),
        email,
        papel: PapelUsuario.MORADOR,
        senhaHash: await gerarHash(dto.senha),
      }),
    );
    // Relê sem o hash: `senhaHash` não deve sair daqui.
    return this.usuarios.findOneByOrFail({ id: salvo.id });
  }

  // A mensagem é a mesma para e-mail inexistente e para senha errada: quem
  // erra não descobre se o e-mail está cadastrado.
  async autenticar(dto: LoginDto): Promise<Usuario> {
    const usuario = await this.usuarios
      .createQueryBuilder('u')
      .addSelect('u.senhaHash')
      .where('u.email = :email', { email: normalizarEmail(dto.email) })
      .getOne();

    const temSenha = !!usuario && usuario.senhaHash !== SENHA_NAO_DEFINIDA;
    const hash = temSenha ? usuario.senhaHash : await this.hashDeComparacao;
    const confere = await conferirSenha(hash, dto.senha);

    if (!usuario || !temSenha || !confere) {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }
    return this.usuarios.findOneByOrFail({ id: usuario.id });
  }
}

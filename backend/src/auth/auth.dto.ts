import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, Matches } from 'class-validator';
import { PapelUsuario } from '../usuarios/papel-usuario.enum.js';
import type { Usuario } from '../usuarios/usuario.entity.js';

export class CadastrarDto {
  @ApiProperty({ example: 'Maria Silva' })
  @IsString()
  @Length(1, 120)
  nome: string;

  @ApiProperty({ example: 'maria@exemplo.com' })
  @IsEmail()
  @Length(3, 255)
  email: string;

  @ApiProperty({
    minLength: 8,
    maxLength: 128,
    description: 'Pelo menos 8 caracteres, com letras e números',
    example: 'Mutirao2026',
  })
  @IsString()
  @Length(8, 128)
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, {
    message: 'A senha deve ter letras e números.',
  })
  senha: string;
}

export class LoginDto {
  @ApiProperty({ example: 'maria@exemplo.com' })
  @IsEmail()
  @Length(3, 255)
  email: string;

  @ApiProperty({ example: 'Mutirao2026' })
  @IsString()
  @Length(1, 128)
  senha: string;
}

// Nunca inclui a senha nem o hash.
export class UsuarioResposta {
  @ApiProperty() id: number;
  @ApiProperty() nome: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: PapelUsuario }) papel: PapelUsuario;

  static de(usuario: Usuario): UsuarioResposta {
    const r = new UsuarioResposta();
    r.id = usuario.id;
    r.nome = usuario.nome;
    r.email = usuario.email;
    r.papel = usuario.papel;
    return r;
  }
}

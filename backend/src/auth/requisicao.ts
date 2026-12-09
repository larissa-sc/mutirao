import type { Request } from 'express';
import type { Session, SessionData } from 'express-session';
import type { Usuario } from '../usuarios/usuario.entity.js';

// O que guardamos na sessão: só o id do usuário. O papel é lido do banco a
// cada requisição, então mudar o papel de alguém vale na hora.
declare module 'express-session' {
  interface SessionData {
    usuarioId: number;
  }
}

export interface Requisicao extends Request {
  session: Session & Partial<SessionData>;
  // Preenchido pelo SessaoGuard nas rotas que exigem login.
  usuario?: Usuario;
}

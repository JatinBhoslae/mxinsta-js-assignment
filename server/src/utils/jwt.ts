import jwt, { type SignOptions } from 'jsonwebtoken';
import { config } from '../config.js';

export interface JwtPayload {
  sub: string; // user id
  email: string;
  purpose?: string;
  jti?: string; // password-reset single-use token id
}

export function signToken(payload: JwtPayload, expiresIn?: string): string {
  const opts: SignOptions = { expiresIn: (expiresIn || config.jwt.expiresIn) as any };
  return jwt.sign(payload as any, config.jwt.secret, opts);
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, config.jwt.secret) as JwtPayload;
}

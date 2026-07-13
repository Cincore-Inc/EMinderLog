import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import type { ManageConfig } from "./config.js";

export type TokenUser = {
  userId: string;
  userName: string;
  displayName: string;
};

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function createToken(config: ManageConfig, user: TokenUser): string {
  return jwt.sign(
    {
      jti: randomUUID(),
      userId: user.userId,
      userName: user.userName,
      displayName: user.displayName
    },
    config.tokenSecret,
    { algorithm: "HS512", expiresIn: `${config.tokenExpireMinutes}m` }
  );
}

export function verifyToken(config: ManageConfig, token: string | undefined): TokenUser | null {
  if (!token) return null;
  const cleaned = token.startsWith("Bearer ") ? token.slice("Bearer ".length) : token;
  try {
    const decoded = jwt.verify(cleaned, config.tokenSecret) as TokenUser;
    return {
      userId: decoded.userId,
      userName: decoded.userName,
      displayName: decoded.displayName
    };
  } catch {
    return null;
  }
}

import type { UserPublic } from '../../shared/types';

declare global {
  namespace Express {
    interface Request {
      user?: UserPublic;
    }
  }
}

export {};

import type { User } from '../shared/domain/types.js';

export interface AuthState {
  user: User;
  csrfToken: string;
}

export interface HttpAppEnv {
  Variables: {
    auth: AuthState;
  };
}

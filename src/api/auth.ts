import { api } from './client'
import type { LoginRequest, MeUpdate, TokenResponse, User } from './types'

export const authApi = {
  /** Fails with 401 `totp_required` when 2FA is on and `totp_code` is missing. */
  login: (body: LoginRequest) => api<TokenResponse>('/auth/login', { body, noRefresh: true }),
  logout: () => api<void>('/auth/logout', { method: 'POST', noRefresh: true }),
  me: () => api<User>('/me'),
  updateMe: (body: MeUpdate) => api<User>('/me', { method: 'PATCH', body }),
}

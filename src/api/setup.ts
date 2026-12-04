import { api, apiLines } from './client'
import type {
  SetupCloudflare,
  SetupCloudflareTest,
  SetupRequest,
  SetupStatus,
  SetupStepMessage,
  SetupStepRequest,
  SetupZones,
  TokenResponse,
} from './types'

const codeHeader = (code?: string) => (code ? { 'X-BS-Setup-Code': code } : undefined)

export const setupApi = {
  status: () => api<SetupStatus>('/setup/status', { noRefresh: true }),
  /** 204 when the code is right (or not needed on loopback), 403 setup_code_required when not. */
  checkCode: (code?: string) =>
    api<void>('/setup/check-code', { method: 'POST', noRefresh: true, headers: codeHeader(code) }),
  /** Checks the token and lists its zones, plus the public IP the server guesses for itself. */
  cloudflareZones: (api_token: string, email: string, code?: string) =>
    api<SetupZones>('/setup/cloudflare/zones', { body: { api_token, email }, noRefresh: true, headers: codeHeader(code) }),
  /** Every check /setup/complete runs, without changing DNS. */
  testCloudflare: (body: SetupCloudflare, code?: string) =>
    api<SetupCloudflareTest>('/setup/cloudflare/test', { body, noRefresh: true, headers: codeHeader(code) }),
  /** Creates the first admin and signs them in (same response as login). */
  complete: (body: SetupRequest, code?: string) =>
    api<TokenResponse>('/setup/complete', { body, noRefresh: true, headers: codeHeader(code) }),
  /** Runs one install step on this server (bs-setupd) and streams its log lines. */
  runStep: (body: SetupStepRequest, onMessage: (m: SetupStepMessage) => void, code?: string) =>
    apiLines('/setup/provision', { method: 'POST', body, noRefresh: true, headers: codeHeader(code) }, (m) =>
      onMessage(m as SetupStepMessage),
    ),
}

/** IPv4 or IPv6 address with an optional /prefix. Loose on IPv6 (the server validates for real). */
export function isCidr(v: string): boolean {
  const [ip, prefix, extra] = v.split('/')
  if (extra !== undefined || !ip) return false
  if (ip.includes(':')) {
    const ok = /^[0-9a-f:]+$/i.test(ip) && ip.split(':').length <= 8
    return ok && (prefix === undefined || (/^\d+$/.test(prefix) && Number(prefix) <= 128))
  }
  const parts = ip.split('.')
  const ok = parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)
  return ok && (prefix === undefined || (/^\d+$/.test(prefix) && Number(prefix) <= 32))
}

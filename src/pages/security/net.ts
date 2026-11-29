import { accountApi } from '@/api/ops'

/** Single IPv4/IPv6 address or CIDR range. The server checks again; this only catches typos early. */
export function isIpOrCidr(v: string): boolean {
  const [ip = '', bits, extra] = v.trim().split('/')
  if (extra !== undefined) return false
  const v4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(ip)
  const v6 = !v4 && ip.includes(':') && /^[0-9a-f:.]+$/i.test(ip) && (ip.match(/::/g)?.length ?? 0) <= 1
  if (!v4 && !v6) return false
  if (bits === undefined) return true
  const n = Number(bits)
  return /^\d{1,3}$/.test(bits) && n <= (v4 ? 32 : 128)
}

/** ISO 3166 alpha-2 codes offered in the country picker (GeoLite reports these). */
export const COUNTRY_CODES = (
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FR GA GB GD GE GH GL GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT ' +
  'JM JO JP KE KG KH KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NC ' +
  'NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PR PS PT PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG ' +
  'TH TJ TL TM TN TO TR TT TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'
).split(' ')

/** True when cidr covers ip. IPv4 ranges are checked; IPv6 only as an exact address. */
export function covers(cidr: string, ip: string): boolean {
  const [net = '', bits] = cidr.trim().split('/')
  if (net.toLowerCase() === ip.toLowerCase()) return true
  const n4 = (s: string) => s.split('.').reduce((a, o) => a * 256 + Number(o), 0)
  // ponytail: IPv6 ranges are not matched; add prefix math if admins block v6 ranges often.
  if (bits === undefined || !/^\d+\.\d+\.\d+\.\d+$/.test(net) || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return false
  const size = 2 ** (32 - Number(bits))
  return Math.floor(n4(net) / size) === Math.floor(n4(ip) / size)
}

/** The IP this browser is signed in from (current session), when it falls in cidr. Blocking it locks you out. */
export async function ownIpIn(cidr: string): Promise<string | undefined> {
  try {
    const ip = (await accountApi.sessions()).find((s) => s.current)?.ip
    return ip && covers(cidr, ip) ? ip : undefined
  } catch {
    return undefined
  }
}
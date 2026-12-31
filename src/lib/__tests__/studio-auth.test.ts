import { generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  createUnauthorizedStudioResponse,
  extractAccessJwt,
  verifyStudioRequest,
} from '../studio-auth'

const TEAM_DOMAIN = 'https://example-team.cloudflareaccess.com'
const AUD = 'test-aud-tag-123'

let privateKey: CryptoKey
let publicKey: CryptoKey

beforeAll(async () => {
  const pair = await generateKeyPair('RS256')
  privateKey = pair.privateKey
  publicKey = pair.publicKey
})

async function mintJwt(options: {
  email?: string
  aud?: string
  iss?: string
  expiresIn?: string | number
} = {}): Promise<string> {
  const {
    email = 'owner@example.com',
    aud = AUD,
    iss = TEAM_DOMAIN,
    expiresIn = '1h',
  } = options

  return new SignJWT({ email })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
    .setSubject('user-123')
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(privateKey)
}

describe('studio-auth (Cloudflare Access verification)', () => {
  const config = {
    teamDomain: TEAM_DOMAIN,
    aud: AUD,
    allowedEmails: 'owner@example.com,admin@example.com',
  }
  const getKey = async () => publicKey

  it('bypasses auth automatically in local dev mode', async () => {
    const req = new Request('http://localhost:4000/studio')
    const result = await verifyStudioRequest(req, {}, { isDev: true })
    expect(result).toEqual({
      ok: true,
      identity: {
        email: 'local-dev@localhost',
        mode: 'dev',
      },
    })
  })

  it('fails closed in production when teamDomain or aud is missing', async () => {
    const req = new Request('https://docs.example.com/studio')
    const result = await verifyStudioRequest(req, {}, { isDev: false, getKey })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.status).toBe(403)
    }
  })

  it('returns 401 when no Cloudflare Access JWT is present', async () => {
    const req = new Request('https://docs.example.com/api/studio/docs')
    const result = await verifyStudioRequest(req, config, { isDev: false, getKey })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.status).toBe(401)
      const res = createUnauthorizedStudioResponse(result)
      expect(res.status).toBe(401)
      expect(res.headers.get('Cache-Control')).toBe('private, no-store')
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
    }
  })

  it('accepts a valid RS256 JWT from Cf-Access-Jwt-Assertion header', async () => {
    const token = await mintJwt({ email: 'owner@example.com' })
    const req = new Request('https://docs.example.com/studio', {
      headers: { 'Cf-Access-Jwt-Assertion': token },
    })
    const result = await verifyStudioRequest(req, config, { isDev: false, getKey })
    expect(result).toEqual({
      ok: true,
      identity: {
        email: 'owner@example.com',
        sub: 'user-123',
        mode: 'cloudflare-access',
      },
    })
  })

  it('accepts a valid RS256 JWT from CF_Authorization cookie', async () => {
    const token = await mintJwt({ email: 'admin@example.com' })
    const req = new Request('https://docs.example.com/studio', {
      headers: { Cookie: `other=1; CF_Authorization=${token}; theme=light` },
    })
    expect(extractAccessJwt(req.headers)).toBe(token)
    const result = await verifyStudioRequest(req, config, { isDev: false, getKey })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.identity.email).toBe('admin@example.com')
    }
  })

  it('rejects JWTs with wrong audience, expired tokens, or disallowed emails', async () => {
    const wrongAud = await mintJwt({ aud: 'wrong-aud' })
    const expired = await mintJwt({ expiresIn: -60 })
    const wrongEmail = await mintJwt({ email: 'stranger@example.com' })

    for (const token of [wrongAud, expired, wrongEmail]) {
      const req = new Request('https://docs.example.com/api/studio/docs', {
        headers: { 'Cf-Access-Jwt-Assertion': token },
      })
      const result = await verifyStudioRequest(req, config, { isDev: false, getKey })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.status).toBe(403)
      }
    }
  })
})

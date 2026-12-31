import { env } from 'cloudflare:workers'
import {
  verifyStudioRequest,
  type StudioAuthResult,
} from '~/lib/studio-auth'

export async function verifyStudioAuthServer(
  request: Request,
): Promise<StudioAuthResult> {
  const cfEnv = env as Partial<Cloudflare.Env>
  return verifyStudioRequest(
    request,
    {
      teamDomain: cfEnv.CF_ACCESS_TEAM_DOMAIN,
      aud: cfEnv.CF_ACCESS_AUD,
      allowedEmails: cfEnv.STUDIO_ALLOWED_EMAILS,
    },
    { isDev: import.meta.env.DEV },
  )
}

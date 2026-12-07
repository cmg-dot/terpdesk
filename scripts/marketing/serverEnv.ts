import { SHOTS_DATABASE, isLoopbackHost } from "../demo/guard";

/**
 * The environment the capture server (npm run shots) runs with, built from a whitelist: the repo's own .env holds the PRODUCTION database
 * and bucket, so nothing is inherited except what a process needs to start. DATABASE_URL is the shots database (a loopback host, checked
 * here too), the demo and billing switches are absent (so the pages show what production shows), apart from the agency's display name (the persona's own), and there is no bucket, mail or payment key.
 */
const KEEP = ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "windir", "ComSpec", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "LOCALAPPDATA", "APPDATA"];

export function serverEnvFor(p: { shotsUrl: string; authSecret: string; port: number; caCert?: string; agencyName: string; base: Readonly<Record<string, string | undefined>> }): Record<string, string | undefined> {
  let url: URL;
  try {
    url = new URL(p.shotsUrl);
  } catch {
    throw new Error("The shots database URL is not a valid postgres connection string.");
  }
  if (!isLoopbackHost(url.hostname)) throw new Error(`Refusing to start: "${url.hostname}" is not on this machine (the shots database must be on a loopback host).`);
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (database !== SHOTS_DATABASE) throw new Error(`Refusing to start: the database is "${database}", expected "${SHOTS_DATABASE}".`);

  const out: Record<string, string | undefined> = {};
  for (const key of KEEP) if (p.base[key] !== undefined) out[key] = p.base[key];
  return {
    ...out,
    NODE_ENV: "production",
    PORT: String(p.port),
    NEXTAUTH_URL: `http://localhost:${p.port}`,
    NEXTAUTH_SECRET: p.authSecret,
    DATABASE_URL: p.shotsUrl,
    NEXT_TELEMETRY_DISABLED: "1",
    // Next loads the repo's .env into any process started in this folder, adding every key the process lacks (the production bucket and keys).
    // Telling it the environment is already loaded makes this whitelist the whole environment. (@next/env: processEnv returns early.)
    __NEXT_PROCESSED_ENV: "true",
    // The agency's display name (src/lib/agency.ts reads it, and Next inlines it at build): the persona's own, not the real workspace's.
    NEXT_PUBLIC_AGENCY_NAME: p.agencyName,
    // The throwaway certificate of the loopback TLS proxy (tlsProxy.ts): the app trusts it in addition to its usual authorities.
    ...(p.caCert ? { DATABASE_CA_CERT: p.caCert } : {}),
  };
}

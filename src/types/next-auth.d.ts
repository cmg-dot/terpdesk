import type { DefaultSession } from "next-auth";
import type { AppRole } from "@/lib/auth/routes";
import type { WorkspaceTheme } from "@/lib/theme";

declare module "next-auth" {
  interface User {
    id: string;
    role: AppRole;
    /** The interpreters.id this login belongs to (interpreter role only; null if no matching profile). */
    interpreterId?: string | null;
  }

  interface Session {
    user: {
      id: string;
      role: AppRole;
      interpreterId: string | null;
      /** The name to show: an interpreter's preferred name, else the account name. Refreshed by `update()`. */
      displayName: string;
      /** The workspace theme: an agency login's saved theme, or an interpreter's saved accent (themeForRole). Refreshed by `update()`. */
      theme: WorkspaceTheme;
      /** True when this login (agency or interpreter) has been idle past the 30-minute limit (see lib/auth/idle.ts). */
      idleExpired: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: AppRole;
    interpreterId?: string | null;
    /** Cached display name; undefined means "look it up". */
    displayName?: string;
    /** Cached saved theme as stored (agency and interpreter); undefined means "look it up". Narrowed by role in the session. */
    theme?: string;
    /** ms since 1970 of the last activity the browser reported (sign-in, or an update({ touch: true }) ping). */
    lastActivityAt?: number;
    /** Random id of this session, stamped at sign-in (see lib/auth/sessionRevocation.ts). */
    sid?: string;
    /** ms since 1970 the password was entered for this session; never moved by later re-issues. */
    authAt?: number;
    /** ms since 1970 this session last wrote user_presence (lib/auth/presence.ts throttle). */
    presenceAt?: number;
  }
}

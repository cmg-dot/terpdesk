import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { ownQuestions } from "@/lib/clarificationThread";
import type { OwnQuestion } from "@/lib/clarificationThread";

/**
 * READ ONLY. An interpreter's own questions on one request (id, text, time), so their job page can show what they asked next to the
 * agency's answers. Reads only `data->'clarifications'`, never the rest of the job. The caller has already authorized the pair: the
 * session's own offer (app/actions/jobMessages.ts) or a live job-details link (app/job-details/page.tsx). SERVER ONLY.
 */
export async function listOwnQuestions(requestId: string, interpreterId: string): Promise<OwnQuestion[]> {
  const [row] = await db
    .select({ clarifications: sql<unknown>`${requests.data}->'clarifications'` })
    .from(requests)
    .where(eq(requests.id, requestId))
    .limit(1);
  return ownQuestions(row?.clarifications, interpreterId);
}

"use client";

import { useEffect, useState } from "react";
import { getMyTeamContacts } from "@/app/actions/teamContacts";
import { CopyJobDetailsButton } from "@/components/interpreter/CopyJobDetailsButton";
import { jobCopyText } from "@/lib/jobCopyText";
import type { CopyTeam, CopyableJob } from "@/lib/jobCopyText";

/**
 * "Copy job details" on the app's booked job page. On a team job the teammates' names are loaded first (the same session-scoped action
 * as "Your team"); until they arrive, or if they can't be loaded, the copy simply has no Team line.
 */
export function JobCopyDetails({ job, offerId, positions }: { job: Omit<CopyableJob, "team">; offerId: string; positions: number }) {
  const [team, setTeam] = useState<CopyTeam | null>(null);

  useEffect(() => {
    if (positions < 2) return;
    let live = true;
    getMyTeamContacts(offerId)
      .then((result) => { if (live && result.success) setTeam({ positions, names: result.team.map((member) => member.name) }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [offerId, positions]);

  return <CopyJobDetailsButton text={jobCopyText({ ...job, team })} />;
}

import type { ReactElement } from "react";
import { PlatformCard } from "@/components/settings/PlatformCard";
import { SettingsItem } from "@/components/settings/SettingsMotion";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { isPlatformAdmin } from "@/lib/platform/access";

/**
 * The Platform group on both Settings pages, decided on the server from the login's current database email. Everyone who is not a
 * platform owner gets null: no card, no link, nothing that hints /platform exists, and never the list of owners.
 */
export async function PlatformSettingsSection({ userId }: { userId: string | undefined }): Promise<ReactElement | null> {
  if (!(await isPlatformAdmin(userId))) return null;
  return (
    <SettingsItem>
      <SettingsSection id="platform-heading" title="Platform" description="Tools for the people who run terpDESK.">
        <PlatformCard />
      </SettingsSection>
    </SettingsItem>
  );
}

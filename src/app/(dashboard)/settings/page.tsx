import { getServerSession } from "next-auth";
import { AccountCard } from "@/components/settings/AccountCard";
import { AppearancePicker } from "@/components/settings/AppearancePicker";
import { ConfidentialityAgreementCard } from "@/components/settings/ConfidentialityAgreementCard";
import { JoinCodeStatusCard } from "@/components/settings/JoinCodeStatusCard";
import { NotificationsCard } from "@/components/settings/NotificationsCard";
import { PlatformSettingsSection } from "@/components/settings/PlatformSettingsSection";
import { SecurityCard } from "@/components/settings/SecurityCard";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { SettingsItem, SettingsMotion } from "@/components/settings/SettingsMotion";
import { DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { parseAgencyAppearance } from "@/lib/appearance";
import { authOptions } from "@/lib/auth/options";
import { mfaFeatureEnabled } from "@/lib/mfa/config";

export const metadata = { title: "Settings | terpDESK" };

/** Agency staff's Settings, in the same layout as /interpreter-settings: who is signed in, then labelled groups. */
export default async function SettingsPage() {
  // The middleware already requires an agency session; this only reads who it is.
  const session = await getServerSession(authOptions);
  const name = session?.user?.displayName || session?.user?.name || "";

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-24 pt-2 antialiased md:px-8">
      <header className="mb-6">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--ink)]">Settings</h1>
        <p className="mt-1 text-[15px] text-[var(--sage)]">Your account, how terpDESK looks to you, and how it tells you about activity.</p>
      </header>

      <SettingsMotion className="space-y-10">
        <SettingsItem>
          <AccountCard
            name={name}
            email={session?.user?.email ?? ""}
            role="Agency"
            detail={DEFAULT_AGENCY_NAME}
            note="Notifications are sent to your sign-in email above, not to a contact address on your profile."
          />
        </SettingsItem>
        {/* Platform owners only (checked on the server by the login's current database email); for everyone else this is nothing. */}
        {await PlatformSettingsSection({ userId: session?.user?.id })}
        <SettingsItem>
          <SettingsSection id="agency-heading" title="Agency" description="How interpreters find and join your agency.">
            <JoinCodeStatusCard />
          </SettingsSection>
        </SettingsItem>
        <SettingsItem>
          <SettingsSection id="appearance-heading" title="Appearance" description="Light, dark or matched to your device, with your agency's colors.">
            {/* Read here, as the root layout paints it: the browser's copy of the session can lag behind (see useAppearance). */}
            <AppearancePicker role="agency" saved={parseAgencyAppearance(session?.user?.theme)} />
          </SettingsSection>
        </SettingsItem>
        {mfaFeatureEnabled() && (
          <SettingsItem>
            <SettingsSection id="security-heading" title="Security" description="A second check when you sign in.">
              <SecurityCard />
            </SettingsSection>
          </SettingsItem>
        )}
        <SettingsItem>
          <SettingsSection id="confidentiality-heading" title="Confidentiality" description="The agreement your interpreters sign twice a year.">
            {/* The six-monthly confidentiality agreement (Phase 41, Batch 3). */}
            <ConfidentialityAgreementCard />
          </SettingsSection>
        </SettingsItem>
        <SettingsItem>
          <SettingsSection id="notifications-heading" title="Notifications" description="How terpDESK tells you about activity.">
            <NotificationsCard />
          </SettingsSection>
        </SettingsItem>
      </SettingsMotion>
    </div>
  );
}

import { getServerSession } from "next-auth";
import { getMyProView } from "@/app/actions/subscription";
import { AutoBookSettingsCard } from "@/components/interpreter/AutoBookSettingsCard";
import { EmailsList } from "@/components/interpreter/settings/EmailsList";
import { ProCard } from "@/components/interpreter/settings/ProCard";
import { TourReplayRow } from "@/components/interpreter/settings/TourReplayRow";
import { AccountCard } from "@/components/settings/AccountCard";
import { AppearancePicker } from "@/components/settings/AppearancePicker";
import { PlatformSettingsSection } from "@/components/settings/PlatformSettingsSection";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { SettingsItem, SettingsMotion } from "@/components/settings/SettingsMotion";
import { parseInterpreterAppearance } from "@/lib/appearance";
import { authOptions } from "@/lib/auth/options";

export const metadata = { title: "Settings | terpDESK" };

export default async function InterpreterSettingsPage() {
  // The middleware already requires an interpreter session; this only reads who it is.
  const [session, pro] = await Promise.all([getServerSession(authOptions), getMyProView()]);
  const name = session?.user?.displayName || session?.user?.name || "";

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-24 pt-2 antialiased md:px-8">
      <header className="mb-6">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--ink)]">Settings</h1>
        <p className="mt-1 text-[15px] text-[var(--sage)]">Your account, how terpDESK looks to you, and how agencies book you.</p>
      </header>

      <SettingsMotion className="space-y-10">
        <div className="space-y-4">
          <SettingsItem>
            <AccountCard name={name} email={session?.user?.email ?? ""} role="Interpreter" />
          </SettingsItem>
          {pro.enforced && (
            <SettingsItem>
              <ProCard pro={pro} />
            </SettingsItem>
          )}
        </div>
        {/* Platform owners only (checked on the server by the login's current database email); for everyone else this is nothing. */}
        {await PlatformSettingsSection({ userId: session?.user?.id })}
        <SettingsItem>
          <SettingsSection id="appearance-heading" title="Appearance" description="Light, dark or matched to your device, in the color you like.">
            {/* Read here, as the root layout paints it: the browser's copy of the session can lag behind (see useAppearance). */}
            <AppearancePicker role="interpreter" saved={parseInterpreterAppearance(session?.user?.theme)} />
          </SettingsSection>
        </SettingsItem>
        <SettingsItem>
          <SettingsSection id="booking-heading" title="Booking" description="Which agencies may book you without an offer.">
            <AutoBookSettingsCard />
          </SettingsSection>
        </SettingsItem>
        <SettingsItem>
          <SettingsSection id="emails-heading" title="Emails" description="What terpDESK emails you.">
            <EmailsList />
          </SettingsSection>
        </SettingsItem>
        <SettingsItem>
          <SettingsSection id="tour-heading" title="Tour" description="See where offers, Jobs and your Calendar live.">
            <TourReplayRow />
          </SettingsSection>
        </SettingsItem>
      </SettingsMotion>
    </div>
  );
}

import { getServerSession } from "next-auth";
import { getMyProView } from "@/app/actions/subscription";
import { AutoBookSettingsCard } from "@/components/interpreter/AutoBookSettingsCard";
import { AppearancePicker } from "@/components/interpreter/settings/AppearancePicker";
import { AccountCard } from "@/components/interpreter/settings/AccountCard";
import { EmailsList } from "@/components/interpreter/settings/EmailsList";
import { ProCard } from "@/components/interpreter/settings/ProCard";
import { SettingsSection } from "@/components/interpreter/settings/SettingsSection";
import { authOptions } from "@/lib/auth/options";
import { parseInterpreterAppearance } from "@/lib/interpreterAppearance";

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

      <div className="space-y-4">
        <AccountCard name={name} email={session?.user?.email ?? ""} />
        <ProCard pro={pro} />
      </div>

      <div className="mt-10 space-y-10">
        <SettingsSection id="appearance-heading" title="Appearance" description="Light, dark or matched to your device, in the color you like.">
          {/* Read here, as the root layout paints it: the browser's copy of the session can lag behind (see useInterpreterAppearance). */}
          <AppearancePicker saved={parseInterpreterAppearance(session?.user?.theme)} />
        </SettingsSection>
        <SettingsSection id="booking-heading" title="Booking" description="Which agencies may book you without an offer.">
          <AutoBookSettingsCard />
        </SettingsSection>
        <SettingsSection id="emails-heading" title="Emails" description="What terpDESK emails you.">
          <EmailsList />
        </SettingsSection>
      </div>
    </div>
  );
}

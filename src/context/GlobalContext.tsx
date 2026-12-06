"use client";

import React, { createContext, useContext, useState, ReactNode, useEffect, useMemo } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { getMyRosterAgencyIds } from "@/app/actions/getMyAgencies";
import { requestAgencyConnection } from "@/app/actions/agencyConnections";
import { DEFAULT_AGENCY_ID, DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { isServerDrawnPage } from "@/lib/marketing/entry";

export interface DevUser {
  id: string;
  role: 'agency' | 'interpreter';
  name?: string;
  email?: string;
  agency_id?: string;
}

// Placeholder used only while nobody is signed in (e.g. on /login); protected pages never render in this state.
const SIGNED_OUT_USER: DevUser = { id: '', role: 'agency' };

export interface Agency {
  id: string;
  name: string;
}

export interface Membership {
  id: string;
  agency_id: string;
  user_id: string;
  role: 'staff' | 'interpreter';
  active: boolean;
}

// Join requests, notifications and website-profile permissions live in the database, not in this context.
interface GlobalContextType {
  agencies: Agency[];
  memberships: Membership[];
  currentUser: DevUser;
  /** Agencies this interpreter is already on the roster of (from the database, not just local memberships). */
  rosterAgencyIds: string[];
  requestToJoinAgency: (inputCode: string) => Promise<{ error?: string; success?: boolean }>;
}

const GlobalContext = createContext<GlobalContextType | undefined>(undefined);

export function GlobalProvider({ children }: { children: ReactNode }) {
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [rosterAgencyIds, setRosterAgencyIds] = useState<string[]>([]);
  // Public pages (the landing page, the legal pages, a shared open-times page) use nothing from this context and are read signed out. They
  // are drawn on the server too: for a shared page, so that a missing link answers 404 (with nothing drawn, "not found" would only be
  // reached after the 200 had been sent); for the others, so crawlers and visitors without JavaScript see them.
  const drawnOnServer = isServerDrawnPage(usePathname());
  // The signed-in user comes from the NextAuth session (provided by the root layout).
  const { data: session } = useSession();
  const currentUser: DevUser = useMemo(() => {
    const user = session?.user;
    if (!user) return SIGNED_OUT_USER;
    return {
      id: user.role === 'interpreter' ? (user.interpreterId ?? user.id) : user.id,
      role: user.role,
      name: user.name ?? undefined,
      email: user.email ?? undefined,
      // There is a single agency in this workspace; the users table has no agency column yet.
      agency_id: user.role === 'agency' ? 'agency-1' : undefined,
    };
  }, [session]);

  // Roster links live in the database. Only interpreters have one, so only they ask.
  useEffect(() => {
    if (currentUser.role !== 'interpreter' || !currentUser.id) {
      setRosterAgencyIds([]);
      return;
    }
    getMyRosterAgencyIds().then(setRosterAgencyIds).catch(() => setRosterAgencyIds([]));
  }, [currentUser.role, currentUser.id]);

  useEffect(() => {
    try {
      const storedAgencies = localStorage.getItem('terpdesk_agencies');
      if (storedAgencies) {
        // A list saved by an earlier version still carries the old name for the workspace agency, and fields no longer used.
        const saved: Agency[] = JSON.parse(storedAgencies);
        const cleaned = saved.map(({ id, name }) => ({ id, name: id === DEFAULT_AGENCY_ID ? DEFAULT_AGENCY_NAME : name }));
        setAgencies(cleaned);
        localStorage.setItem('terpdesk_agencies', JSON.stringify(cleaned));
      } else {
        const defaultAgencies: Agency[] = [{ id: DEFAULT_AGENCY_ID, name: DEFAULT_AGENCY_NAME }];
        setAgencies(defaultAgencies);
        localStorage.setItem('terpdesk_agencies', JSON.stringify(defaultAgencies));
      }

      const storedMemberships = localStorage.getItem('terpdesk_memberships');
      if (storedMemberships) setMemberships(JSON.parse(storedMemberships));

      setIsLoaded(true);
    } catch (e) {
      console.error("[context/GlobalContext] operation failed");
      setIsLoaded(true);
    }
  }, []);

  // The server checks the code (nothing about it is known here), stores the request as pending and notifies the agency.
  const requestToJoinAgency = async (inputCode: string): Promise<{ error?: string; success?: boolean }> => {
    const result = await requestAgencyConnection(inputCode);
    return result.success ? { success: true } : { error: result.error };
  };

  if (!isLoaded && !drawnOnServer) return null;

  return (
    <GlobalContext.Provider value={{
      agencies,
      memberships,
      currentUser,
      rosterAgencyIds,
      requestToJoinAgency
    }}>
      {children}
    </GlobalContext.Provider>
  );
}

export const useGlobalState = () => {
  const context = useContext(GlobalContext);
  if (context === undefined) {
    throw new Error('useGlobalState must be used within a GlobalProvider');
  }
  return context;
};

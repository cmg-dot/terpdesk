"use server";

import { headers } from "next/headers";
import { completeSignup } from "@/lib/signup/complete";
import type { CompleteSignupResult } from "@/lib/signup/complete";
import { signupMailer } from "@/lib/signup/emails";
import { handleSignupRequest } from "@/lib/signup/request";
import type { SignupRequestResult } from "@/lib/signup/request";
import { clientIp, hashIp } from "@/lib/signup/throttle";
import type { CompleteSignupInput, SignupRequestInput } from "@/lib/validation/signup";

/** Public (nobody is signed in yet): the checks, limits and what is sent all live in lib/signup. */

// The answer never comes back sooner than this, so how long it took says nothing about the address.
const MIN_RESPONSE_MS = 800;

export async function requestInterpreterSignup(input: SignupRequestInput): Promise<SignupRequestResult> {
  const started = Date.now();
  const result = await handleSignupRequest(input, { ipHash: hashIp(clientIp(headers())), now: new Date(), mailer: signupMailer });
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_RESPONSE_MS - (Date.now() - started))));
  return result;
}

/** The emailed link's token is the authorization here; completeSignup checks it and creates the account, signing nobody in. */
export async function completeInterpreterSignup(input: CompleteSignupInput): Promise<CompleteSignupResult> {
  return completeSignup(input);
}

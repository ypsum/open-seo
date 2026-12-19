// Fork patch (ypsum): run AUTH_MODE=hosted without public registration.
//
// With OPENSEO_INVITE_ONLY=1 a new account needs a pending invitation for its
// email address (the first account on an empty installation is exempt), the
// rule password mode already follows. The check runs where Better Auth creates
// the user row, so it covers the email form and every social sign-in alike;
// existing accounts sign in as before. Guest accounts never pass that hook and
// are refused in checkGuestEligibility.
import { APIError } from "better-auth/api";
import { OAUTH_CALLBACK_PATHS } from "@/server/auth/disposable-email";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import { isStandaloneSignUpOpen } from "@/server/standalone/sign-up";
import {
  SIGN_UP_INVITE_ONLY_CODE,
  SIGN_UP_INVITE_ONLY_MESSAGE,
} from "@/shared/sign-up-email";

export async function isInviteOnly(): Promise<boolean> {
  const value = await getOptionalEnvValue("OPENSEO_INVITE_ONLY");
  return value === "1" || value?.toLowerCase() === "true";
}

/** `path` is the Better Auth route creating the user. */
export async function assertSignUpInvited(
  email: string,
  path: string | undefined,
): Promise<void> {
  if (!(await isInviteOnly()) || (await isStandaloneSignUpOpen(email))) return;
  throw new APIError("FORBIDDEN", {
    // Same split as assertSignUpEmailAccepted: the form shows the message, a
    // social sign-in lands on /auth-error with it as the code.
    message:
      path && OAUTH_CALLBACK_PATHS.includes(path)
        ? SIGN_UP_INVITE_ONLY_CODE
        : SIGN_UP_INVITE_ONLY_MESSAGE,
  });
}

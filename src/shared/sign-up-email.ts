/**
 * What the sign-up form shows when hosted sign-up refuses an email address
 * (src/server/auth/disposable-email.ts).
 */
export const SIGN_UP_EMAIL_REFUSED_MESSAGE =
  "We can't accept that email address. Sign up with a different one.";

/**
 * The same refusal as the `error` code on /auth-error, where a refused Google
 * or ChatGPT sign-up lands.
 */
export const SIGN_UP_EMAIL_REFUSED_CODE = "email_not_accepted";

/**
 * Fork patch (ypsum): the same pair for a sign-up without an invitation
 * (src/server/auth/invite-only.ts).
 */
export const SIGN_UP_INVITE_ONLY_MESSAGE =
  "Registration is closed. Ask an administrator for an invitation.";
export const SIGN_UP_INVITE_ONLY_CODE = "invite_only";

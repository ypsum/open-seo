import { memoryAdapter } from "better-auth/adapters/memory";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuth } from "@/lib/auth";
import { checkGuestEligibility } from "./guest-accounts";

// The real Better Auth instance on an in-memory database, so the test fails if
// the check is ever dropped from the user-create hook.
const { db, repository } = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  repository: {
    hasAnyUser: vi.fn(),
    hasPendingInvitationForEmail: vi.fn(),
  },
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    AUTH_MODE: "hosted",
    BETTER_AUTH_URL: "http://localhost",
    BETTER_AUTH_SECRET: "x".repeat(32),
    GOOGLE_CLIENT_ID: "id",
    GOOGLE_CLIENT_SECRET: "secret",
  },
  waitUntil: () => {},
}));
vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: () => memoryAdapter(db),
}));
vi.mock("@/db/d1/client", () => ({ d1Db: {} }));
vi.mock("@/db/pg/client", () => ({ pgDb: null }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/server/auth/repositories/AuthRepository", () => ({
  AuthRepository: repository,
}));
vi.mock("@/server/auth/repositories/GuestAccountRepository", () => ({
  GuestAccountRepository: { countForIpHash: async () => 0 },
}));
vi.mock("@/server/email/loops", () => ({
  sendHostedVerificationEmail: vi.fn(),
  upsertHostedSignupContact: vi.fn(),
}));
vi.mock("@/server/lib/featureFlags", () => ({
  FeatureFlag: {},
  isFeatureFlagOn: async () => false,
}));
vi.mock("@/server/referrals/dub", () => ({
  captureDubReferralSignup: vi.fn(),
}));
vi.mock("@/server/referrals/meta", () => ({ captureMetaSignup: vi.fn() }));
vi.mock("@/server/auth/sign-up-analytics", () => ({
  captureSignUpCompleted: async () => {},
  saveSignUpSource: async () => {},
}));
vi.mock("@/server/auth/disposable-email", () => ({
  OAUTH_CALLBACK_PATHS: ["/callback/:id"],
  assertSignUpEmailAccepted: async () => {},
}));

const signUp = (email: string) =>
  getAuth().api.signUpEmail({
    body: { email, password: "a-long-password", name: "Someone" },
  });

const guestEligibility = () =>
  checkGuestEligibility(
    new Request("http://localhost/connect", {
      headers: { "cf-connecting-ip": "203.0.113.5" },
    }),
    "https://claude.ai/callback",
  );

describe("OPENSEO_INVITE_ONLY", () => {
  beforeEach(() => {
    for (const table of ["user", "account", "session", "verification"]) {
      db[table] = [];
    }
    vi.stubEnv("OPENSEO_INVITE_ONLY", "1");
    repository.hasAnyUser.mockResolvedValue(true);
    repository.hasPendingInvitationForEmail.mockImplementation(
      async (email: string) => email === "invitee@example.com",
    );
  });

  it("refuses a sign-up without an invitation", async () => {
    await expect(signUp("stranger@example.com")).rejects.toThrow(
      "Registration is closed",
    );
    expect(db.user).toHaveLength(0);
  });

  it("lets an invited address sign up", async () => {
    await signUp("invitee@example.com");
    expect(db.user).toHaveLength(1);
  });

  it("gives no guest account to an AI app", async () => {
    await expect(guestEligibility()).resolves.toEqual({
      eligible: false,
      reason: "invite_only",
    });
  });

  it("leaves registration as it was when unset", async () => {
    vi.stubEnv("OPENSEO_INVITE_ONLY", "");
    await signUp("stranger@example.com");
    expect(db.user).toHaveLength(1);
    await expect(guestEligibility()).resolves.toMatchObject({ eligible: true });
  });
});

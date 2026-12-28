import type { Autumn } from "autumn-js";
import { getRequiredEnvValue } from "@/server/lib/runtime-env";
import { AppError } from "@/server/lib/errors";
import {
  disabledBillingCheck,
  disabledBillingCustomer,
  isBillingDisabled,
} from "@/server/billing/billing-disabled";

let autumnClient: Autumn | undefined;

// Lazy: keeps the ~450 kB autumn-js SDK out of the eager isolate startup
// graph (self-hosted deployments never load it at all). Share the loaded
// client, never the import's promise: on Workers a promise can't settle once
// the request that created it ends, so every later request would fail on it.
async function loadAutumn(): Promise<Autumn> {
  if (autumnClient) return autumnClient;
  const { Autumn } = await import("autumn-js");
  return (autumnClient ??= new Autumn({
    secretKey: () => getRequiredEnvValue("AUTUMN_SECRET_KEY"),
    // Without a timeout set the SDK aborts check/track after 5s. A
    // timed-out call fails open: track then never charges the usage,
    // and check returns no balance.
    timeoutMs: 10_000,
    // Retries 429/500/502/503/504 (per-operation retryCodes) plus
    // connection errors. Cloudflare 52x statuses are not in the SDK's
    // retry list, so those still surface immediately.
    //
    // These reads/gates (customers.getOrCreate, check) sit on the request
    // hot path, so keep the total retry window short: when Autumn is
    // rate-limiting or slow, an 8s backoff window held the isolate open
    // for seconds on every request and cascaded into region-wide
    // congestion (incident 2026-07-06). Fail fast instead. A call that
    // gets no answer at all (an outage) is retried longer by the billing
    // calls that use untilAutumnAnswers.
    retryConfig: {
      strategy: "backoff",
      backoff: {
        initialInterval: 250,
        maxInterval: 1000,
        exponent: 1.5,
        maxElapsedTime: 2500,
      },
      retryConnectionErrors: true,
    },
  }));
}

// Fork patch (ypsum): with OPENSEO_DISABLE_BILLING=1 every method answers
// locally (paid plan, unlimited credits, nothing metered) and the SDK is never
// loaded, so AUTH_MODE=hosted runs without AUTUMN_SECRET_KEY. Checkout and the
// billing portal have nothing to open and refuse.
function local<T>(value: unknown): T {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- local stand-ins carry only the fields the app reads
  return value as T;
}

function billingDisabledError(): never {
  throw new AppError("NOT_FOUND", "Billing is disabled on this server");
}

/** Shape-preserving lazy facade over the SDK client: call sites keep the
 *  plain `autumn.check(...)` form. Covers only the methods we use — add a
 *  line here when adopting a new one. */
export const autumn = {
  check: async (...args: Parameters<Autumn["check"]>) =>
    (await isBillingDisabled())
      ? local<Awaited<ReturnType<Autumn["check"]>>>(
          disabledBillingCheck(args[0]),
        )
      : loadAutumn().then((client) => client.check(...args)),
  track: async (...args: Parameters<Autumn["track"]>) =>
    (await isBillingDisabled())
      ? local<Awaited<ReturnType<Autumn["track"]>>>({})
      : loadAutumn().then((client) => client.track(...args)),
  customers: {
    getOrCreate: async (
      ...args: Parameters<Autumn["customers"]["getOrCreate"]>
    ) =>
      (await isBillingDisabled())
        ? local<Awaited<ReturnType<Autumn["customers"]["getOrCreate"]>>>(
            disabledBillingCustomer(args[0].customerId),
          )
        : loadAutumn().then((client) => client.customers.getOrCreate(...args)),
    get: async (...args: Parameters<Autumn["customers"]["get"]>) =>
      (await isBillingDisabled())
        ? local<Awaited<ReturnType<Autumn["customers"]["get"]>>>(
            disabledBillingCustomer(args[0].customerId),
          )
        : loadAutumn().then((client) => client.customers.get(...args)),
    update: async (...args: Parameters<Autumn["customers"]["update"]>) =>
      (await isBillingDisabled())
        ? local<Awaited<ReturnType<Autumn["customers"]["update"]>>>(
            disabledBillingCustomer(args[0].customerId),
          )
        : loadAutumn().then((client) => client.customers.update(...args)),
    delete: async (...args: Parameters<Autumn["customers"]["delete"]>) =>
      (await isBillingDisabled())
        ? billingDisabledError()
        : loadAutumn().then((client) => client.customers.delete(...args)),
  },
  events: {
    aggregate: async (...args: Parameters<Autumn["events"]["aggregate"]>) =>
      (await isBillingDisabled())
        ? local<Awaited<ReturnType<Autumn["events"]["aggregate"]>>>({
            list: [],
            total: {},
          })
        : loadAutumn().then((client) => client.events.aggregate(...args)),
  },
  invoices: {
    list: async (...args: Parameters<Autumn["invoices"]["list"]>) =>
      (await isBillingDisabled())
        ? local<Awaited<ReturnType<Autumn["invoices"]["list"]>>>({
            list: [],
            nextCursor: null,
          })
        : loadAutumn().then((client) => client.invoices.list(...args)),
  },
  balances: {
    // Confirms or releases a hold taken by `check({ lock })`. Not in the
    // SDK's fail-open set, so a lost deduction surfaces as an error.
    finalize: async (...args: Parameters<Autumn["balances"]["finalize"]>) =>
      (await isBillingDisabled())
        ? local<Awaited<ReturnType<Autumn["balances"]["finalize"]>>>({
            success: true,
          })
        : loadAutumn().then((client) => client.balances.finalize(...args)),
    update: async (...args: Parameters<Autumn["balances"]["update"]>) =>
      (await isBillingDisabled())
        ? local<Awaited<ReturnType<Autumn["balances"]["update"]>>>({
            success: true,
          })
        : loadAutumn().then((client) => client.balances.update(...args)),
  },
  billing: {
    attach: async (...args: Parameters<Autumn["billing"]["attach"]>) =>
      (await isBillingDisabled())
        ? billingDisabledError()
        : loadAutumn().then((client) => client.billing.attach(...args)),
    previewAttach: async (
      ...args: Parameters<Autumn["billing"]["previewAttach"]>
    ) =>
      (await isBillingDisabled())
        ? billingDisabledError()
        : loadAutumn().then((client) => client.billing.previewAttach(...args)),
    openCustomerPortal: async (
      ...args: Parameters<Autumn["billing"]["openCustomerPortal"]>
    ) =>
      (await isBillingDisabled())
        ? billingDisabledError()
        : loadAutumn().then((client) =>
            client.billing.openCustomerPortal(...args),
          ),
    update: async (...args: Parameters<Autumn["billing"]["update"]>) =>
      (await isBillingDisabled())
        ? billingDisabledError()
        : loadAutumn().then((client) => client.billing.update(...args)),
  },
};

// track() has no idempotency key, so replaying a deduction Autumn already
// processed (5xx after a successful write, dropped connection) would
// double-charge. Retry only 429s, which are rejected before processing.
// Lock checks and balances.finalize() use the same options: a replayed lock
// check surfaces 409 lock_already_exists, and a replayed finalize surfaces
// "Lock not found", on the caller's first attempt, where neither can be told
// apart from a real failure. None sets a per-call timeoutMs, so all get the
// client-wide 10s; finalize does not fail open, so a shorter deadline would
// drop deductions that Autumn completes in 5-10s.
export const AUTUMN_TRACK_RETRY_OPTIONS: Parameters<Autumn["track"]>[1] = {
  retryCodes: ["429"],
  retries: {
    strategy: "backoff",
    backoff: {
      initialInterval: 250,
      maxInterval: 2000,
      exponent: 1.5,
      maxElapsedTime: 8000,
    },
    retryConnectionErrors: false,
  },
};

// A billing.attach that charges the saved card answers only once Stripe has
// taken the payment: 7 to 12s for a plan upgrade (20 measured in December
// 2026). At the client-wide 10s the customer was shown a failure for a
// charge that went through. Not replayed, for the reason above.
export const AUTUMN_CHARGE_OPTIONS: Parameters<Autumn["billing"]["attach"]>[1] =
  { ...AUTUMN_TRACK_RETRY_OPTIONS, timeoutMs: 30_000 };

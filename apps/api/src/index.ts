import { createApp } from "./app";
import type { Bindings } from "./env";
import { recoverPendingPayments } from "./modules/billing";

export default Object.assign(createApp(), {
  /** Cron do wrangler.jsonc. */
  scheduled: (_controller: ScheduledController, env: Bindings) => recoverPendingPayments(env),
});

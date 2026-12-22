import { createPurchase, getPurchase, receiveWebhook } from "@racha/contracts";
import { notImplemented, route } from "../../route";

export { arenaPaidUntil } from "./entitlements";
export { purchaseArenaId } from "./ownership";

export const billingRoutes = [
  route(createPurchase, notImplemented),
  route(getPurchase, notImplemented),
  route(receiveWebhook, notImplemented),
];

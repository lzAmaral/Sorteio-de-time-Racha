import * as z from "zod";
import { endpoint } from "./endpoint";

export const getHealth = endpoint({
  method: "GET",
  path: "/api/health",
  access: "public",
  response: z.strictObject({
    status: z.literal("ok"),
    /** Versão do Worker no ar. */
    version: z.string(),
  }),
});

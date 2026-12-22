import type { Endpoint } from "@racha/contracts";
import type { Context, MiddlewareHandler } from "hono";
import type * as z from "zod";
import pt from "zod/v4/locales/pt.js";
import type { AppEnv } from "../env";
import { ApiError } from "../errors";

const { localeError } = pt();

/** Aplica os schemas do contrato. É o único ponto em que a entrada é validada. */
export function validateInput(endpoint: Endpoint): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set("input", {
      params: parseParams(endpoint, c.req.param()),
      query: endpoint.query && parse(endpoint.query, c.req.query()),
      body: endpoint.body && parse(endpoint.body, await readJson(c)),
    });
    await next();
  };
}

/** ID, token ou slug fora do formato não existe: 404, como qualquer outro desconhecido. */
function parseParams({ params }: Endpoint, raw: unknown): unknown {
  if (!params) return undefined;
  const result = params.safeParse(raw);
  if (!result.success) throw new ApiError("not_found");
  return result.data;
}

/** A mensagem diz o campo e o motivo, nunca o valor recebido. */
function parse(schema: z.ZodType, raw: unknown): unknown {
  const result = schema.safeParse(raw, { error: localeError });
  if (result.success) return result.data;
  const { path, message } = result.error.issues[0]!;
  throw new ApiError(
    "invalid_input",
    path.length > 0 ? `${path.join(".")}: ${message}` : message,
  );
}

async function readJson(c: Context<AppEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new ApiError("invalid_input", "O corpo da requisição precisa ser um JSON válido.");
  }
}

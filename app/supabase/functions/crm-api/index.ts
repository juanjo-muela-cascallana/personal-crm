// crm-api: the door for bots (xAI Grok) and agents (Claude).
//
//   GET  /functions/v1/crm-api/v1              the list of actions
//   POST /functions/v1/crm-api/v1/<action>     run one action, JSON body
//   POST /functions/v1/crm-api/mcp             MCP (streamable HTTP, JSON)
//
// Auth: "Authorization: Bearer crm_..." (or "x-api-key: crm_..."), a key
// made on the app's Bots page. The key is hashed here; the database checks
// the hash, the scope and every rule (public.crm_api). Every write is in the
// activity log under the key's name.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { tools } from "./tools.ts";

const SERVER = { name: "personal-crm", version: "1.0.0" };
const PROTOCOL = "2025-06-18";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-api-key, content-type, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const sha256 = async (text: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

const keyOf = (req: Request) => {
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : "";
  return bearer || (req.headers.get("x-api-key") ?? "").trim();
};

type Outcome = { ok: true; data: unknown } | { ok: false; status: number; error: string };

const run = async (
  keyHash: string,
  action: string,
  args: unknown,
): Promise<Outcome> => {
  const { data, error } = await supabaseAdmin.rpc("crm_api", {
    key_hash: keyHash,
    action,
    args: args && typeof args === "object" ? args : {},
  });
  if (!error) return { ok: true, data };
  const status =
    error.code === "28000" ? 401 : error.code === "42501" ? 403 : 400;
  return { ok: false, status, error: error.message };
};

// ---------------------------------------------------------------- MCP
type RpcRequest = {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
};

const rpcResult = (id: RpcRequest["id"], result: unknown) => ({
  jsonrpc: "2.0",
  id,
  result,
});
const rpcError = (id: RpcRequest["id"], code: number, message: string) => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});

const handleRpc = async (keyHash: string, msg: RpcRequest) => {
  switch (msg.method) {
    case "initialize":
      return rpcResult(msg.id, {
        protocolVersion:
          (msg.params?.protocolVersion as string | undefined) ?? PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions:
          "A personal CRM with one pipeline per project. Call get_projects first to learn the projects, their stages, templates and strategy. Find a person with search_people before you add one; upsert_person also matches by LinkedIn URL and email. Never invent contact details.",
      });
    case "ping":
      return rpcResult(msg.id, {});
    case "tools/list":
      return rpcResult(msg.id, {
        tools: tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      if (!tools.some((tool) => tool.name === name)) {
        return rpcError(msg.id, -32602, `unknown tool ${name}`);
      }
      const outcome = await run(keyHash, name, msg.params?.arguments ?? {});
      return rpcResult(msg.id, {
        content: [
          {
            type: "text",
            text: outcome.ok
              ? JSON.stringify(outcome.data, null, 2)
              : outcome.error,
          },
        ],
        isError: !outcome.ok,
      });
    }
    default:
      return rpcError(msg.id, -32601, `method ${msg.method} is not supported`);
  }
};

// ---------------------------------------------------------------- HTTP
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*\/crm-api/, "").replace(/\/+$/, "");

  const key = keyOf(req);
  if (!key) {
    return json(
      { error: "missing key: send Authorization: Bearer <your crm_ key>" },
      401,
    );
  }
  const keyHash = await sha256(key);

  // MCP: one JSON-RPC message or a batch; notifications get 202
  if (path === "/mcp") {
    if (req.method === "GET") {
      return new Response("This MCP server does not stream; use POST.", {
        status: 405,
        headers: { ...cors, Allow: "POST" },
      });
    }
    // reject a bad key before doing anything
    const check = await run(keyHash, "get_projects", {});
    if (!check.ok && check.status === 401) {
      return json({ error: check.error }, 401);
    }
    let body: RpcRequest | RpcRequest[];
    try {
      body = await req.json();
    } catch {
      return json(rpcError(null, -32700, "parse error"), 400);
    }
    const messages = Array.isArray(body) ? body : [body];
    const replies = [];
    for (const msg of messages) {
      if (msg.id === undefined || msg.id === null) continue; // notification
      replies.push(await handleRpc(keyHash, msg));
    }
    if (!replies.length) return new Response(null, { status: 202, headers: cors });
    return json(Array.isArray(body) ? replies : replies[0]);
  }

  // REST
  if (path === "/v1" || path === "") {
    const check = await run(keyHash, "get_projects", {});
    if (!check.ok) return json({ error: check.error }, check.status);
    return json({
      server: SERVER,
      usage: "POST /crm-api/v1/<action> with a JSON body of the arguments",
      actions: tools.map(({ name, description, scope, inputSchema }) => ({
        name,
        scope,
        description,
        arguments: inputSchema,
      })),
    });
  }
  const match = path.match(/^\/v1\/([a-z_]+)$/);
  if (!match) return json({ error: `no route ${url.pathname}` }, 404);
  if (req.method !== "POST") return json({ error: "use POST" }, 405);
  let args: unknown = {};
  try {
    const text = await req.text();
    args = text ? JSON.parse(text) : {};
  } catch {
    return json({ error: "the body is not valid JSON" }, 400);
  }
  const outcome = await run(keyHash, match[1], args);
  return outcome.ok
    ? json({ ok: true, data: outcome.data })
    : json({ ok: false, error: outcome.error }, outcome.status);
});

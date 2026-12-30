import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createCloudflareFalFetch } from "../lib/gateway.js";
import { classifyFailure } from "./fallback.js";
import { fallbackCandidates } from "./generation.js";

async function runCLI(args: string[], falStatus = 403) {
  const dir = mkdtempSync(join(tmpdir(), "ai-fallback-e2e-"));
  const requestsFile = join(dir, "requests.jsonl");
  try {
    const proc = Bun.spawn(
      [
        process.execPath,
        "--preload",
        join(import.meta.dir, "fixtures/fallback-fetch.ts"),
        join(import.meta.dir, "../index.ts"),
        ...args,
      ],
      {
        cwd: dir,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        env: {
          PATH: process.env.PATH,
          AI_CLI_GATEWAY: "cloudflare",
          CLOUDFLARE_ACCOUNT_ID: "test-account",
          AI_GATEWAY_API_KEY: "fixture-vercel",
          CLOUDFLARE_AI_GATEWAY_TOKEN: "fixture-gateway",
          FIXTURE_REQUESTS: requestsFile,
          FIXTURE_FAL_STATUS: String(falStatus),
          XDG_STATE_HOME: dir,
        },
      }
    );
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    let requests: any[] = [];
    try {
      requests = readFileSync(requestsFile, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
    } catch {
      /* Offline preferred listing needs no fetch. */
    }
    let data: string | undefined;
    if (code === 0 && args[0] === "text")
      data = readFileSync(JSON.parse(stdout).results[0].file, "utf8");
    return { code, stdout, stderr, requests, data };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("CLI recovers quota through the next saved host and reports actual route and attempts", async () => {
  const result = await runCLI([
    "text",
    "-m",
    "gemini-3.8-flash",
    "--json",
    "--web-search",
    "Hello",
  ]);
  expect(result.code, result.stderr).toBe(0);
  expect(result.data).toBe("RECOVERED");
  expect(result.requests).toHaveLength(2);
  expect(result.requests[0].body.tools).toEqual([{ googleSearch: {} }]);
  expect(result.requests[1].body.tools).toEqual([
    { type: "openrouter:web_search" },
  ]);
  expect(
    result.requests.every(
      (r) => !r.providerAuth && r.gatewayAuth === "Bearer fixture-gateway"
    )
  ).toBe(true);
  expect(JSON.parse(result.stdout).results[0]).toMatchObject({
    requested_model: "google/gemini-3.8-flash",
    model: "openrouter/google/gemini-3.8-flash",
    success: true,
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    attempts: [
      {
        model: "google/gemini-3.8-flash",
        status: "failed",
        failure: { statusCode: 429 },
      },
      { model: "openrouter/google/gemini-3.8-flash", status: "success" },
    ],
  });
  expect(result.stderr).toContain("Trying fallback");
});

test.each([{ flags: ["--no-fallback"] }, { flags: ["--provider", "GOOGLE"] }])(
  "CLI pinned requests stop and emit structured failure: %j",
  async ({ flags }) => {
    const result = await runCLI([
      "text",
      "-m",
      "gemini-3.8-flash",
      "--json",
      ...flags,
      "Hello",
    ]);
    expect(result.code).toBe(1);
    expect(result.requests).toHaveLength(1);
    expect(JSON.parse(result.stdout).results[0]).toMatchObject({
      success: false,
      model: null,
      attempts: [{ status: "failed", failure: { kind: "quota" } }],
    });
    expect(result.stderr).toContain("Quota exhausted");
  }
);

test("preferred feed is offline and exposes the alias, selected host and CK id", async () => {
  const result = await runCLI([
    "models",
    "--preferred",
    "--type",
    "text",
    "--json",
  ]);
  expect(result.code, result.stderr).toBe(0);
  expect(result.requests).toEqual([]);
  expect(
    JSON.parse(result.stdout).find((row: any) => row.alias === "gpt-5.6-sol")
  ).toMatchObject({
    provider: "openrouter",
    route: "openrouter/openai/gpt-5.6-sol",
    ckId: "openrouter:openai/gpt-5.6-sol",
    providers: { openai: "gpt-5.6-sol" },
  });
});

test("explicit fallback order is deterministic and rejects a conflicting host before inference", async () => {
  expect(
    await fallbackCandidates("google/gemini-3.8-flash", "text", {
      fallbacks: "gpt-5.6-sol,gpt-5.6-sol",
    })
  ).toEqual(["google/gemini-3.8-flash", "openrouter/openai/gpt-5.6-sol"]);
  await expect(
    fallbackCandidates("google/gemini-3.8-flash", "text", {
      provider: "google",
      fallbacks: "gpt-5.6-sol",
    })
  ).rejects.toThrow("explicit --provider");
});

test("Fal rejected POST permits recovery, polling rejection does not", async () => {
  const base = "https://gateway.ai.cloudflare.com/v1/test/ai-cli/fal";
  const wrapped = createCloudflareFalFetch(
    base,
    (async () =>
      new Response("Quota", { status: 429 })) as unknown as typeof fetch
  );
  let error: unknown;
  try {
    await wrapped(base + "/fal-ai/flux/schnell", { method: "POST" });
  } catch (e) {
    error = e;
  }
  expect(classifyFailure(error, "image").eligible).toBe(true);
  const poll = await wrapped(
    "https://queue.fal.run/fal-ai/video/requests/id/status",
    { method: "GET" }
  );
  expect(poll.status).toBe(429);
});

test("image aliases skip discovery and a rejected submission uses the explicit fallback", async () => {
  const result = await runCLI([
    "image",
    "-m",
    "flux-schnell",
    "--fallbacks",
    "fal/fal-ai/flux/dev",
    "--json",
    "--no-preview",
    "Circle",
  ]);
  expect(result.code, result.stderr).toBe(0);
  expect(result.requests.map((r) => new URL(r.url).pathname)).toEqual([
    "/v1/test-account/ai-cli/fal/fal-ai/flux/schnell",
    "/v1/test-account/ai-cli/fal/fal-ai/flux/dev",
    "/output.png",
  ]);
  expect(result.requests[2].gatewayAuth).toBeNull();
  expect(JSON.parse(result.stdout).results[0]).toMatchObject({
    requested_model: "fal/fal-ai/flux/schnell",
    model: "fal/fal-ai/flux/dev",
    success: true,
  });
});

test("video start saves the actual provider after a confirmed balance rejection", async () => {
  const result = await runCLI([
    "video",
    "start",
    "-m",
    "h3-max",
    "--fallbacks",
    "p-video",
    "Boat",
  ]);
  expect(result.code, result.stderr).toBe(0);
  expect(result.requests).toHaveLength(2);
  expect(result.requests[0].target).toBe(
    "https://queue.fal.run/minimax/h3-max/text-to-video"
  );
  expect(result.requests[1].url).toEndWith(
    "/replicate/models/prunaai/p-video/predictions"
  );
  expect(JSON.parse(result.stdout)).toMatchObject({
    requested_model: "fal/minimax/h3-max",
    model: "replicate/prunaai/p-video",
    attempts: [
      { status: "failed", failure: { kind: "quota", statusCode: 403 } },
      { status: "success" },
    ],
  });
});

test.each([{ command: ["video"] }, { command: ["video", "start"] }])(
  "never resubmits an uncertain video job: %j",
  async ({ command }) => {
    const result = await runCLI(
      [
        ...command,
        "-m",
        "h3-max",
        "--max-retries",
        "1",
        "--fallbacks",
        "p-video",
        "--json",
        "Boat",
      ],
      503
    );
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("503");
    const output = JSON.parse(result.stdout);
    expect((output.results?.[0] ?? output).attempts).toMatchObject([
      {
        model: "fal/minimax/h3-max",
        status: "failed",
        failure: { statusCode: 503, eligible: false },
      },
    ]);
    expect(result.requests).toHaveLength(1);
    expect(result.requests[0].target).toBe(
      "https://queue.fal.run/minimax/h3-max/text-to-video"
    );
  }
);

test("free-only recovery chooses the verified free router, never the saved paid route", async () => {
  const result = await runCLI([
    "text",
    "--free",
    "-m",
    "gemini-3.8-flash",
    "--json",
    "--web-search",
    "Hello",
  ]);
  expect(result.code, result.stderr).toBe(0);
  expect(
    result.requests.filter((r) => r.body).every((r) => !r.body.tools?.length)
  ).toBe(true);
  expect(JSON.parse(result.stdout).results[0].model).toBe(
    "openrouter/openrouter/free"
  );
  expect(
    result.requests.filter((r) => r.body?.model).map((r) => r.body.model)
  ).toEqual(["openrouter/free"]);
});

test("Vercel generation retains SDK retries without switching to Cloudflare", async () => {
  const result = await runCLI([
    "text",
    "--gateway",
    "vercel",
    "-m",
    "openai/gpt-5.6-sol",
    "--json",
    "--web-search",
    "Hello",
  ]);
  expect(result.code, result.stderr).toBe(0);
  expect(result.data).toBe("VERCEL_RETRIED");
  expect(result.requests).toHaveLength(2);
  expect(result.requests[0].body.tools).toMatchObject([
    { type: "provider", id: "openai.web_search" },
  ]);
  expect(
    result.requests.every(
      (request) =>
        request.url.includes("ai-gateway.vercel.sh") &&
        request.url.endsWith("/language-model")
    )
  ).toBe(true);
  expect(JSON.parse(result.stdout).results[0].model).toBe("openai/gpt-5.6-sol");
});

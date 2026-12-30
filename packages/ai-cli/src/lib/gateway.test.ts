import { afterEach, describe, expect, test } from "bun:test";

import { createFal } from "@ai-sdk/fal";
import { createReplicate } from "@ai-sdk/replicate";
import { generateImage, experimental_startVideo as startVideo } from "ai";

import {
  cloudflareProviderBaseURL,
  createCloudflareByokFetch,
  createCloudflareFalFetch,
  createCloudflareGoogleVideoDownload,
  createCloudflareOpenRouterVideoDownload,
  createCloudflareReplicateFetch,
  imageModel,
  languageModel,
  resolveCloudflareGatewayConfig,
  resolveGatewayBackend,
  routeCloudflareModel,
  speechModel,
  transcriptionModel,
  videoModel,
  withCloudflareFalTranscriptionDefaults,
} from "./gateway.js";

const REPLICATE_BASE_URL =
  "https://gateway.ai.cloudflare.com/v1/account/gateway/replicate";
const FAL_BASE_URL = "https://gateway.ai.cloudflare.com/v1/account/gateway/fal";
const GOOGLE_BASE_URL =
  "https://gateway.ai.cloudflare.com/v1/account/gateway/google-ai-studio/v1beta";
const OPENROUTER_BASE_URL =
  "https://gateway.ai.cloudflare.com/v1/account/gateway/openrouter/v1";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sequentialFetch(responses: Response[]) {
  const calls: Array<{
    input: Parameters<typeof fetch>[0];
    init?: Parameters<typeof fetch>[1];
  }> = [];
  const fetchFunction = Object.assign(
    async (
      input: Parameters<typeof fetch>[0],
      init?: Parameters<typeof fetch>[1]
    ): Promise<Response> => {
      calls.push({ input, init });
      const response = responses.shift();
      if (!response) throw new Error("unexpected fetch call");
      return response;
    },
    { preconnect: globalThis.fetch.preconnect }
  );
  return { calls, fetchFunction };
}

const MANAGED_ENV_KEYS = [
  "AI_CLI_GATEWAY",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_AI_GATEWAY_ID",
  "CLOUDFLARE_AI_GATEWAY_TOKEN",
  "CLOUDFLARE_API_TOKEN",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "OPENROUTER_API_KEY",
  "REPLICATE_API_TOKEN",
  "FAL_API_KEY",
  "FAL_KEY",
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  MANAGED_ENV_KEYS.map((key) => [key, process.env[key]])
);

function modelMetadata(model: unknown): { modelId: string; provider?: string } {
  return model as { modelId: string; provider?: string };
}

afterEach(() => {
  for (const key of MANAGED_ENV_KEYS) {
    const value = ORIGINAL_ENV[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("resolveGatewayBackend", () => {
  test("defaults to Cloudflare and keeps Vercel available explicitly", () => {
    expect(resolveGatewayBackend({})).toBe("cloudflare");
    expect(resolveGatewayBackend({ AI_CLI_GATEWAY: " cloudflare " })).toBe(
      "cloudflare"
    );
    expect(resolveGatewayBackend({ AI_CLI_GATEWAY: "vercel" })).toBe("vercel");
  });

  test("rejects unknown backends", () => {
    expect(() => resolveGatewayBackend({ AI_CLI_GATEWAY: "other" })).toThrow(
      "AI_CLI_GATEWAY must be one of"
    );
  });
});

describe("resolveCloudflareGatewayConfig", () => {
  test("requires an account and a gateway token", () => {
    expect(() => resolveCloudflareGatewayConfig({})).toThrow(
      expect.objectContaining({
        name: "CloudflareGatewayConfigurationError",
        message: expect.stringContaining("CLOUDFLARE_ACCOUNT_ID is required"),
      })
    );

    expect(() =>
      resolveCloudflareGatewayConfig({ CLOUDFLARE_ACCOUNT_ID: "account" })
    ).toThrow(
      expect.objectContaining({
        name: "CloudflareGatewayConfigurationError",
        message: expect.stringContaining(
          "CLOUDFLARE_AI_GATEWAY_TOKEN or CLOUDFLARE_API_TOKEN is required"
        ),
      })
    );
  });

  test("defaults the gateway id and adds gateway authorization", () => {
    expect(
      resolveCloudflareGatewayConfig({
        CLOUDFLARE_ACCOUNT_ID: "account",
        CLOUDFLARE_AI_GATEWAY_TOKEN: "run-token",
      }).gatewayId
    ).toBe("ai-cli");

    expect(
      resolveCloudflareGatewayConfig({
        CLOUDFLARE_ACCOUNT_ID: " account ",
        CLOUDFLARE_AI_GATEWAY_ID: " production ",
        CLOUDFLARE_API_TOKEN: " secret-token ",
      })
    ).toEqual({
      accountId: "account",
      gatewayId: "production",
      headers: {
        "cf-aig-authorization": "Bearer secret-token",
        "cf-aig-no-wholesale": "true",
      },
    });
  });

  test("prefers a least-privilege gateway token", () => {
    expect(
      resolveCloudflareGatewayConfig({
        CLOUDFLARE_ACCOUNT_ID: "account",
        CLOUDFLARE_AI_GATEWAY_TOKEN: "run-token",
        CLOUDFLARE_API_TOKEN: "management-token",
      }).headers
    ).toEqual({
      "cf-aig-authorization": "Bearer run-token",
      "cf-aig-no-wholesale": "true",
    });
  });
});

describe("cloudflareProviderBaseURL", () => {
  const config = { accountId: "account-id", gatewayId: "gateway-id" };

  test("builds each provider-native Cloudflare URL", () => {
    expect(cloudflareProviderBaseURL("openai", config)).toBe(
      "https://gateway.ai.cloudflare.com/v1/account-id/gateway-id/openai"
    );
    expect(cloudflareProviderBaseURL("google", config)).toBe(
      "https://gateway.ai.cloudflare.com/v1/account-id/gateway-id/google-ai-studio/v1beta"
    );
    expect(cloudflareProviderBaseURL("openrouter", config)).toBe(
      "https://gateway.ai.cloudflare.com/v1/account-id/gateway-id/openrouter/v1"
    );
    expect(cloudflareProviderBaseURL("replicate", config)).toBe(
      "https://gateway.ai.cloudflare.com/v1/account-id/gateway-id/replicate"
    );
    expect(cloudflareProviderBaseURL("fal", config)).toBe(
      "https://gateway.ai.cloudflare.com/v1/account-id/gateway-id/fal"
    );
  });
});

describe("routeCloudflareModel", () => {
  test("strips explicit provider prefixes exactly once", () => {
    expect(
      routeCloudflareModel("openrouter/openai/gpt-5-mini", "language")
    ).toEqual({ provider: "openrouter", modelId: "openai/gpt-5-mini" });
    expect(
      routeCloudflareModel("replicate/owner/model/version", "video")
    ).toEqual({ provider: "replicate", modelId: "owner/model/version" });
    expect(routeCloudflareModel("fal/fal-ai/flux/schnell", "image")).toEqual({
      provider: "fal",
      modelId: "fal-ai/flux/schnell",
    });
    expect(routeCloudflareModel("fal-ai/minimax/h3-max", "video")).toEqual({
      provider: "fal",
      modelId: "minimax/h3-max",
    });
    expect(routeCloudflareModel("fal-ai/flux/schnell", "image")).toEqual({
      provider: "fal",
      modelId: "fal-ai/flux/schnell",
    });
  });

  test("a direct Anthropic ID and a nested OpenRouter ID select separate keys", () => {
    expect(
      routeCloudflareModel("anthropic/claude-haiku-5-5", "language")
    ).toEqual({
      provider: "anthropic",
      modelId: "claude-haiku-5-5",
    });
    expect(
      routeCloudflareModel("openrouter/anthropic/claude-sonnet-4.5", "language")
    ).toEqual({
      provider: "openrouter",
      modelId: "anthropic/claude-sonnet-4.5",
    });
  });

  test("unregistered text prefixes stay part of an OpenRouter ID", () => {
    expect(routeCloudflareModel("vendor/chat", "language")).toEqual({
      provider: "openrouter",
      modelId: "vendor/chat",
    });
  });

  test("routes creator-style image and video through Replicate with full ids", () => {
    expect(routeCloudflareModel("bfl/flux-pro", "image")).toEqual({
      provider: "replicate",
      modelId: "bfl/flux-pro",
    });
    expect(routeCloudflareModel("bytedance/seedance", "video")).toEqual({
      provider: "replicate",
      modelId: "bytedance/seedance",
    });
  });

  test("rejects missing nested model ids and unsupported modalities", () => {
    expect(() => routeCloudflareModel("openai/", "language")).toThrow(
      'after "openai/"'
    );
    expect(() => routeCloudflareModel("replicate/model", "language")).toThrow(
      "Cloudflare language model"
    );
    expect(() => routeCloudflareModel("fal/model", "language")).toThrow(
      "Cloudflare language model"
    );
    expect(() => routeCloudflareModel("elevenlabs/voice", "speech")).toThrow(
      "google/, openai/, fal/"
    );
  });
});

describe("createCloudflareByokFetch", () => {
  test("removes provider credentials from Cloudflare requests", async () => {
    const { calls, fetchFunction } = sequentialFetch([new Response("ok")]);
    const byokFetch = createCloudflareByokFetch(fetchFunction);

    await byokFetch(`${GOOGLE_BASE_URL}/models/gemini:generateContent`, {
      method: "POST",
      headers: {
        authorization: "Bearer provider-secret",
        "x-goog-api-key": "provider-secret",
        "x-api-key": "provider-secret",
        "cf-aig-no-wholesale": "false",
        "cf-aig-authorization": "Bearer cloudflare-token",
        "content-type": "application/json",
      },
      body: "{}",
    });

    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.has("authorization")).toBe(false);
    expect(headers.has("x-goog-api-key")).toBe(false);
    expect(headers.has("x-api-key")).toBe(false);
    expect(headers.get("cf-aig-no-wholesale")).toBe("true");
    expect(headers.get("cf-aig-authorization")).toBe("Bearer cloudflare-token");
    expect(headers.get("content-type")).toBe("application/json");
  });
});

describe("createCloudflareFalFetch", () => {
  test("rewrites sync and queue inference with the exact Fal target", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      new Response("sync"),
      new Response("queue"),
    ]);
    const falFetch = createCloudflareFalFetch(FAL_BASE_URL, fetchFunction);
    const syncTarget = "https://fal.run/fal-ai/minimax/speech-02-turbo";
    const queueTarget =
      "https://queue.fal.run/fal-ai/wan/v2.2-5b/text-to-video?fal_webhook=https%3A%2F%2Fexample.com%2Fhook";
    const authHeaders = {
      authorization: "Key provider-secret",
      "cf-aig-authorization": "Bearer cloudflare-token",
    };

    await falFetch(syncTarget, { method: "POST", headers: authHeaders });
    await falFetch(queueTarget, { method: "POST", headers: authHeaders });

    expect(calls.map((call) => call.input)).toEqual([
      FAL_BASE_URL,
      FAL_BASE_URL,
    ]);
    expect(
      calls.map((call) =>
        new Headers(call.init?.headers).get("x-fal-target-url")
      )
    ).toEqual([syncTarget, queueTarget]);
    for (const call of calls) {
      const headers = new Headers(call.init?.headers);
      expect(headers.has("authorization")).toBe(false);
      expect(headers.get("cf-aig-authorization")).toBe(
        "Bearer cloudflare-token"
      );
    }
  });

  test("preserves a Fal Request method, body, and signal", async () => {
    const { calls, fetchFunction } = sequentialFetch([new Response("ok")]);
    const falFetch = createCloudflareFalFetch(FAL_BASE_URL, fetchFunction);
    const controller = new AbortController();
    const request = new Request("https://fal.run/fal-ai/test-model", {
      method: "POST",
      headers: {
        authorization: "Key provider-secret",
        "cf-aig-authorization": "Bearer cloudflare-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ prompt: "hello" }),
      signal: controller.signal,
    });

    await falFetch(request);

    const forwarded = calls[0]?.input;
    expect(forwarded).toBeInstanceOf(Request);
    const forwardedRequest = forwarded as Request;
    expect(forwardedRequest.url).toBe(FAL_BASE_URL);
    expect(forwardedRequest.method).toBe("POST");
    expect(await forwardedRequest.clone().json()).toEqual({ prompt: "hello" });
    expect(forwardedRequest.signal.aborted).toBe(false);
    controller.abort();
    expect(forwardedRequest.signal.aborted).toBe(true);
  });

  test("leaves Fal CDN downloads direct", async () => {
    const { calls, fetchFunction } = sequentialFetch([new Response("media")]);
    const falFetch = createCloudflareFalFetch(FAL_BASE_URL, fetchFunction);
    const mediaURL = "https://fal.media/files/output.mp4";

    await falFetch(mediaURL);

    expect(calls[0]?.input).toBe(mediaURL);
    expect(new Headers(calls[0]?.init?.headers).has("x-fal-target-url")).toBe(
      false
    );
  });

  test("marks Fal balance locks as rejected submissions rather than auth errors", async () => {
    for (const [detail, code] of [
      ["User is locked. Reason: TOP_UP.", "TOP_UP"],
      [
        "User is locked. Reason: Exhausted balance. Top up your balance at fal.ai/dashboard/billing.",
        "TOP_UP",
      ],
    ]) {
      const { fetchFunction } = sequentialFetch([
        jsonResponse({ detail }, 403),
      ]);
      const falFetch = createCloudflareFalFetch(FAL_BASE_URL, fetchFunction);

      await expect(
        falFetch(`${FAL_BASE_URL}/fal-ai/flux/schnell`, { method: "POST" })
      ).rejects.toMatchObject({
        code,
        statusCode: 403,
        requestSubmitted: false,
      });
    }

    const { fetchFunction } = sequentialFetch([
      jsonResponse({ detail: "User is locked. Reason: Admin lock." }, 403),
    ]);
    const response = await createCloudflareFalFetch(
      FAL_BASE_URL,
      fetchFunction
    )(`${FAL_BASE_URL}/fal-ai/flux/schnell`, { method: "POST" });
    expect(response.status).toBe(403);
  });
});

describe("Fal publisher video through the native SDK", () => {
  const originalFetch = globalThis.fetch;
  const endpoint = "https://queue.fal.run/minimax/h3-max";
  const responseUrl = `${endpoint}/requests/job-id`;
  const accepted = () =>
    jsonResponse({ request_id: "job-id", response_url: responseUrl });
  function setup(...responses: Response[]) {
    process.env.AI_CLI_GATEWAY = "cloudflare";
    process.env.CLOUDFLARE_ACCOUNT_ID = "account";
    process.env.CLOUDFLARE_AI_GATEWAY_ID = "gateway";
    process.env.CLOUDFLARE_AI_GATEWAY_TOKEN = "cloudflare-token";
    process.env.FAL_KEY = "must-not-be-forwarded";
    const { calls, fetchFunction } = sequentialFetch(responses);
    globalThis.fetch = fetchFunction;
    return {
      calls,
      headers: (index: number) => new Headers(calls[index]?.init?.headers),
      body: (index: number) => JSON.parse(String(calls[index]?.init?.body)),
    };
  }
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test("preserves the publisher, numeric seconds, false, zero and the webhook without saving its secret", async () => {
    const { calls, headers, body } = setup(accepted());
    const webhookUrl = "https://example.com/webhook?secret=value";
    const start = await startVideo({
      model: videoModel("fal/minimax/h3-max"),
      prompt: "A paper boat crosses a puddle",
      duration: 0.92,
      resolution: "1920x1080",
      aspectRatio: "16:9",
      seed: 0,
      generateAudio: false,
      providerOptions: { fal: { prompt_expansion_mode: "quality" } },
      webhookUrl,
      maxRetries: 0,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.input).toBe(FAL_BASE_URL);
    expect(headers(0).has("authorization")).toBe(false);
    expect(headers(0).get("cf-aig-authorization")).toBe(
      "Bearer cloudflare-token"
    );
    expect(headers(0).get("x-fal-target-url")).toBe(
      `${endpoint}/text-to-video?fal_webhook=${encodeURIComponent(webhookUrl)}`
    );
    expect(body(0)).toEqual({
      prompt: "A paper boat crosses a puddle",
      duration: 0.92,
      resolution: "1080P",
      aspect_ratio: "16:9",
      seed: 0,
      generate_audio: false,
      prompt_expansion_mode: "quality",
    });
    expect(start.operation).toEqual({
      submitUrl: `${endpoint}/text-to-video`,
      responseUrl,
    });
    expect(start.response.headers?.["x-request-id"]).toBe("job-id");
  });

  test("sends first and last frames, an end frame alone, or typed references to the matching endpoint", async () => {
    const { headers, body } = setup(accepted(), accepted(), accepted());
    const model = videoModel("fal-ai/minimax/h3-max");
    const first = "https://example.com/first.jpg";
    const last = "https://example.com/last.jpg";
    const clip = "https://example.com/clip.mp4";
    await startVideo({
      model,
      prompt: "Float",
      frameImages: [
        { image: first, frameType: "first_frame" },
        { image: last, frameType: "last_frame" },
      ],
    });
    await startVideo({
      model,
      prompt: "Float",
      frameImages: [{ image: last, frameType: "last_frame" }],
    });
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    await startVideo({
      model,
      prompt: { image: png, text: "Float" },
      inputReferences: [first, { data: clip, mediaType: "video/mp4" }],
    });
    expect(headers(0).get("x-fal-target-url")).toBe(
      `${endpoint}/image-to-video`
    );
    expect(body(0)).toMatchObject({ image_url: first, end_image_url: last });
    expect(headers(1).get("x-fal-target-url")).toBe(
      `${endpoint}/image-to-video`
    );
    expect(body(1)).toEqual({ prompt: "Float", end_image_url: last });
    expect(headers(2).get("x-fal-target-url")).toBe(
      `${endpoint}/reference-to-video`
    );
    expect(body(2)).toMatchObject({
      image_url: "data:image/png;base64,iVBORw0KGgo=",
      reference_image_urls: [first],
      reference_video_urls: [clip],
    });
  });

  test("rejects incompatible H3 inputs before starting a paid job", async () => {
    const { calls } = setup();
    const model = videoModel("fal/minimax/h3-max/text-to-video");
    await expect(
      startVideo({
        model,
        prompt: "Float",
        inputReferences: ["https://example.com/ref.jpg"],
      })
    ).rejects.toThrow("conflict");
    await expect(
      startVideo({ model, prompt: "Float", fps: 24 })
    ).rejects.toThrow("--fps");
    await expect(
      startVideo({ model, prompt: "Float", resolution: "1280x720" })
    ).rejects.toThrow("1080");
    expect(calls).toHaveLength(0);
  });

  test("a different publisher keeps its own endpoint and Fal options", async () => {
    const { headers, body } = setup(accepted());
    await startVideo({
      model: videoModel("fal/bytedance/seedance-2.5/text-to-video"),
      prompt: "Sail",
      providerOptions: { fal: { duration: "auto", resolution: "720p" } },
    });
    expect(headers(0).get("x-fal-target-url")).toBe(
      "https://queue.fal.run/bytedance/seedance-2.5/text-to-video"
    );
    expect(body(0)).toEqual({
      prompt: "Sail",
      duration: "auto",
      resolution: "720p",
    });
  });

  test("reads legacy operations with GET only and keeps provider errors", async () => {
    const { calls, headers } = setup(
      jsonResponse({ detail: "Request is still in progress" }, 400),
      jsonResponse({ video: { url: "https://v3.fal.media/video.mp4" } }),
      jsonResponse({})
    );
    const model = videoModel("fal/minimax/h3-max");
    const operation = {
      endpointId: "minimax/h3-max/image-to-video",
      requestId: "job-id",
    };
    expect(await model.doStatus!({ operation })).toMatchObject({
      status: "pending",
    });
    expect(await model.doStatus!({ operation })).toMatchObject({
      status: "completed",
      videos: [
        {
          type: "url",
          url: "https://v3.fal.media/video.mp4",
          mediaType: "video/mp4",
        },
      ],
      providerMetadata: { fal: { requestId: "job-id" } },
      response: { headers: { "x-request-id": "job-id" } },
    });
    await expect(model.doStatus!({ operation })).rejects.toThrow(
      "No video URL"
    );
    await expect(
      model.doStatus!({ operation: { requestId: "incomplete" } })
    ).rejects.toThrow("Invalid Fal video operation");
    expect(calls.map((c) => new Request(c.input, c.init).method)).toEqual([
      "GET",
      "GET",
      "GET",
    ]);
    expect(headers(0).get("x-fal-target-url")).toBe(responseUrl);
  });
});

describe("withCloudflareFalTranscriptionDefaults", () => {
  test("defaults chunk level to segment and respects an explicit override", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      jsonResponse({ request_id: "default-request" }),
      jsonResponse({ text: "default", chunks: [] }),
      jsonResponse({ request_id: "override-request" }),
      jsonResponse({ text: "override", chunks: [] }),
    ]);
    const model = withCloudflareFalTranscriptionDefaults(
      createFal({ apiKey: "test-key", fetch: fetchFunction }).transcription(
        "wizper"
      )
    );
    const audio = new Uint8Array([0x52, 0x49, 0x46, 0x46]);

    await model.doGenerate({ audio, mediaType: "audio/wav" });
    await model.doGenerate({
      audio,
      mediaType: "audio/wav",
      providerOptions: { fal: { chunkLevel: "word" } },
    });

    expect(JSON.parse(String(calls[0]?.init?.body)).chunk_level).toBe(
      "segment"
    );
    expect(JSON.parse(String(calls[2]?.init?.body)).chunk_level).toBe("word");
  });
});

describe("createCloudflareReplicateFetch", () => {
  test("rewrites Flux 2 reference images to Replicate's array schema", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      jsonResponse({ id: "flux-2", status: "starting" }),
    ]);
    const cloudflareFetch = createCloudflareReplicateFetch(
      REPLICATE_BASE_URL,
      fetchFunction
    );

    await cloudflareFetch(
      `${REPLICATE_BASE_URL}/models/black-forest-labs/flux-2-pro/predictions`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          input: {
            prompt: "edit these references",
            input_image: "data:image/png;base64,first",
            input_image_2: "data:image/png;base64,second",
          },
        }),
      }
    );

    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      input: {
        prompt: "edit these references",
        input_images: [
          "data:image/png;base64,first",
          "data:image/png;base64,second",
        ],
      },
    });
  });

  test("rewrites Flux 2 reference images from a Request body", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      jsonResponse({ id: "flux-request", status: "starting" }),
    ]);
    const cloudflareFetch = createCloudflareReplicateFetch(
      REPLICATE_BASE_URL,
      fetchFunction
    );
    const request = new Request(
      `${REPLICATE_BASE_URL}/models/black-forest-labs/flux-2-pro/predictions`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          input: {
            prompt: "edit this reference",
            input_image: "data:image/png;base64,first",
          },
        }),
      }
    );

    await cloudflareFetch(request);

    const forwarded = calls[0]?.input;
    expect(forwarded).toBeInstanceOf(Request);
    expect(await (forwarded as Request).clone().json()).toEqual({
      input: {
        prompt: "edit this reference",
        input_images: ["data:image/png;base64,first"],
      },
    });
  });

  function predict(fetchFunction: typeof fetch, maxPollAttempts = 3) {
    const replicate = createReplicate({
      baseURL: REPLICATE_BASE_URL,
      apiToken: "provider-placeholder",
      headers: { "cf-aig-authorization": "Bearer cloudflare-token" },
      fetch: createCloudflareReplicateFetch(REPLICATE_BASE_URL, fetchFunction),
    });
    return generateImage({
      model: replicate.image("owner/model"),
      prompt: "a boat",
      maxRetries: 0,
      providerOptions: {
        replicate: { pollIntervalMillis: 1, maxPollAttempts },
      },
    });
  }

  test("the SDK polls via the gateway and downloads the image without credentials", async () => {
    const prediction = {
      id: "prediction-1",
      urls: { get: "https://api.replicate.com/v1/predictions/prediction-1" },
    };
    const output = "https://replicate.delivery/image.png";
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7ioAAAAASUVORK5CYII=",
      "base64"
    );
    const { calls, fetchFunction } = sequentialFetch([
      jsonResponse({ ...prediction, status: "starting" }),
      jsonResponse({ ...prediction, status: "processing" }),
      jsonResponse({ ...prediction, status: "succeeded", output: [output] }),
      new Response(png, { headers: { "content-type": "image/png" } }),
    ]);

    const { image } = await predict(fetchFunction);
    expect(Buffer.from(image.uint8Array)).toEqual(png);
    expect(calls.map(({ input }) => String(input))).toEqual([
      `${REPLICATE_BASE_URL}/models/owner/model/predictions`,
      `${REPLICATE_BASE_URL}/predictions/prediction-1`,
      `${REPLICATE_BASE_URL}/predictions/prediction-1`,
      output,
    ]);
    for (const { input, init } of calls) {
      const headers = new Headers(init?.headers);
      expect(headers.has("authorization")).toBe(false);
      expect(headers.has("prefer")).toBe(false);
      expect(headers.get("cf-aig-authorization")).toBe(
        input === output ? null : "Bearer cloudflare-token"
      );
    }
  });

  test("the SDK requests cancellation through the gateway when it stops polling", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      jsonResponse({ id: "slow", status: "starting" }),
      jsonResponse({ id: "slow", status: "processing" }),
      jsonResponse({}),
    ]);
    await expect(predict(fetchFunction, 1)).rejects.toThrow("did not complete");
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(calls.at(-1)?.input).toBe(
      `${REPLICATE_BASE_URL}/predictions/slow/cancel`
    );
    expect(calls.at(-1)?.init?.method).toBe("POST");
  });

  test("rewrites video status URLs without blocking the start call", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      jsonResponse({
        id: "video-1",
        status: "starting",
        urls: { get: "https://api.replicate.com/v1/predictions/video-1" },
      }),
    ]);
    const cloudflareFetch = createCloudflareReplicateFetch(
      REPLICATE_BASE_URL,
      fetchFunction
    );

    const response = await cloudflareFetch(
      `${REPLICATE_BASE_URL}/models/owner/video/predictions`,
      { method: "POST", headers: { authorization: "Bearer test" }, body: "{}" }
    );

    expect(calls).toHaveLength(1);
    expect(await response.json()).toMatchObject({
      status: "starting",
      urls: { get: `${REPLICATE_BASE_URL}/predictions/video-1` },
    });
  });

  test("returns a useful provider error for failed image predictions", async () => {
    const { fetchFunction } = sequentialFetch([
      jsonResponse({ id: "prediction-2", status: "starting" }),
      jsonResponse({
        id: "prediction-2",
        status: "failed",
        error: "model rejected the input",
      }),
    ]);
    await expect(predict(fetchFunction)).rejects.toThrow(
      "model rejected the input"
    );
  });

  test("passes Replicate delivery bytes through without parsing them", async () => {
    const binaryResponse = new Response(
      new Uint8Array([0x52, 0x49, 0x46, 0x46]),
      {
        headers: { "content-type": "image/webp" },
      }
    );
    const originalClone = binaryResponse.clone.bind(binaryResponse);
    let cloned = false;
    Object.defineProperty(binaryResponse, "clone", {
      value: () => {
        cloned = true;
        return originalClone();
      },
    });
    const { fetchFunction } = sequentialFetch([binaryResponse]);
    const cloudflareFetch = createCloudflareReplicateFetch(
      REPLICATE_BASE_URL,
      fetchFunction
    );

    const response = await cloudflareFetch(
      "https://replicate.delivery/output.webp"
    );

    expect(response).toBe(binaryResponse);
    expect(cloned).toBe(false);
  });
});

describe("createCloudflareGoogleVideoDownload", () => {
  test("downloads Veo files through BYOK and drops auth on CDN redirects", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      new Response(null, {
        status: 302,
        headers: { location: "https://storage.googleapis.com/video.mp4" },
      }),
      new Response(new Uint8Array([0, 0, 0, 24]), {
        headers: { "content-type": "video/mp4" },
      }),
    ]);
    const download = createCloudflareGoogleVideoDownload(
      GOOGLE_BASE_URL,
      {
        authorization: "Bearer provider-secret",
        "x-goog-api-key": "provider-secret",
        "cf-aig-authorization": "Bearer cloudflare-token",
      },
      fetchFunction
    );

    const result = await download({
      url: new URL(
        "https://generativelanguage.googleapis.com/v1beta/files/video:download?alt=media&key=provider-secret"
      ),
    });

    expect(result.data).toEqual(new Uint8Array([0, 0, 0, 24]));
    expect(result.mediaType).toBe("video/mp4");
    expect(calls[0]?.input).toBe(
      `${GOOGLE_BASE_URL}/files/video:download?alt=media`
    );
    const gatewayRequestHeaders = new Headers(calls[0]?.init?.headers);
    expect(gatewayRequestHeaders.has("authorization")).toBe(false);
    expect(gatewayRequestHeaders.has("x-goog-api-key")).toBe(false);
    expect(gatewayRequestHeaders.get("cf-aig-authorization")).toBe(
      "Bearer cloudflare-token"
    );
    expect(
      new Headers(calls[1]?.init?.headers).has("cf-aig-authorization")
    ).toBe(false);
  });
});

describe("createCloudflareOpenRouterVideoDownload", () => {
  test("downloads video content through BYOK without credentialing other URLs", async () => {
    const { calls, fetchFunction } = sequentialFetch([
      new Response(null, {
        status: 302,
        headers: { location: "https://openrouter-cdn.example/video.mp4" },
      }),
      new Response(new Uint8Array([0, 0, 0, 24]), {
        headers: { "content-type": "video/mp4" },
      }),
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": "video/mp4" },
      }),
    ]);
    const download = createCloudflareOpenRouterVideoDownload(
      OPENROUTER_BASE_URL,
      {
        authorization: "Bearer provider-secret",
        "cf-aig-authorization": "Bearer cloudflare-token",
      },
      fetchFunction
    );

    const result = await download({
      url: new URL(
        "https://openrouter.ai/api/v1/videos/video-id/content?index=0"
      ),
    });
    await download({
      url: new URL("https://openrouter.ai/api/v1/models"),
    });

    expect(result.data).toEqual(new Uint8Array([0, 0, 0, 24]));
    expect(result.mediaType).toBe("video/mp4");
    expect(calls[0]?.input).toBe(
      `${OPENROUTER_BASE_URL}/videos/video-id/content?index=0`
    );
    const gatewayRequestHeaders = new Headers(calls[0]?.init?.headers);
    expect(gatewayRequestHeaders.has("authorization")).toBe(false);
    expect(gatewayRequestHeaders.get("cf-aig-authorization")).toBe(
      "Bearer cloudflare-token"
    );
    expect(
      new Headers(calls[1]?.init?.headers).has("cf-aig-authorization")
    ).toBe(false);
    expect(calls[2]?.input).toBe("https://openrouter.ai/api/v1/models");
    expect(
      new Headers(calls[2]?.init?.headers).has("cf-aig-authorization")
    ).toBe(false);
  });
});

describe("gateway model factories", () => {
  test("explicit Vercel mode returns Vercel gateway models", () => {
    process.env.AI_CLI_GATEWAY = "vercel";

    expect(
      modelMetadata(languageModel("openai/gpt-5-mini")).provider
    ).toContain("gateway");
    expect(modelMetadata(imageModel("openai/gpt-image-1")).modelId).toBe(
      "openai/gpt-image-1"
    );
    expect(modelMetadata(videoModel("google/veo")).modelId).toBe("google/veo");
    expect(modelMetadata(speechModel("openai/tts-1")).modelId).toBe(
      "openai/tts-1"
    );
    expect(modelMetadata(transcriptionModel("openai/whisper-1")).modelId).toBe(
      "openai/whisper-1"
    );
  });

  test("default Cloudflare mode validates account configuration before model creation", () => {
    delete process.env.AI_CLI_GATEWAY;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;

    expect(() => languageModel("openai/gpt-5-mini")).toThrow(
      "CLOUDFLARE_ACCOUNT_ID is required"
    );
  });

  test("default Cloudflare mode constructs routed provider models without requests", () => {
    delete process.env.AI_CLI_GATEWAY;
    process.env.CLOUDFLARE_ACCOUNT_ID = "account";
    delete process.env.CLOUDFLARE_AI_GATEWAY_TOKEN;
    process.env.CLOUDFLARE_API_TOKEN = "cloudflare-token";
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.REPLICATE_API_TOKEN;
    delete process.env.FAL_API_KEY;
    delete process.env.FAL_KEY;

    expect(
      modelMetadata(languageModel("openrouter/openai/gpt-5-mini")).modelId
    ).toBe("openai/gpt-5-mini");
    expect(
      modelMetadata(imageModel("replicate/owner/image-model")).modelId
    ).toBe("owner/image-model");
    expect(modelMetadata(videoModel("google/veo-model")).modelId).toBe(
      "veo-model"
    );
    expect(modelMetadata(speechModel("openai/tts-1")).modelId).toBe("tts-1");
    expect(
      modelMetadata(transcriptionModel("google/transcribe-model")).modelId
    ).toBe("transcribe-model");
    expect(modelMetadata(imageModel("fal/fal-ai/flux/schnell")).modelId).toBe(
      "fal-ai/flux/schnell"
    );
    expect(
      modelMetadata(videoModel("fal/fal-ai/wan/v2.2-5b/image-to-video")).modelId
    ).toBe("fal-ai/wan/v2.2-5b/image-to-video");
    expect(modelMetadata(videoModel("fal-ai/minimax/h3-max")).modelId).toBe(
      "minimax/h3-max"
    );
    expect(
      modelMetadata(speechModel("fal/fal-ai/minimax/speech-02-turbo")).modelId
    ).toBe("fal-ai/minimax/speech-02-turbo");
    expect(modelMetadata(transcriptionModel("fal/fal-ai/wizper")).modelId).toBe(
      "wizper"
    );
  });
});

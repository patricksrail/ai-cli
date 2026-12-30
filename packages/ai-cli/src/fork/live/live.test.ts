/** Exercise the built Node CLI, including SDK serialization and normal exit.
 * loopback.mjs redirects Undici to localhost and prevents hardware access. */
import { expect, test } from "bun:test";
import { join } from "node:path";

const input = Buffer.alloc(4800, 1);
const reply = Buffer.alloc(4800, 2);

async function run(args: string[], scenario = "success") {
  const interactive = !args.includes("--pcm");
  const frames: Record<string, any>[] = [];
  let requests = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, server) {
      requests++;
      if (scenario === "reject")
        return new Response("gateway unauthorized", { status: 401 });
      if (!server.upgrade(req))
        return new Response("upgrade required", { status: 426 });
    },
    websocket: {
      open(ws) {
        ws.send(
          JSON.stringify({
            type: "session.created",
            session: { id: "session" },
          })
        );
      },
      message(ws, data) {
        const frame = JSON.parse(data.toString());
        frames.push(frame);
        const send = (type: string, fields: object = {}) =>
          ws.send(JSON.stringify({ type, ...fields }));
        if (frame.type === "session.update") {
          if (scenario === "timeout") return;
          if (scenario === "disconnect")
            return ws.close(1011, "provider unavailable");
          if (scenario === "error")
            return void send("error", {
              error: { code: "invalid_model", message: "Unknown model" },
            });
          send("session.updated");
          if (scenario === "manual")
            setTimeout(() => {
              proc.stdin.write("\n");
              void proc.stdin.flush();
            }, 40);
        }
        if (
          scenario === "manual" &&
          frame.type === "input_audio_buffer.append" &&
          frames.filter((f) => f.type === frame.type).length === 8
        ) {
          proc.stdin.write("\n");
          void proc.stdin.flush();
        }
        const auto = frames[0]?.session?.audio.input.turn_detection;
        if (
          frame.type === "response.create" ||
          (auto &&
            frame.type === "input_audio_buffer.append" &&
            frames.length === 2)
        ) {
          send("response.created", { response: { id: "turn" } });
          if (scenario === "failed")
            return void send("response.done", {
              response: {
                id: "turn",
                status: "failed",
                status_details: { error: { message: "Balance exhausted" } },
              },
            });
          send("response.output_audio.delta", {
            item_id: "item",
            response_id: "turn",
            delta: (interactive ? Buffer.alloc(48000) : reply).toString(
              "base64"
            ),
          });
          if (interactive) {
            setTimeout(() => {
              if (scenario === "manual") {
                proc.stdin.write("\n");
                void proc.stdin.flush();
              } else send("input_audio_buffer.speech_started");
            }, 125);
          } else {
            send("response.done", {
              response: { id: "turn", status: "completed" },
            });
          }
        }
        if (frame.type === "conversation.item.truncate") proc.kill("SIGINT");
      },
    },
  });
  const proc = Bun.spawn(
    [
      "node",
      "--import",
      join(import.meta.dir, "loopback.mjs"),
      join(import.meta.dir, "../../../dist/index.js"),
      "live",
      ...args,
    ],
    {
      env: {
        PATH: process.env.PATH,
        TEST_SOCKET: `ws://127.0.0.1:${server.port}`,
        TEST_TERMINAL: interactive ? "1" : "",
        TEST_SCENARIO: scenario,
        CLOUDFLARE_ACCOUNT_ID: "account",
        CLOUDFLARE_AI_GATEWAY_TOKEN: "test-token",
        OPENAI_API_KEY: "unused-test-secret",
      },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      timeout: 7000,
    }
  );
  if (!interactive) {
    proc.stdin.write(input);
    void proc.stdin.end();
  }
  try {
    const [code, out, err] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).arrayBuffer(),
      new Response(proc.stderr).text(),
    ]);
    expect(err).not.toMatch(/test-token|unused-test-secret/);
    return { code, out: Buffer.from(out), err, frames, requests };
  } finally {
    // Bun 1.3.5 stops listening immediately but its promise can stay pending
    // after the server closes a WebSocket with 1011. The child has exited.
    void server.stop(true);
  }
}

for (const mode of ["server-vad", "semantic-vad", "disabled"]) {
  test(`loopback: SDK serializes ${mode} and returns only PCM on stdout`, async () => {
    const { code, out, err, frames, requests } = await run([
      "--pcm",
      "--turn-detection",
      mode,
    ]);
    expect(code, err).toBe(0);
    expect(requests).toBe(1);
    expect(out).toEqual(reply);
    const manual = mode === "disabled";
    expect(frames[0]?.session.audio.input.turn_detection).toEqual(
      manual ? null : { type: mode.replace("-", "_") }
    );
    expect(frames[1]?.audio).toBe(input.toString("base64"));
    expect(frames.some((frame) => frame.type === "response.create")).toBe(
      manual
    );
    expect(
      frames.some((frame) => frame.type === "input_audio_buffer.commit")
    ).toBe(manual);
  }, 9000);
}

for (const mode of ["manual", "auto"]) {
  test(`loopback: ${mode} interruption truncates a playing reply and Ctrl+C exits`, async () => {
    const { code, err, frames } = await run(
      mode === "manual" ? ["--turn-detection", "disabled"] : [],
      mode
    );
    expect(code, err).toBe(0);
    const truncate = frames.find(
      (frame) => frame.type === "conversation.item.truncate"
    );
    expect(truncate?.item_id).toBe("item");
    expect(truncate?.audio_end_ms).toBeGreaterThan(0);
    expect(truncate?.audio_end_ms).toBeLessThan(500);
    expect(frames.some((frame) => frame.type === "response.cancel")).toBe(
      mode === "manual"
    );
  }, 9000);
}

test("local mic check never opens a socket", async () => {
  const { code, err, requests } = await run(["--check"]);
  expect(code, err).toBe(0);
  expect(requests).toBe(0);
}, 9000);

test("a disconnected mic cannot pass a partial check", async () => {
  const { code, err, requests } = await run(["--check"], "short-mic");
  expect(code).toBe(1);
  expect(err).toContain("two seconds of audio");
  expect(requests).toBe(0);
});

test("a missing input device fails before opening a paid session", async () => {
  const { code, err, requests } = await run([], "no-mic");
  expect(code).toBe(1);
  expect(err).toContain("microphone access");
  expect(requests).toBe(0);
});

test("unsupported routes fail before the network", async () => {
  for (const args of [
    ["--gateway", "vercel"],
    ["-m", "google/gemini-live"],
    ["-m", "openrouter/openai/gpt-realtime"],
    ["-m", "openai/gpt-live-1.2"],
    ["-m", "openai/gpt-realtime-whisper"],
    ["-m", "openai/gpt-realtime-translate"],
  ]) {
    const { code, err, requests } = await run(["--pcm", ...args]);
    expect(code).toBe(1);
    expect(err).toContain("OpenAI Realtime");
    expect(requests).toBe(0);
  }
}, 9000);

test("loopback: handshake, provider and disconnect failures exit after one attempt", async () => {
  for (const [failure, message] of [
    ["reject", "HTTP 401"],
    ["error", "Unknown model"],
    ["failed", "Balance exhausted"],
    ["timeout", "No complete reply"],
    ["disconnect", "1011"],
  ] as const) {
    const { code, err, requests } = await run(["--pcm"], failure);
    expect(code, err).toBe(1);
    expect(err).toContain(message);
    expect(requests).toBe(1);
  }
}, 9000);

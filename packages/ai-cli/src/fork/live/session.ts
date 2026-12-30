/** The AI SDK translates all session events. Cloudflare's WebSocket uses
 * /openai?model=… and a gateway token in place of OpenAI authorization.
 * https://developers.cloudflare.com/ai-gateway/usage/websockets-api/realtime-api/ */
import {
  experimental_connectRealtime as connectRealtime,
  type Experimental_RealtimeConnection as Connection,
  type Experimental_RealtimeSessionConfig as SessionConfig,
} from "ai";

import {
  cloudflareProviderBaseURL,
  createCloudflareProviders,
  resolveCloudflareGatewayConfig,
} from "../../lib/gateway.js";
import { bytesPerMs, type openAudio } from "./audio.js";

type TurnMode = NonNullable<SessionConfig["turnDetection"]>["type"];
interface Session {
  modelId: string;
  mode: TurnMode;
  controller: AbortController;
  devices?: Awaited<ReturnType<typeof openAudio>>;
  pcm: Uint8Array | null;
}

async function gatewaySocket(modelId: string, controller: AbortController) {
  // Loading Undici eagerly slows every command, including --version.
  const { WebSocket, errors, getGlobalDispatcher, interceptors } =
    await import("undici");
  const config = resolveCloudflareGatewayConfig();
  const url = new URL(cloudflareProviderBaseURL("openai", config));
  url.protocol = "wss:";
  url.searchParams.set("model", modelId);

  // Undici otherwise retries a 401 handshake and the SDK only reports a
  // generic socket failure. Surface the status without echoing auth details.
  const dispatcher = getGlobalDispatcher().compose(
    interceptors.responseError(),
    (dispatch) => (options, handler) => {
      const onError = handler.onResponseError?.bind(handler);
      handler.onResponseError = (ctl, error) => {
        if (error instanceof errors.ResponseError)
          controller.abort(
            new Error(
              `Cloudflare rejected the live connection (HTTP ${error.statusCode}). Check ai doctor --provider openai.`
            )
          );
        onError?.(ctl, error);
      };
      return dispatch(options, handler);
    }
  );

  return class extends WebSocket {
    constructor() {
      super(url, {
        dispatcher,
        protocols: ["realtime"],
        headers: { ...config.headers, "cf-aig-collect-log-payload": "false" },
      });
    }
  };
}

export async function converse(session: Session) {
  const { controller, modelId, pcm } = session;
  const deadline = setTimeout(
    () =>
      controller.abort(
        new Error(
          pcm
            ? "No complete reply within 30 seconds."
            : "Live session setup timed out."
        )
      ),
    30_000
  );
  let connection: Connection | undefined;
  try {
    connection = await connectRealtime({
      model: createCloudflareProviders().openai.experimental_realtime(modelId),
      webSocket: await gatewaySocket(modelId, controller),
      abortSignal: controller.signal,
      // Cloudflare can upgrade before OpenAI is ready. An immediate update
      // then closes the socket with 1011. Wait for session-created below.
      sessionConfig: false,
    });
    await runSession(connection, session, () => {
      if (!pcm) clearTimeout(deadline);
    });
  } finally {
    clearTimeout(deadline);
    await connection?.close({ timeoutMs: 1000 });
  }
}

async function runSession(
  connection: Connection,
  session: Session,
  ready: () => void
) {
  const { controller, devices, mode, pcm } = session;
  const { send } = connection;
  const manual = mode === "disabled";
  let listening = false;
  let recording = false;
  let captured = 0;
  let responseId: string | undefined;
  let itemId: string | undefined;
  let interruptedResponse: string | undefined;

  const fail = (error: unknown) => controller.abort(error);
  const append = (data: Uint8Array) =>
    send({
      type: "input-audio-append",
      audio: Buffer.from(data).toString("base64"),
    });

  // Drain the device during setup. Do not send speech from before the
  // listening prompt, or between Enter presses in manual mode.
  async function capture() {
    if (!devices) return;
    for await (const chunk of devices.input) {
      if (controller.signal.aborted) return;
      if (!listening || (manual && !recording)) continue;
      if (manual) captured += chunk.length;
      await append(chunk);
    }
    if (!controller.signal.aborted) throw new Error("Microphone disconnected.");
  }

  async function commit() {
    await send({ type: "input-audio-commit" });
    await send({ type: "response-create" });
  }

  // The server cancels active VAD replies. For both modes, discard queued
  // sound and remove the unheard tail from the next turn's context.
  async function interrupt() {
    // A late delta can arrive even if we interrupted before the first sample.
    if (responseId) {
      interruptedResponse = responseId;
      if (manual) await send({ type: "response-cancel" });
    }
    if (!itemId) return;
    const audioEndMs = devices?.output.stop();
    if (audioEndMs !== undefined)
      await send({
        type: "conversation-item-truncate",
        itemId,
        contentIndex: 0,
        audioEndMs,
      });
    itemId = undefined;
  }

  async function enter() {
    if (!recording) {
      await interrupt();
      captured = 0;
      recording = true;
      console.error("Listening. Press Enter to send.");
    } else if (captured < 100 * bytesPerMs) {
      console.error("Speak for at least 100 ms, then press Enter.");
    } else {
      recording = false;
      await commit();
      console.error("Press Enter for another turn.");
    }
  }

  async function start() {
    ready();
    listening = true;
    if (pcm) {
      // VAD needs trailing silence. Explicit turns use the same commit as Enter.
      for (let i = 0; i < pcm.length; i += bytesPerMs * 100)
        await append(pcm.subarray(i, i + bytesPerMs * 100));
      if (manual) await commit();
      else await append(Buffer.alloc(2000 * bytesPerMs));
    } else if (manual) {
      console.error("Press Enter to speak.");
      process.stdin.on("data", onEnter);
    } else console.error("Listening. Pause for a reply.");
  }
  function onEnter() {
    void enter().catch(fail);
  }

  const quit = () => controller.abort();
  if (manual && devices) process.stdin.once("end", quit);
  void capture().catch(fail);
  try {
    for await (const event of connection.events) {
      if (controller.signal.aborted) return;
      switch (event.type) {
        case "session-created":
          await send({
            type: "session-update",
            config: {
              outputModalities: ["audio"],
              turnDetection: { type: mode },
            },
          });
          break;
        case "session-updated":
          if (!listening) await start();
          break;
        case "speech-started":
          await interrupt();
          break;
        case "response-created":
          responseId = event.responseId;
          itemId = undefined;
          break;
        case "audio-delta": {
          if (event.responseId === interruptedResponse) break;
          itemId = event.itemId;
          const audio = Buffer.from(event.delta, "base64");
          if (devices) void devices.output.play(audio).catch(fail);
          else process.stdout.write(audio);
          break;
        }
        case "audio-transcript-done":
          if (event.responseId !== interruptedResponse)
            console.error(event.transcript);
          break;
        case "response-done":
          if (event.responseId === responseId) responseId = undefined;
          if (event.status === "cancelled" && devices) break;
          if (event.status !== "completed") {
            // The normalized event only carries status, not the reason.
            const raw = event.raw as {
              response?: { status_details?: { error?: { message?: string } } };
            };
            throw new Error(
              raw.response?.status_details?.error?.message ??
                `Live response ${event.status}.`
            );
          }
          if (event.responseId === interruptedResponse) break;
          if (!itemId) throw new Error("Live response contained no audio.");
          if (pcm) return;
          void devices?.output.finish().catch(fail);
          break;
        case "error":
          throw new Error(
            `OpenAI Realtime (${event.code ?? "error"}): ${event.message}`
          );
      }
    }
    if (!controller.signal.aborted)
      throw new Error("Live session closed by the gateway.");
  } finally {
    if (manual && devices) {
      process.stdin.off("data", onEnter);
      process.stdin.off("end", quit);
      process.stdin.pause();
    }
  }
}

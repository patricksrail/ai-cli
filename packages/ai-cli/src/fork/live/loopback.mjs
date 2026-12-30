// Only loaded by the built-CLI tests. Keep the real SDK, WebSocket handshake
// and frame parser, but send every connection to the local test server.
import { strict as assert } from "node:assert";
import { createRequire, registerHooks } from "node:module";

const undici = createRequire(import.meta.url)("undici");
if (process.env.TEST_SCENARIO === "timeout") {
  const schedule = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...args) =>
    schedule(fn, ms === 30_000 ? 350 : ms, ...args);
}
undici.WebSocket = class extends undici.WebSocket {
  constructor(url, options) {
    assert.equal(url.origin, "wss://gateway.ai.cloudflare.com");
    assert.equal(url.pathname, "/v1/account/ai-cli/openai");
    assert.equal(url.searchParams.get("model"), "gpt-realtime-2.1-mini");
    assert.deepEqual(options.headers, {
      "cf-aig-authorization": "Bearer test-token",
      "cf-aig-no-wholesale": "true",
      "cf-aig-collect-log-payload": "false",
    });
    super(process.env.TEST_SOCKET, options);
  }
};

// Never touch a real device. A synthetic mic returns a fixed nonzero level
// and a timed silent output lets us exercise interruptions during playback.
const terminal = process.env.TEST_TERMINAL;
const urls = {
  "@audio/mic": import.meta.resolve("@audio/mic"),
  "@audio/speaker": import.meta.resolve("@audio/speaker"),
};
registerHooks({
  resolve(id, context, next) {
    if (id !== "@audio/mic" && id !== "@audio/speaker")
      return next(id, context);
    assert.ok(terminal, "Headless invocation loaded a native audio module");
    const stub =
      id === "@audio/mic"
        ? `
      import mic from "@audio/mic";
      export default () => {
        if (process.env.TEST_SCENARIO === "no-mic") throw new Error("No input device");
        const read = mic({ backend:"null", sampleRate:24000, bufferSize:20 });
        const blocks = read[Symbol.asyncIterator].bind(read);
        read[Symbol.asyncIterator] = async function* () {
          for await (const chunk of { [Symbol.asyncIterator]: blocks }) {
            yield chunk.fill(1);
            if (process.env.TEST_SCENARIO === "short-mic") return;
          }
        };
        return read;
      } `
        : `
      import speaker from "@audio/speaker";
      export default () => speaker({backend:"null", sampleRate:24000, channels:1});`;
    const source = stub.replace(id, urls[id]);
    return {
      shortCircuit: true,
      url: "data:text/javascript," + encodeURIComponent(source),
    };
  },
});
if (terminal) Object.defineProperty(process.stdin, "isTTY", { value: true });

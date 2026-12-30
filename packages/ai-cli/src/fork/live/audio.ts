/** Terminal devices and interruptible playback for 24 kHz mono PCM16. */
import { setTimeout as delay } from "node:timers/promises";

import type { ReadFn } from "@audio/mic";
import type { WriteFn } from "@audio/speaker";

const format = {
  sampleRate: 24000,
  channels: 1,
  bitDepth: 16,
  bufferSize: 20,
  backend: "miniaudio",
} as const;
export const bytesPerMs = (format.sampleRate / 1000) * (format.bitDepth / 8);

/** Only terminal sessions load native code. Force a real device because both
 * packages can silently substitute a null device when permission is denied. */
export async function openAudio() {
  const [{ default: mic }, { default: speaker }] = await Promise.all([
    import("@audio/mic"),
    import("@audio/speaker"),
  ]);
  const input = mic(format);
  try {
    return { input, output: new Playback(() => speaker(format)) };
  } catch (error) {
    input.close();
    throw error;
  }
}

/** Queue writes in order, without blocking the incoming speech-started event.
 * An interrupt drops the whole queue, including the native device buffer. */
export class Playback {
  private speaker?: WriteFn;
  private pending = Promise.resolve();
  private playing = false;
  private submitted = 0;

  constructor(private readonly open: () => WriteFn) {
    this.speaker = open();
  }

  play(audio: Buffer) {
    const speaker = (this.speaker ??= this.open());
    this.playing = true;
    this.pending = this.pending.then(async () => {
      // Short writes bound the uncounted part of a chunk on interruption.
      const size = format.bufferSize * bytesPerMs;
      for (let i = 0; i < audio.length && speaker === this.speaker; i += size) {
        const chunk = audio.subarray(i, i + size);
        await new Promise<void>((resolve, reject) =>
          speaker(chunk, (error) =>
            error && speaker === this.speaker ? reject(error) : resolve()
          )
        );
        if (speaker === this.speaker) this.submitted += chunk.length;
      }
    });
    return this.pending;
  }

  async finish() {
    const pending = this.pending;
    await pending;
    // Allow the device buffer to drain. A newer reply may already be queued.
    await delay(format.bufferSize);
    if (this.pending === pending) {
      this.playing = false;
      this.submitted = 0;
    }
  }

  stop() {
    this.speaker?.close();
    this.speaker = undefined;
    this.pending = Promise.resolve();
    if (!this.playing) return;
    // @audio/speaker 2.5 wakes a writer below half a power-of-two ring.
    // Discount 256 buffered PCM16 samples at 24 kHz, 20 ms per write.
    // https://github.com/audiojs/speaker/blob/058ae1871785e495cd30a109936d1376c41c3991/native/speaker.c#L179-L186
    const playedMs = Math.max(
      0,
      Math.floor((this.submitted - 256 * 2) / bytesPerMs)
    );
    this.playing = false;
    this.submitted = 0;
    return playedMs;
  }
}

/** A short local loopback. Never save or transmit the test recording. */
export async function checkAudio(input: ReadFn, output: Playback) {
  console.error(
    "Speak for two seconds. You should hear it played back locally."
  );
  const chunks: Buffer[] = [];
  const target = 2000 * bytesPerMs;
  let bytes = 0;
  // A denied or disconnected device can open without ever delivering audio.
  const deadline = setTimeout(() => input.close(), 5000);
  try {
    for await (const chunk of input) {
      chunks.push(Buffer.from(chunk));
      bytes += chunk.length;
      if (bytes >= target) break;
    }
  } finally {
    clearTimeout(deadline);
  }
  const audio = Buffer.concat(chunks);
  // Closing the mic can leave a partial recording. Don't reopen the speaker.
  if (bytes < target || !audio.some((byte) => byte !== 0))
    throw new Error(
      "Couldn't record two seconds of audio. Check the input device and microphone permission."
    );
  await output.play(audio);
  await output.finish();
}

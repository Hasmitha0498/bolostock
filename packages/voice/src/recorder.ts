/**
 * Browser microphone recorder (headless). Captures raw samples with an
 * AudioWorklet, downsamples to 16 kHz mono and hands back a WAV Blob, because
 * Gnani's REST speech-to-text does not accept the webm that Chrome records.
 *
 * Events follow the contract: IDLE, REQUESTING_PERMISSION, LISTENING,
 * PROCESSING, READY (with audio), ERROR (with errorCode), CANCELLED.
 * UPLOADING is the host's step: it posts READY audio to /api/voice/interpret.
 *
 * Privacy: the microphone is requested only on start(), released on stop,
 * cancel and dispose, and no audio is kept after READY is emitted.
 */
import type { VoiceRecorderController, VoiceRecorderEvent, VoiceRecorderOptions, VoiceRecorderState } from "../../contracts/voice";
import { VOICE_ERROR } from "./errors";
import { TARGET_SAMPLE_RATE, downsample, encodeWav, floatToPcm16, peak } from "./wav";

const DEFAULT_MAX_MS = 30_000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const MIN_DURATION_MS = 300;
/** Below this peak level the recording is treated as silence. */
const SILENCE_PEAK = 0.01;

const WORKLET_SOURCE = `
class BoloPcmCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(2048); this.length = 0; }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.buffer[this.length++] = channel[i];
        if (this.length === this.buffer.length) { this.port.postMessage(this.buffer.slice(0)); this.length = 0; }
      }
    }
    return true;
  }
}
registerProcessor("bolo-pcm-capture", BoloPcmCapture);
`;

type Capture = {
  stream: MediaStream;
  context: AudioContext;
  node: AudioWorkletNode;
  source: MediaStreamAudioSourceNode;
  sink: GainNode;
  chunks: Float32Array[];
  samples: number;
  startedAt: number;
  timer: ReturnType<typeof setTimeout>;
};

export function isRecordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext !== false &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof AudioContext !== "undefined" &&
    typeof AudioWorkletNode !== "undefined"
  );
}

function permissionCode(error: unknown): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return VOICE_ERROR.PERMISSION_DENIED;
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError") return VOICE_ERROR.NO_AUDIO;
  return VOICE_ERROR.UNSUPPORTED_BROWSER;
}

const MESSAGES: Record<string, string> = {
  [VOICE_ERROR.PERMISSION_DENIED]: "Microphone access was blocked.",
  [VOICE_ERROR.NO_AUDIO]: "We didn't hear anything.",
  [VOICE_ERROR.UNSUPPORTED_BROWSER]: "This browser can't record audio here.",
  [VOICE_ERROR.AUDIO_TOO_LARGE]: "That recording is too long.",
};

export function createVoiceRecorder(options: VoiceRecorderOptions = {}): VoiceRecorderController {
  const maxMs = options.maxDurationMs ?? DEFAULT_MAX_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  // 16-bit mono at 16 kHz, plus the 44-byte WAV header.
  const maxSamples = Math.min(Math.floor((maxBytes - 44) / 2), Math.floor((maxMs / 1000) * TARGET_SAMPLE_RATE));

  const listeners = new Set<(event: VoiceRecorderEvent) => void>();
  let state: VoiceRecorderState = "IDLE";
  let capture: Capture | null = null;
  let workletUrl: string | null = null;
  let disposed = false;
  /** Incremented on every start/cancel so a late async step from an old attempt is ignored. */
  let attempt = 0;

  const emit = (event: VoiceRecorderEvent) => {
    state = event.state;
    for (const listener of listeners) listener(event);
  };
  const fail = (errorCode: string) => emit({ state: "ERROR", errorCode, message: MESSAGES[errorCode] ?? "Recording failed." });

  async function teardown() {
    const c = capture;
    capture = null;
    if (!c) return;
    clearTimeout(c.timer);
    c.node.port.onmessage = null;
    try {
      c.source.disconnect();
      c.node.disconnect();
      c.sink.disconnect();
    } catch {
      // Already disconnected.
    }
    c.stream.getTracks().forEach((t) => t.stop());
    await c.context.close().catch(() => undefined);
  }

  async function start() {
    if (disposed || state === "REQUESTING_PERMISSION" || state === "LISTENING" || state === "PROCESSING") return;
    const mine = ++attempt;
    if (!isRecordingSupported()) return fail(VOICE_ERROR.UNSUPPORTED_BROWSER);
    emit({ state: "REQUESTING_PERMISSION" });

    // Prepare the audio graph while the permission prompt is open, so recording
    // starts as soon as the microphone is granted and the first word is not lost.
    // Creating the AudioContext inside the tap also keeps it from starting suspended.
    let context: AudioContext;
    let workletReady: Promise<void>;
    try {
      context = new AudioContext();
      workletUrl ??= URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "application/javascript" }));
      workletReady = context.audioWorklet.addModule(workletUrl);
      workletReady.catch(() => undefined);
    } catch {
      if (mine === attempt) fail(VOICE_ERROR.UNSUPPORTED_BROWSER);
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      await context.close().catch(() => undefined);
      if (mine === attempt) fail(permissionCode(error));
      return;
    }
    if (mine !== attempt || disposed) {
      stream.getTracks().forEach((t) => t.stop());
      await context.close().catch(() => undefined);
      return;
    }

    try {
      await workletReady;
      const source = context.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(context, "bolo-pcm-capture");
      // A silent sink keeps the worklet in the rendering graph without playing the mic back.
      const sink = context.createGain();
      sink.gain.value = 0;
      source.connect(node).connect(sink).connect(context.destination);
      if (context.state === "suspended") await context.resume();
      if (mine !== attempt || disposed) throw new Error("superseded");

      const rate = context.sampleRate;
      const c: Capture = {
        stream,
        context,
        node,
        source,
        sink,
        chunks: [],
        samples: 0,
        startedAt: Date.now(),
        timer: setTimeout(() => void stop(), maxMs),
      };
      node.port.onmessage = (message: MessageEvent<Float32Array>) => {
        c.chunks.push(message.data);
        c.samples += message.data.length;
        if ((c.samples * TARGET_SAMPLE_RATE) / rate >= maxSamples) void stop();
      };
      capture = c;
      emit({ state: "LISTENING" });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      await context.close().catch(() => undefined);
      if (mine === attempt && !disposed) fail(VOICE_ERROR.UNSUPPORTED_BROWSER);
    }
  }

  async function stop() {
    if (state !== "LISTENING" || !capture) return;
    const c = capture;
    const rate = c.context.sampleRate;
    const duration = Date.now() - c.startedAt;
    emit({ state: "PROCESSING" });
    await teardown();

    const joined = new Float32Array(c.samples);
    let offset = 0;
    for (const chunk of c.chunks) {
      joined.set(chunk, offset);
      offset += chunk.length;
    }
    c.chunks.length = 0;

    if (duration < MIN_DURATION_MS || joined.length === 0 || peak(joined) < SILENCE_PEAK) return fail(VOICE_ERROR.NO_AUDIO);
    let samples = downsample(joined, rate);
    if (samples.length > maxSamples) samples = samples.subarray(0, maxSamples);
    const wav = encodeWav(floatToPcm16(samples));
    if (wav.byteLength > maxBytes) return fail(VOICE_ERROR.AUDIO_TOO_LARGE);
    emit({ state: "READY", audio: new Blob([wav as BlobPart], { type: "audio/wav" }), mimeType: "audio/wav" });
    state = "IDLE";
  }

  function cancel() {
    const wasActive = state === "REQUESTING_PERMISSION" || state === "LISTENING" || state === "PROCESSING";
    attempt++;
    void teardown();
    if (wasActive && !disposed) emit({ state: "CANCELLED" });
    else state = "IDLE";
  }

  function subscribe(listener: (event: VoiceRecorderEvent) => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function dispose() {
    attempt++;
    disposed = true;
    void teardown();
    listeners.clear();
    if (workletUrl) URL.revokeObjectURL(workletUrl);
    workletUrl = null;
  }

  return { start, stop, cancel, subscribe, dispose };
}

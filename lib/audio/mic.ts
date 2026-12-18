import { FRAME_SIZE, FrameAnalyzer, type Frame } from "./analyze";
import { audioContext } from "./synth";

export interface MicHandle {
  stop(): void;
}

/**
 * Opens the microphone and calls `onFrame` about 30 times a second with an
 * analysed window of sound. Echo cancellation and noise suppression are
 * switched off: they are built for speech and mangle piano notes.
 */
export async function startMic(onFrame: (frame: Frame) => void): Promise<MicHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  const ctx = audioContext();
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createAnalyser();
  node.fftSize = FRAME_SIZE;
  node.smoothingTimeConstant = 0;
  source.connect(node);
  const analyzer = new FrameAnalyzer(ctx.sampleRate);
  const buf = new Float32Array(FRAME_SIZE);
  const timer = window.setInterval(() => {
    node.getFloatTimeDomainData(buf);
    onFrame(analyzer.analyze(buf, performance.now()));
  }, 30);
  return {
    stop() {
      window.clearInterval(timer);
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

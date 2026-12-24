import { SAMPLE_RATE, encodeWav, hasSpeech, hear, loudness, mixToMono, newEar, toBase64 } from './logic.mjs';

const METER_MS = 50;

const MIC_ERRORS = {
  NotAllowedError: 'mic_denied',
  SecurityError: 'mic_denied',
  NotFoundError: 'mic_missing',
  OverconstrainedError: 'mic_missing',
  NotReadableError: 'mic_busy',
  AbortError: 'mic_busy',
  InvalidStateError: 'mic_busy',
  NotSupportedError: 'mic_unsupported',
};

const CANCELLED = { kind: 'cancelled' };
const SILENT = { kind: 'silent' };
const failed = (code) => ({ kind: 'failed', code });

/**
 * Call it inside a tap handler. `result` resolves to one of
 * { kind: 'speech', audio }, { kind: 'silent' }, { kind: 'cancelled' }, { kind: 'failed', code }.
 */
export function record(hooks) {
  let end;
  const ended = new Promise((resolve) => { end = resolve; });
  return {
    result: listen(ended, end, hooks),
    finish: () => end('finish'),
    cancel: () => end('cancel'),
  };
}

async function listen(ended, end, hooks) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return failed('mic_unsupported');
  let blob;
  try {
    blob = await capture(ended, end, hooks);
  } catch (error) {
    return failed(MIC_ERRORS[error.name] ?? 'mic_busy');
  }
  if (!blob) return CANCELLED;
  if (!blob.size) return SILENT;
  try {
    return await toSpeech(blob);
  } catch {
    return failed('bad_recording');
  }
}

/** Resolves to the recording, or null when cancelled. The microphone is off by the time it settles. */
async function capture(ended, end, { onListening, onLevel, onClosing }) {
  // iOS lets an AudioContext run only if it starts inside the tap, so this must stay ahead of every await.
  const context = new AudioContext();
  const asked = navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  let meter;
  try {
    const stream = await Promise.race([asked, ended]);
    if (!(stream instanceof MediaStream)) return null;

    const recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    // A phone call or an unplugged microphone ends the track.
    stream.getAudioTracks()[0].onended = () => end('finish');

    const measure = openMeter(context, stream);
    let ear = newEar();
    let last = performance.now();
    meter = setInterval(() => {
      const now = performance.now();
      const level = measure();
      ear = hear(ear, level, now - last);
      last = now;
      onLevel(level ?? 0, ear.totalMs);
      if (ear.verdict) end('finish');
    }, METER_MS);
    onListening();

    if (await ended === 'cancel') return null;
    clearInterval(meter);
    onClosing();
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    return new Blob(chunks, { type: recorder.mimeType });
  } finally {
    clearInterval(meter);
    asked.then((stream) => stream.getTracks().forEach((track) => track.stop()), () => {});
    context.close();
  }
}

/** Returns a function that reads the loudness now, or null while iOS holds the context paused. */
function openMeter(context, stream) {
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    if (context.state !== 'running') {
      context.resume().catch(() => {});
      return null;
    }
    analyser.getFloatTimeDomainData(samples);
    return loudness(samples);
  };
}

/**
 * The live meter only decides when to stop. Whether anything is sent is decided here, from the
 * recording itself, because silence sent to the model could come back as an invented event.
 */
async function toSpeech(blob) {
  const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const sound = await decoder.decodeAudioData(await blob.arrayBuffer());
  const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  const samples = mixToMono(channels);
  if (!hasSpeech(samples, sound.sampleRate)) return SILENT;
  return {
    kind: 'speech',
    audio: { mime: 'audio/wav', data: toBase64(encodeWav(samples, sound.sampleRate)) },
  };
}

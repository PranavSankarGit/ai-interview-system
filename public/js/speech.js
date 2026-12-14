export function getEnglishVoices() {
  if (!('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const english = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
  return english.length ? english : voices;
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Speak text aloud via Web Speech API and drive real-time lip-sync viseme updates.
 */
export function speakWithAvatar(text, opts = {}) {
  const {
    voiceName = '',
    rate = 1.0,
    muted = false,
    onStart = () => {},
    onViseme = () => {},
    onEnd = () => {},
  } = opts;

  stopSpeaking();

  const cleanText = String(text || '').trim();
  if (!cleanText) {
    onEnd();
    return () => {};
  }

  let cancelled = false;
  let rafId = null;
  let wordBoost = 0;
  let lastWordTime = performance.now();

  const animateLoop = (now) => {
    if (cancelled) return;
    const t = now * 0.001;
    const timeSinceWord = (now - lastWordTime) / 1000;
    const syllable = Math.abs(Math.sin(t * 11.5 * rate)) * 0.65 + Math.abs(Math.sin(t * 6.2)) * 0.35;
    const envelope = Math.max(0.2, Math.min(1, syllable * (0.65 + wordBoost * 0.55) * (timeSinceWord < 0.7 ? 1 : 0.72)));
    wordBoost *= 0.9;

    const wide = 0.35 + 0.45 * Math.abs(Math.cos(t * 7.8));
    onViseme({ open: envelope, wide, energy: envelope });
    rafId = requestAnimationFrame(animateLoop);
  };

  const cleanup = () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
    onViseme({ open: 0, wide: 0.25, energy: 0 });
  };

  if (muted || !('speechSynthesis' in window)) {
    onStart();
    rafId = requestAnimationFrame(animateLoop);
    const ms = Math.min(5000, Math.max(1800, cleanText.length * 42));
    const timer = setTimeout(() => {
      cleanup();
      onEnd();
    }, ms);
    return () => {
      clearTimeout(timer);
      cleanup();
    };
  }

  const utter = new SpeechSynthesisUtterance(cleanText);
  utter.rate = Math.max(0.75, Math.min(1.4, Number(rate) || 1.0));
  utter.pitch = 1.02;

  const voices = getEnglishVoices();
  if (voiceName) {
    const match = voices.find((v) => v.name === voiceName);
    if (match) utter.voice = match;
  } else if (voices.length) {
    const preferred =
      voices.find((v) => /natural|neural|google|aria|guy|jenny|zira|david/i.test(v.name)) || voices[0];
    utter.voice = preferred;
  }

  utter.onstart = () => {
    if (cancelled) return;
    onStart();
    lastWordTime = performance.now();
    rafId = requestAnimationFrame(animateLoop);
  };

  utter.onboundary = () => {
    wordBoost = 1.0;
    lastWordTime = performance.now();
  };

  utter.onend = () => {
    cleanup();
    onEnd();
  };

  utter.onerror = () => {
    cleanup();
    onEnd();
  };

  window.speechSynthesis.speak(utter);

  return () => {
    cleanup();
    stopSpeaking();
  };
}

/**
 * Dual-mode Microphone Speech-to-Text:
 * 1. If preferWhisper is true (OpenAI key configured) or browser SpeechRecognition hits 'network',
 *    records audio locally via MediaRecorder + WebAudio level meter and transcribes via /api/audio/transcribe.
 * 2. Otherwise uses browser SpeechRecognition with automatic fallback on 'network' error.
 */
export function createVoiceRecognizer({
  onTranscript,
  onStateChange,
  onAudioLevel = () => {},
  onStatus = () => {},
  onError,
  preferWhisper = false,
}) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

  let recognition = null;
  let mediaRecorder = null;
  let mediaStream = null;
  let audioCtx = null;
  let meterRaf = null;
  let chunks = [];
  let active = false;
  let mode = 'idle'; // 'speechrec' | 'recorder'
  let committedText = '';
  let useWhisperNext = Boolean(preferWhisper || !SpeechRec);

  function stopMeter() {
    if (meterRaf) {
      cancelAnimationFrame(meterRaf);
      meterRaf = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    onAudioLevel(0);
  }

  async function startRecorder(existingText) {
    if (!navigator.mediaDevices?.getUserMedia) {
      onError('Microphone access is unavailable in this browser.');
      return;
    }

    committedText = existingText ? existingText.trim() : '';
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onError('Microphone permission was denied. Please allow mic access in your browser bar.');
      return;
    }

    // Live audio level meter
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        audioCtx = new AC();
        const src = audioCtx.createMediaStreamSource(mediaStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!active) return;
          analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length / 128;
          onAudioLevel(Math.min(1, avg));
          meterRaf = requestAnimationFrame(tick);
        };
        active = true;
        meterRaf = requestAnimationFrame(tick);
      }
    } catch {
      // meter optional
    }

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';

    chunks = [];
    mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
    mode = 'recorder';
    active = true;
    onStateChange(true);
    onStatus('Recording mic audio locally... Click Stop Speaking when finished.');

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      stopMeter();
      if (mediaStream) {
        mediaStream.getTracks().forEach((t) => t.stop());
        mediaStream = null;
      }
      active = false;
      onStateChange(false);

      if (!chunks.length) return;
      const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
      onStatus('Transcribing your voice via OpenAI Whisper...');

      try {
        const base64 = await blobToBase64(blob);
        const res = await fetch('/api/audio/transcribe', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          onError(data.error || 'Could not transcribe audio. Connect an OpenAI API key for Whisper mic transcription.');
          return;
        }
        const combined = [committedText, data.text].filter(Boolean).join(' ').trim();
        onTranscript(combined);
        onStatus('Voice transcribed cleanly! Review or submit your answer.');
      } catch (err) {
        onError(err.message || 'Audio upload failed.');
      }
    };

    mediaRecorder.start(250);
  }

  function startSpeechRec(existingText) {
    committedText = existingText ? existingText.trim() + ' ' : '';
    recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    mode = 'speechrec';

    recognition.onstart = () => {
      active = true;
      onStateChange(true);
      onStatus('Listening via browser speech recognition...');
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          committedText += transcript.trim() + ' ';
        } else {
          interim += transcript;
        }
      }
      onTranscript((committedText + interim).trim());
    };

    recognition.onerror = (ev) => {
      if (ev.error === 'network') {
        active = false;
        onStateChange(false);
        useWhisperNext = true;
        if (preferWhisper) {
          startRecorder(existingText);
        } else {
          onError(
            'Browser cloud speech failed ("network" blocked by browser). Click "Connect OpenAI API" above to enable reliable OpenAI Whisper microphone transcription + live questions!'
          );
        }
        return;
      }
      if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
        onError(`Microphone error: ${ev.error}`);
      }
    };

    recognition.onend = () => {
      if (mode === 'speechrec') {
        active = false;
        onStateChange(false);
      }
    };

    try {
      recognition.start();
    } catch (e) {
      active = false;
      onStateChange(false);
      onError(e.message || 'Unable to start microphone.');
    }
  }

  return {
    supported: Boolean(SpeechRec || navigator.mediaDevices?.getUserMedia),
    setPreferWhisper(val) {
      useWhisperNext = Boolean(val);
    },
    start(existingText = '') {
      if (active) return;
      if (useWhisperNext) {
        startRecorder(existingText);
      } else {
        startSpeechRec(existingText);
      }
    },
    stop() {
      if (!active) return;
      if (mode === 'recorder' && mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
      } else if (mode === 'speechrec' && recognition) {
        active = false;
        recognition.stop();
      }
    },
    isRecording: () => active,
  };
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Tono de aviso de dos pulsos, repetido por el motor de audio del navegador.
function alarmBuffer(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(rate * 2.6), rate);
  const samples = buffer.getChannelData(0);
  const seconds = 0.24;
  const fade = 0.025;
  for (const offset of [0, 0.41]) {
    const start = Math.round(rate * offset);
    for (let index = 0; index < Math.floor(rate * seconds); index++) {
      const t = index / rate;
      const envelope = Math.min(1, t / fade, (seconds - t) / fade);
      samples[start + index] = 0.18 * envelope * Math.sin(2 * Math.PI * 880 * t);
    }
  }
  return buffer;
}

export function createSosAlarm(button, status) {
  let context = null;
  let buffer = null;
  let sound = null;
  let pending = false;
  let enabled = false;
  let blocked = false;

  function stopSound() {
    if (!sound) return;
    sound.stop();
    sound.disconnect();
    sound = null;
  }

  function refresh() {
    const running = context?.state === "running";
    if (enabled && pending && running && !sound) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(context.destination);
      source.start();
      sound = source;
    } else if (!enabled || !pending || !running) {
      stopSound();
    }

    button.textContent = enabled && running ? "Desactivar sonido SOS" : "Activar sonido SOS";
    button.setAttribute("aria-pressed", String(enabled && running));
    const message = sound ? "Alarma sonando" : enabled && running ? "Sonido activado" :
      blocked || enabled ? "Haz clic para habilitar el audio." : "Sonido desactivado";
    if (status.textContent !== message) status.textContent = message;
  }

  button.onclick = () => {
    if (enabled && context?.state === "running") {
      enabled = false;
      refresh();
      return;
    }
    try {
      if (!context || context.state === "closed") {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) throw new Error("Audio no disponible");
        context = new Audio();
        buffer = alarmBuffer(context);
        context.onstatechange = refresh;
      }
      enabled = true;
      blocked = false;
      const current = context;
      current.resume().then(() => {
        if (context === current) refresh();
      }, () => {
        if (context !== current) return;
        enabled = false;
        blocked = true;
        refresh();
      });
    } catch {
      enabled = false;
      blocked = true;
    }
    refresh();
  };

  return {
    setPending(value) {
      pending = value;
      refresh();
    },
    reset() {
      enabled = pending = blocked = false;
      stopSound();
      const current = context;
      context = buffer = null;
      if (current) {
        current.onstatechange = null;
        if (current.state !== "closed") current.close().catch(() => {});
      }
      refresh();
    }
  };
}

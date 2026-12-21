// Gemeinsamer begrenzter Mix für Klinge, Schusswaffen, Schritte und Landung.
let audio, noise, output, room;
export function enableAudio() {
  if (!window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    output = audio.createDynamicsCompressor();
    output.threshold.value = -17;
    output.ratio.value = 6;
    output.connect(audio.destination);
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    // Kurze frühe Reflexionen in der Metallhalle.
    room = audio.createGain();
    for (const [seconds, pan, level] of [[.031, -.7, .14], [.054, .8, .105], [.093, -.3, .06]]) {
      const delay = audio.createDelay();
      delay.delayTime.value = seconds;
      const damp = audio.createBiquadFilter();
      damp.frequency.value = 2900;
      const gain = audio.createGain();
      gain.gain.value = level;
      const stereo = audio.createStereoPanner();
      stereo.pan.value = pan;
      room.connect(delay).connect(damp).connect(gain).connect(stereo).connect(output);
    }
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
}

// Formbares Rauschband oder Ton mit Hüllkurve und Bewegung im Stereofeld.
function layer(delay, duration, level, from, to, type = '', attack = .004, pan = 0, endPan = pan) {
  const t = audio.currentTime + delay;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(.0001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + attack);
  gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
  const stereo = audio.createStereoPanner();
  stereo.pan.setValueAtTime(pan, t);
  stereo.pan.linearRampToValueAtTime(endPan, t + duration * .7);
  gain.connect(stereo);
  stereo.connect(output);
  stereo.connect(room);
  const source = type ? audio.createOscillator() : audio.createBufferSource();
  let pitch;
  if (type) {
    source.type = type;
    source.connect(gain);
    pitch = source.frequency;
  } else {
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = .77;
    source.connect(filter).connect(gain);
    pitch = filter.frequency;
  }
  pitch.setValueAtTime(from, t);
  pitch.exponentialRampToValueAtTime(to, t + duration * .86);
  if (type) source.start(t);
  else source.start(t, Math.random() * Math.max(0, .98 - duration));
  source.stop(t + duration);
}

export function bladeSound(event) {
  if (!audio) return;
  const { type, speed, combo, blocked } = event;
  const power = Math.min(1, .32 + speed * .038);
  const pitch = (.94 + Math.random() * .11) * (combo === 3 ? .78 : combo === 2 ? 1.12 : 1);
  const side = combo === 2 ? -.65 : .65;
  if (type === 'air') {
    // Der Luftzug wächst zur Mitte des Bogens an und wandert mit der Klinge.
    layer(0, .26, .63*power, 430*pitch, 2700*pitch, '', .043, side, -side);
    layer(.028, .22, .47*power, 5900*pitch, 420, '', .027, side*.55, -side);
    layer(.012, .22, .46*power, 310, 87, '', .037, side*.5, -side);
    layer(.032, .155, .046*power, 1130*pitch, 540*pitch, 'sine', .02, side, -side);
  } else if (blocked) {
    layer(0, .105, .58, 6600, 1740);
    for (const f of [780, 1570, 2470, 3760]) layer(.002, .58, .057, f*pitch, f*pitch*.98, 'sine');
  } else {
    layer(0, .105, .64, 8200, 1620);
    layer(.006, .17, .67, 2240*pitch, 250);
    layer(.008, .22, .44, 153*pitch, 48, 'triangle');
    layer(.024, .17, .26, 810, 160);
    layer(.025, .48, .048, 1720*pitch, 1650*pitch, 'sine');
    layer(.026, .32, .022, 2890*pitch, 2780*pitch, 'sine');
  }
}

export function footSound(action) {
  if (!audio) return;
  const power = { step: .13, run: .19, quiet: .05, land: .33, jump: .10 }[action];
  const pitch = .87 + Math.random()*.25;
  layer(0, .135, power, 1230*pitch, 225);
  layer(.006, .16, power*.66, 126*pitch, 49, 'sine');
  layer(.025, .094, power*.55, 4600, 1700);
}

export function playAttack(slot, hit) {
  enableAudio();
  if (!audio) return;
  const heavy = slot === 3;
  layer(0, .09, .85, 5600, 1500);
  layer(.002, heavy ? .48 : .22, .58, heavy ? 145 : 225, 42, 'triangle');
  layer(.008, heavy ? .6 : .24, .9, heavy ? 780 : 1800, 125);
  layer(.065, .32, .2, 1250, 230);
  if (heavy) {
    layer(.33, .22, .48, 480, 3200);
    layer(.52, .13, .52, 3300, 550);
    layer(.52, .10, .12, 810, 410, 'triangle');
  }
  if (hit) layer(.055, .13, .17, 1320, 760, 'sine');
}

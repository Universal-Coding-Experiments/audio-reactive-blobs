const blobs = [document.getElementById('blob0'), document.getElementById('blob1'), document.getElementById('blob2')];
const scene = document.querySelector('.scene') || document.querySelector('.relative');

const upload = document.getElementById('upload');
const player = document.getElementById('player');
const playBtn = document.getElementById('play');
const pauseBtn = document.getElementById('pause');
const statusEl = document.getElementById('status');
const volumeEl = document.getElementById('volume');
const sensitivityEl = document.getElementById('sensitivity');
const smoothEl = document.getElementById('smooth');

let audioCtx, analyser, dataArray, sourceNode, animRAF, prevSpectrum = null;

function ensureAudioContext() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    sourceNode = audioCtx.createMediaElementSource(player);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    sourceNode.connect(analyser);
    analyser.connect(audioCtx.destination);
}

function computeBands(freq) {
    const len = freq.length;
    const bassEnd = Math.floor(len * 0.12);
    const midEnd = Math.floor(len * 0.45);
    let sumBass = 0, sumMid = 0, sumTreble = 0;
    for (let i = 0; i < len; i++) {
        const v = freq[i];
        if (i < bassEnd) sumBass += v;
        else if (i < midEnd) sumMid += v;
        else sumTreble += v;
    }
    return [
        sumBass / Math.max(1, bassEnd),
        sumMid / Math.max(1, midEnd - bassEnd),
        sumTreble / Math.max(1, len - midEnd)
    ];
}
function spectralFlux(current, previous) {
    if (!previous) return 0;
    let flux = 0;
    for (let i = 0; i < current.length; i++) {
        const diff = current[i] - previous[i];
        if (diff > 0) flux += diff;
    }
    return flux;
}
const fluxHistory = []; const FLUX_HISTORY = 43;
function isOnset(flux) {
    fluxHistory.push(flux);
    if (fluxHistory.length > FLUX_HISTORY) fluxHistory.shift();
    const sorted = [...fluxHistory].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 0;
    const mean = fluxHistory.reduce((s, v) => s + v, 0) / fluxHistory.length || 0;
    const threshold = median + Math.max(1.2, mean * 0.9);
    return flux > threshold && flux > 6;
}

function startAnalysisLoop() {
    if (animRAF) return;
    function loop() {
        animRAF = requestAnimationFrame(loop);
        analyser.getByteFrequencyData(dataArray);
        const bands = computeBands(dataArray);
        const spectrum = Array.from(dataArray);
        const flux = spectralFlux(spectrum, prevSpectrum);
        prevSpectrum = spectrum;
        const onset = isOnset(flux);

        const sensitivity = parseFloat(sensitivityEl.value);
        const bass = Math.min(1.6, (bands[0] / 255) * sensitivity);
        const mid = Math.min(1.6, (bands[1] / 255) * sensitivity);
        const treble = Math.min(1.6, (bands[2] / 255) * sensitivity);

        const smoothing = parseFloat(smoothEl.value);
        const attack = Math.max(0.08, 0.6 * (1 - smoothing));
        const release = Math.max(0.02, 0.12 * (1 - smoothing));

        blobs.forEach((blob, i) => {
            const val = i === 0 ? bass : i === 1 ? mid : treble;
            const prev = parseFloat(blob.dataset.energy || '0');
            const alpha = val > prev ? attack : release;
            const energy = prev + (val - prev) * alpha;
            blob.dataset.energy = energy.toFixed(4);

            const scale = 1 + energy * (0.55 - i * 0.06);
            const t = performance.now() * 0.004 + i * 0.8;
            const swing = Math.sin(t);
            const angle = (energy * 50) * swing + (onset ? energy * 10 : 0);

            blob.style.transform = `translate(-50%,-50%) scale(${scale.toFixed(3)}) rotate(${angle.toFixed(1)}deg)`;
            const radius = Math.max(28, 50 - energy * 28);
            blob.style.borderRadius = `${radius.toFixed(1)}%`;
        });
    }
    loop();
}
function stopAnalysisLoop() {
    if (animRAF) {
        cancelAnimationFrame(animRAF);
        animRAF = null;
    }
}

upload.addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (!file) {
        statusEl.textContent = 'No file selected.';
        return;
    }
    const url = URL.createObjectURL(file);
    player.src = url;
    statusEl.textContent = `Loaded: ${file.name}. Click Play to start.`;
    player.onloadedmetadata = () => {
        playBtn.disabled = false;
        pauseBtn.disabled = false;
    };
});

player.volume = parseFloat(volumeEl.value || '0.8');
volumeEl.addEventListener('input', e => {
    const v = parseFloat(e.target.value);
    player.volume = Math.max(0, Math.min(1, isNaN(v) ? 0.8 : v));
});

playBtn.addEventListener('click', async () => {
    try {
        ensureAudioContext();
        if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
        }
        await player.play();
        startAnalysisLoop();
        statusEl.textContent = 'Playing… Blobs reacting to audio.';
    } catch (err) {
        statusEl.textContent = 'Playback blocked. Try clicking Play again.';
        console.warn('play() failed:', err);
    }
});

pauseBtn.addEventListener('click', () => {
    player.pause();
    stopAnalysisLoop();
    statusEl.textContent = 'Paused.';
});

player.addEventListener('ended', () => {
    stopAnalysisLoop();
    statusEl.textContent = 'Playback ended.';
});

statusEl.textContent = 'Upload audio, set volume, and click Play.';
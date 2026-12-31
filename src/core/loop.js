// Fixed timestep 1/120s (120 Hz) loop with accumulator, 50 ms dt clamp,
// 6-substep cap, interpolation, and software-WebGL pacing when needed.

export const FIXED_DT = 1 / 120;      // 120 Hz physics tick
export const MAX_FRAME_DT = 0.05;     // Hard clamp: never simulate more than 50 ms per frame
export const MAX_SUBSTEPS = 6;        // Safety cap against slow devices / background tabs
export const MAX_STEPS_PER_FRAME = MAX_SUBSTEPS;

export function createLoop({ onStep, onRender, renderer, isSoftwareGl = false }) {
  let running = false;
  let rafId = 0;
  let timeoutId = 0;
  let lastTime = 0;
  let accumulator = 0;
  let simTime = 0;

  function scheduleNext() {
    if (!running) return;
    if (isSoftwareGl && renderer) {
      const gl = renderer.getContext();
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (!running) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            timeoutId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            timeoutId = window.setTimeout(tick, 45);
          }
        };
        timeoutId = window.setTimeout(poll, 6);
        return;
      }
      timeoutId = window.setTimeout(tick, 60);
      return;
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function tick(now) {
    if (!running) return;
    const t = typeof now === 'number' ? now : performance.now();
    const rawDt = lastTime === 0 ? FIXED_DT : (t - lastTime) * 0.001;
    lastTime = t;

    const frameDt = Math.max(0, Math.min(rawDt, MAX_FRAME_DT));
    accumulator += frameDt;

    let steps = 0;
    while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      onStep(FIXED_DT, simTime);
      accumulator -= FIXED_DT;
      simTime += FIXED_DT;
      steps++;
    }
    if (steps >= MAX_SUBSTEPS) {
      // Mantém apenas a sobra máxima em vez de zerar bruscamente
      accumulator = Math.min(accumulator, FIXED_DT * 0.999);
    }

    const alpha = Math.max(0, Math.min(1, accumulator / FIXED_DT));
    onRender(alpha, frameDt, simTime);
    scheduleNext();
  }

  return {
    start() {
      if (running) return;
      running = true;
      lastTime = performance.now();
      accumulator = 0;
      if (isSoftwareGl) {
        timeoutId = window.setTimeout(() => tick(performance.now()), 0);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    },
    stop() {
      running = false;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      rafId = 0;
      timeoutId = 0;
    },
    isRunning() {
      return running;
    },
    getSimTime() {
      return simTime;
    },
  };
}

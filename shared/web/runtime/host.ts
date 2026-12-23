/** Page <-> play.mjs. The host stops a page that never starts or stops answering; the page closes when its host is gone. */
export function reportToHost(): void {
  if (!import.meta.env.PROD) return;
  let misses = 0;
  const beat = () => {
    fetch('/__alive', { method: 'POST' }).then(() => { misses = 0; }, () => { if (++misses >= 2) window.close(); });
  };
  beat();
  setInterval(beat, 2000);
}

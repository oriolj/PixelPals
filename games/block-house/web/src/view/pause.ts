/** The pause sign: a big button with two bars over a dimmed picture. */
export function pauseSign(): (on: boolean) => void {
  const veil = document.createElement('div'), sign = document.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;display:none;place-items:center;pointer-events:none;background:#14204a88';
  sign.style.cssText = 'width:30vh;height:30vh;border-radius:4vh;border:1.4vh solid #fff;box-shadow:0 2vh 0 #0b123088;'
    + 'background:linear-gradient(90deg,#0000 27%,#fff 27% 43%,#0000 43% 57%,#fff 57% 73%,#0000 73%) center/100% 52% no-repeat,#ff9a3c';
  veil.append(sign);
  document.body.append(veil);
  let shown = false;
  return (on) => {
    if (on === shown) return;
    shown = on;
    veil.style.display = on ? 'grid' : 'none';
  };
}

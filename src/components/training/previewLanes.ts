// Preview loop origins in lab cells. Direction paint belongs only to this exact demo.
// Arbitrary continuous workloads get neutral floor marks with no implied routing.
const loops: [number, number][] = [
  [1, 1],
  [14, 1],
  [1, 8],
  [14, 8],
];
export function previewShelf(x: number, y: number) {
  return [2, 3, 5, 6, 7, 9, 10].includes(x % 13) && [2, 3, 4].includes(y % 7);
}

export function previewGeometry(
  w: number,
  h: number,
  occupied: (x: number, z: number) => boolean,
) {
  if (w !== 26 || h !== 14) return false;
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      if (occupied(x, z) !== previewShelf(x, z)) return false;
    }
  return true;
}

export function paintLoops(
  ctx: CanvasRenderingContext2D,
  h: number,
  plan = false,
  gap = 0,
) {
  function arrow(x: number, y: number, angle: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = plan ? "#77796e" : "#e5edf2bf";
    ctx.lineWidth = 0.052;
    for (const dx of [-0.09, 0.09]) {
      ctx.beginPath();
      ctx.moveTo(dx - 0.07, -0.15);
      ctx.lineTo(dx + 0.06, 0);
      ctx.lineTo(dx - 0.07, 0.15);
      ctx.stroke();
    }
    ctx.restore();
  }
  loops.forEach(([ox, oy], i) => {
    const left = ox + 0.5,
      bottom = h - oy - 0.5 - (oy >= 7 ? gap : 0);
    const forward = i === 0 || i === 3;
    const accent = "#e9b936";
    ctx.save();
    ctx.translate(left, bottom);
    ctx.beginPath();
    ctx.roundRect(-0.41, -4.41, 10.82, 4.82, 0.52);
    ctx.lineWidth = 0.042;
    ctx.strokeStyle = plan ? "#ffffff" : "#e4e8e8b3";
    ctx.stroke();
    ctx.strokeStyle = "#685e469c";
    ctx.lineWidth = 0.033;
    ctx.strokeRect(0.48, -3.52, 9.04, 3.04);
    for (const z of [0, -4]) {
      const side = z === 0 ? 1 : -1;
      for (const x of [3, 7])
        arrow(x, z, forward === (side === 1) ? 0 : Math.PI);
      for (const x of [1, 5, 9]) {
        const label =
          String.fromCharCode(65 + i) + "0" + ((z === 0 ? 1 : 4) + (x - 1) / 4);
        ctx.save();
        ctx.translate(x, z);
        ctx.fillStyle = accent + "4a";
        ctx.fillRect(-0.43, -0.43, 0.86, 0.86);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 0.053;
        for (const a of [-1, 1])
          for (const b of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(a * 0.22, b * 0.43);
            ctx.lineTo(a * 0.43, b * 0.43);
            ctx.lineTo(a * 0.43, b * 0.22);
            ctx.stroke();
          }
        ctx.fillStyle = "#33352f";
        ctx.fillRect(-0.48, side * 0.81 - 0.209, 0.96, 0.418);
        ctx.fillStyle = accent;
        ctx.fillRect(-0.48, side * 0.81 - 0.209, 0.052, 0.418);
        ctx.fillStyle = "#f3f8fc";
        ctx.save();
        ctx.scale(0.01, 0.01);
        ctx.font = "bold 28px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 0, side * 81);
        ctx.restore();
        for (let b = 0; b < 3; b++)
          ctx.fillRect(-0.24 + 0.18 * b, side * 0.49 - 0.023, 0.12, 0.046);
        ctx.restore();
      }
    }
    arrow(0, -2, forward ? Math.PI / 2 : -Math.PI / 2);
    arrow(10, -2, forward ? -Math.PI / 2 : Math.PI / 2);
    ctx.restore();
  });
}

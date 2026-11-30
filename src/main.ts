import "./style.css";

// ---------- model ----------

interface Part {
  sides: number; // polyhedron (2D: regular polygon)
  r: number; // circumradius
  x: number; // position (draft: absolute; fish: offset from centroid)
  y: number;
  rot: number;
  color: string;
}

interface Fish {
  parts: Part[];
  x: number;
  y: number;
  heading: number;
  speed: number;
  phase: number; // tail wag
  radius: number; // bounding radius, for hit tests
}

const PALETTE = ["#f2a65a", "#e8695d", "#58c1e8", "#8fd14f", "#c792ea", "#f5f5f5"];

let draft: Part[] = [];
let fishes: Fish[] = [];
let bubbles: { x: number; y: number; r: number; vy: number }[] = [];

// ---------- tool state ----------

let sides = 5;
let size = 20;
let color = PALETTE[0];
let mouse: { x: number; y: number } | null = null;

// ---------- canvas ----------

const canvas = document.getElementById("tank") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
let W = 0;
let H = 0;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const toolbar = document.getElementById("toolbar")!;
  W = window.innerWidth;
  H = window.innerHeight - toolbar.getBoundingClientRect().height;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);

// ---------- drawing ----------

function polygonPath(x: number, y: number, r: number, n: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const px = x + r * Math.cos(a);
    const py = y + r * Math.sin(a);
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawPart(p: Part, alpha = 1) {
  polygonPath(p.x, p.y, p.r, p.sides, p.rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = p.color;
  ctx.fill();
  ctx.strokeStyle = "rgba(8, 22, 31, 0.8)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawFish(f: Fish, t: number) {
  const facingLeft = Math.cos(f.heading) < 0;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.heading);
  if (facingLeft) ctx.scale(1, -1); // keep fish upright while swimming left
  const wag = Math.sin(t * 6 + f.phase);
  for (const p of f.parts) {
    const tail = Math.max(0, -p.x) * 0.18; // rear parts sway more
    drawPart({ ...p, y: p.y + wag * tail });
  }
  ctx.restore();
}

function drawScene(t: number) {
  // water
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#12384f");
  g.addColorStop(1, "#0a2233");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // sand
  ctx.fillStyle = "#1c3a4a";
  ctx.fillRect(0, H - 24, W, 24);

  // plants: still polyhedra, because of course
  for (let i = 0; i < 5; i++) {
    const px = ((i + 0.5) / 5) * W;
    const sway = Math.sin(t * 1.2 + i * 2) * 0.08;
    for (let j = 0; j < 3; j++) {
      polygonPath(px + j * 6, H - 24 - j * 22, 14 - j * 3, 3, -Math.PI / 2 + sway * (j + 1));
      ctx.fillStyle = "#1e5c46";
      ctx.fill();
    }
  }

  // bubbles
  ctx.strokeStyle = "rgba(207, 232, 245, 0.35)";
  ctx.lineWidth = 1;
  for (const b of bubbles) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const f of fishes) drawFish(f, t);

  // draft being composed
  for (const p of draft) drawPart(p);
  if (mouse && draft.length >= 0) {
    drawPart({ sides, r: size, x: mouse.x, y: mouse.y, rot: 0, color }, 0.4);
  }
}

// ---------- simulation ----------

function step(dt: number, t: number) {
  for (const f of fishes) {
    f.heading += Math.sin(t * 0.7 + f.phase) * 0.4 * dt;
    f.x += Math.cos(f.heading) * f.speed * dt;
    f.y += Math.sin(f.heading) * f.speed * dt;
    const m = f.radius + 10;
    if (f.x < m && Math.cos(f.heading) < 0) f.heading = Math.PI - f.heading;
    if (f.x > W - m && Math.cos(f.heading) > 0) f.heading = Math.PI - f.heading;
    if (f.y < m && Math.sin(f.heading) < 0) f.heading = -f.heading;
    if (f.y > H - 34 && Math.sin(f.heading) > 0) f.heading = -f.heading;
  }

  if (Math.random() < 0.03) {
    bubbles.push({ x: Math.random() * W, y: H - 20, r: 1.5 + Math.random() * 3, vy: 30 + Math.random() * 40 });
  }
  for (const b of bubbles) b.y -= b.vy * dt;
  bubbles = bubbles.filter((b) => b.y > -10);
}

let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  step(dt, t);
  drawScene(t);
  requestAnimationFrame(loop);
}

// ---------- interaction ----------

function canvasPos(e: MouseEvent) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener("mousemove", (e) => (mouse = canvasPos(e)));
canvas.addEventListener("mouseleave", () => (mouse = null));

canvas.addEventListener("click", (e) => {
  const { x, y } = canvasPos(e);
  draft.push({ sides, r: size, x, y, rot: (Math.random() - 0.5) * 0.4, color });
});

canvas.addEventListener("dblclick", (e) => {
  const { x, y } = canvasPos(e);
  fishes = fishes.filter((f) => Math.hypot(f.x - x, f.y - y) > f.radius);
});

function release() {
  if (draft.length === 0) return;
  const cx = draft.reduce((s, p) => s + p.x, 0) / draft.length;
  const cy = draft.reduce((s, p) => s + p.y, 0) / draft.length;
  const parts = draft.map((p) => ({ ...p, x: p.x - cx, y: p.y - cy }));
  const radius = Math.max(...parts.map((p) => Math.hypot(p.x, p.y) + p.r));
  fishes.push({
    parts,
    x: cx,
    y: cy,
    heading: Math.random() * Math.PI * 2,
    speed: 40 + Math.random() * 50,
    phase: Math.random() * Math.PI * 2,
    radius,
  });
  draft = [];
}

function undo() {
  draft.pop();
}

// ---------- toolbar ----------

const shapesEl = document.getElementById("shapes")!;
for (let n = 3; n <= 8; n++) {
  const btn = document.createElement("button");
  btn.title = `${n}-gon (${n})`;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return `${15 + 10 * Math.cos(a)},${15 + 10 * Math.sin(a)}`;
  }).join(" ");
  btn.innerHTML = `<svg width="30" height="30" viewBox="0 0 30 30"><polygon points="${pts}"/></svg>`;
  btn.onclick = () => selectShape(n);
  shapesEl.appendChild(btn);
}

function selectShape(n: number) {
  sides = n;
  [...shapesEl.children].forEach((el, i) => el.classList.toggle("active", i + 3 === n));
}
selectShape(5);

const colorsEl = document.getElementById("colors")!;
PALETTE.forEach((c, i) => {
  const btn = document.createElement("button");
  btn.style.background = c;
  btn.onclick = () => selectColor(i);
  colorsEl.appendChild(btn);
});

function selectColor(i: number) {
  color = PALETTE[i];
  [...colorsEl.children].forEach((el, j) => el.classList.toggle("active", j === i));
}
selectColor(0);

const sizeEl = document.getElementById("size") as HTMLInputElement;
sizeEl.oninput = () => (size = Number(sizeEl.value));

document.getElementById("undo")!.onclick = undo;
document.getElementById("release")!.onclick = release;
document.getElementById("clear")!.onclick = () => (fishes = []);

window.addEventListener("keydown", (e) => {
  if (e.key >= "3" && e.key <= "8") selectShape(Number(e.key));
  else if (e.key === "Enter") release();
  else if (e.key === "Backspace") undo();
});

// ---------- go ----------

resize();
requestAnimationFrame(loop);

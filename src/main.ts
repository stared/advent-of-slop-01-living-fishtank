import "./style.css";

// ---------- model ----------

interface Part {
  sides: number; // polyhedron (2D: regular polygon)
  r: number; // circumradius
  x: number; // offset from the owning fish's position
  y: number;
  rot: number;
  color: string;
}

interface Fish {
  parts: Part[]; // offsets from the fish's position
  x: number;
  y: number;
  heading: number;
  speed: number;
  phase: number; // tail wag
  n1f: number; // wander oscillator 1 (unique per fish)
  n1a: number;
  n2f: number; // wander oscillator 2 (incommensurate with 1)
  n2a: number;
  drift: number; // random-walk heading bias
  depth: number; // preferred depth, fraction of tank height
  radius: number; // bounding radius, for hit tests
  building: boolean; // the fish currently being composed (still swims)
}

const PALETTE = ["#f2a65a", "#e8695d", "#58c1e8", "#8fd14f", "#c792ea", "#f5f5f5"];

let fishes: Fish[] = [];
let building: Fish | null = null;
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

function darken(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return `rgb(${rgb.join(",")})`;
}

function drawFins(p: Part) {
  // small fins: triangles on alternating edges, drawn behind all bodies
  ctx.fillStyle = darken(p.color, 0.65);
  for (let i = 0; i < p.sides; i += 2) {
    const a1 = p.rot + (i / p.sides) * Math.PI * 2;
    const a2 = p.rot + ((i + 1) / p.sides) * Math.PI * 2;
    const am = (a1 + a2) / 2;
    const mx = p.x + (p.r * Math.cos(a1) + p.r * Math.cos(a2)) / 2;
    const my = p.y + (p.r * Math.sin(a1) + p.r * Math.sin(a2)) / 2;
    const half = p.r * Math.sin(Math.PI / p.sides) * 0.7;
    const fin = p.r * 0.26;
    const nx = Math.cos(am);
    const ny = Math.sin(am);
    ctx.beginPath();
    ctx.moveTo(mx + nx * fin, my + ny * fin);
    ctx.lineTo(mx - ny * half, my + nx * half);
    ctx.lineTo(mx + ny * half, my - nx * half);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBody(p: Part, alpha = 1) {
  ctx.globalAlpha = alpha;
  polygonPath(p.x, p.y, p.r, p.sides, p.rot);
  ctx.fillStyle = p.color;
  ctx.fill();
  ctx.strokeStyle = "rgba(8, 22, 31, 0.8)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // eye, facing the fish's forward (+x) direction
  const er = Math.max(1.5, p.r * 0.17);
  const ex = p.x + p.r * 0.5;
  const ey = p.y - p.r * 0.15;
  ctx.fillStyle = "#f8fbfd";
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#08161f";
  ctx.beginPath();
  ctx.arc(ex + er * 0.3, ey, er * 0.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 1;
}

function drawFish(f: Fish, t: number) {
  const facingLeft = Math.cos(f.heading) < 0;
  ctx.save();
  ctx.translate(f.x, f.y + Math.sin(t * 2 + f.phase) * 2); // gentle bob
  ctx.rotate(f.heading);
  if (facingLeft) ctx.scale(1, -1); // keep fish upright while swimming left
  const freq = 4 + f.speed * 0.08; // faster fish wiggle faster
  const rear = Math.max(1, ...f.parts.map((p) => Math.max(0, -p.x)));
  // swimming wave: oscillation travels from head to tail, growing toward the back
  const parts = f.parts.map((p) => {
    const back = Math.max(0, -p.x) / rear; // 0 at head, 1 at tail
    const wave = Math.sin(t * freq + f.phase - p.x * 0.045);
    return { ...p, y: p.y + wave * (0.06 + 0.3 * back) * f.radius };
  });
  for (const p of parts) drawFins(p); // fins behind every body
  for (const p of parts) drawBody(p);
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

  if (mouse) {
    const ghost = { sides, r: size, x: mouse.x, y: mouse.y, rot: 0, color };
    drawFins(ghost);
    drawBody(ghost, 0.4);
  }
}

// ---------- simulation ----------

function step(dt: number, t: number) {
  for (const f of fishes) {
    // unique turning: two incommensurate oscillators plus a random walk,
    // every fish draws its own numbers at birth — no shared equations
    f.drift += (Math.random() - 0.5) * 3 * dt;
    f.drift = Math.max(-1, Math.min(1, f.drift * (1 - 0.3 * dt)));
    const turn =
      Math.sin(t * f.n1f + f.phase) * f.n1a + Math.sin(t * f.n2f + f.phase * 2.3) * f.n2a;
    f.heading += (turn + f.drift) * dt;

    // linger around this fish's preferred depth
    const dy = H * f.depth - f.y;
    f.heading += Math.max(-0.5, Math.min(0.5, dy * 0.003)) * dt;

    // never cruise in formation: veer away from nearby fish
    for (const g of fishes) {
      if (g === f) continue;
      const dx = f.x - g.x;
      const dyy = f.y - g.y;
      const d = Math.hypot(dx, dyy) || 1;
      const min = f.radius + g.radius + 80;
      if (d < min) {
        let want = Math.atan2(dyy, dx) - f.heading;
        want = Math.atan2(Math.sin(want), Math.cos(want));
        f.heading += want * 2.5 * dt * (1 - d / min);
      }
    }

    // steer smoothly back toward open water near the walls
    const m = f.radius + 30;
    let ax = 0;
    let ay = 0;
    if (f.x < m) ax += 1;
    if (f.x > W - m) ax -= 1;
    if (f.y < m) ay += 1;
    if (f.y > H - 34) ay -= 1;
    if (ax !== 0 || ay !== 0) {
      let d = Math.atan2(ay, ax) - f.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      f.heading += d * 3 * dt;
    }

    const v = f.speed * (1 + 0.25 * Math.sin(t * f.n2f * 0.7 + f.phase)); // cruise surges
    f.x += Math.cos(f.heading) * v * dt;
    f.y += Math.sin(f.heading) * v * dt;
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
  const hit = fishes.find((f) => Math.hypot(f.x - x, f.y - y) <= f.radius);

  if (hit) {
    if (hit.building) {
      // keep composing the fish you are building (it is already swimming)
      hit.parts.push({ sides, r: size, x: x - hit.x, y: y - hit.y, rot: (Math.random() - 0.5) * 0.4, color });
      hit.radius = Math.max(hit.radius, Math.hypot(x - hit.x, y - hit.y) + size);
    } else {
      // clicking an existing fish removes it
      fishes = fishes.filter((f) => f !== hit);
    }
    return;
  }

  // clicking empty water: the fish you were building is done, a new one starts swimming here
  if (building) building.building = false;
  building = spawnFish(x, y);
});

function spawnFish(x: number, y: number): Fish {
  return makeFish(x, y, [
    { sides, r: size, x: 0, y: 0, rot: (Math.random() - 0.5) * 0.4, color },
  ], true);
}

function makeFish(x: number, y: number, parts: Part[], building = false): Fish {
  const r = Math.random;
  const f: Fish = {
    parts,
    x,
    y,
    heading: r() * Math.PI * 2,
    speed: 50 + r() * 130,
    phase: r() * Math.PI * 2,
    n1f: 0.15 + r() * 1.1,
    n1a: 0.2 + r() * 0.8,
    n2f: 1.2 + r() * 2.5,
    n2a: 0.05 + r() * 0.35,
    drift: 0,
    depth: 0.15 + r() * 0.65,
    radius: Math.max(...parts.map((p) => Math.hypot(p.x, p.y) + p.r)),
    building,
  };
  fishes.push(f);
  return f;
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

window.addEventListener("keydown", (e) => {
  if (e.key >= "3" && e.key <= "8") selectShape(Number(e.key));
});

// ---------- go ----------

resize();

// three independent starter fish, each with its own body plan and its own motion
const P = (sides: number, r: number, x: number, y: number, rot: number, color: string): Part => ({
  sides,
  r,
  x,
  y,
  rot,
  color,
});
makeFish(W * 0.3, H * 0.35, [
  P(6, 24, 0, 0, 0, PALETTE[2]),
  P(3, 15, -34, 0, Math.PI / 2, PALETTE[2]),
  P(4, 10, -4, -22, 0, PALETTE[2]),
]);
makeFish(W * 0.62, H * 0.6, [
  P(5, 20, 0, 0, 0, PALETTE[0]),
  P(3, 13, -28, 0, Math.PI / 2, PALETTE[0]),
  P(4, 9, -3, -18, 0, PALETTE[0]),
]);
makeFish(W * 0.45, H * 0.78, [
  P(7, 18, 0, 0, 0, PALETTE[3]),
  P(3, 12, -26, 0, Math.PI / 2, PALETTE[3]),
]);

requestAnimationFrame(loop);

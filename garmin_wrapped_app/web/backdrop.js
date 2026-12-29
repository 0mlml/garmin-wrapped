// The moving contour map behind everything. One fragment shader, no libraries.

const VERTEX = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size, origin, pointer;
uniform vec3 from, to, inkFrom, inkTo;
uniform float time, wipe, energy, shock;
out vec4 color;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float land(vec2 p) { return noise(p) * .6 + noise(p * 2.1 + 7.) * .28 + noise(p * 4.3 + 3.) * .12; }

void main() {
  vec2 p = gl_FragCoord.xy / size.y, o = origin / size.y, m = pointer / size.y;
  float d = distance(p, o);
  // The ripple sent out by a reveal, and a hill that follows the pointer.
  float ripple = shock < 3. ? exp(-pow((d - shock * 1.3) * 7., 2.)) * exp(-shock * 1.4) : 0.;
  float hill = exp(-dot(p - m, p - m) * 14.) * .13;
  vec2 q = p * 1.7 + vec2(time * .035, time * .02);
  q += (vec2(land(q + time * .05), land(q + 9.)) - .5) * (.7 + energy * 1.1);
  float height = land(q) + hill + ripple * .16;
  float level = height * (15. + energy * 5.);
  float width = fwidth(level);
  float line = 1. - smoothstep(width * .6, width * 1.7, abs(fract(level) - .5));
  float major = step(.5, 1. - abs(mod(floor(level), 5.)));
  // The next colour floods in along the contours from where you clicked.
  float reach = wipe * (length(size / size.y) * 1.25);
  float inside = wipe >= 1. ? 1. : smoothstep(0., .02, reach - d - (land(p * 3.5) - .5) * .4);
  vec3 ground = mix(from, to, inside), ink = mix(inkFrom, inkTo, inside);
  ground = mix(ground, ink, (height - .5) * .16);
  float edge = wipe < 1. ? exp(-abs(reach - d - (land(p * 3.5) - .5) * .4) * 60.) * step(.001, wipe) : 0.;
  color = vec4(mix(ground, ink, clamp(line * (.10 + major * .08 + energy * .12 + ripple * .7) + edge * .8, 0., 1.)), 1.);
}`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export class Backdrop {
  constructor(canvas, still) {
    this.canvas = canvas;
    this.still = still;
    this.now = { ground: "#f3c53c", ink: "#2b1a05" };
    this.before = this.now;
    this.wipedAt = -1e9;
    this.shockedAt = -1e9;
    this.origin = [0.5, 0.5];
    this.pointer = [-5, -5];
    this.energy = this.targetEnergy = 0;
    this.drift = 0;
    this.gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
    if (this.gl) this.compile();
    addEventListener("pointermove", (e) => { this.pointer = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; });
  }

  compile() {
    const gl = this.gl, program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { this.gl = null; return; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, "a");
    gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0);
    this.at = Object.fromEntries(["size", "origin", "pointer", "from", "to", "inkFrom", "inkTo", "time", "wipe", "energy", "shock"]
      .map((name) => [name, gl.getUniformLocation(program, name)]));
  }

  // Positions are fractions of the window, measured from the top left.
  flood(colours, x = 0.5, y = 0.5) {
    if (colours.ground === this.now.ground) return;
    this.before = this.now;
    this.now = colours;
    this.origin = [x, 1 - y];
    this.wipedAt = this.still ? -1e9 : performance.now();
    document.documentElement.style.setProperty("--ground", colours.ground);
    document.documentElement.style.setProperty("--ink", colours.ink);
    document.documentElement.style.setProperty("--accent", colours.accent || colours.ink);
  }

  shock(x = 0.5, y = 0.5) {
    if (this.still) return;
    this.origin = [x, 1 - y];
    this.shockedAt = performance.now();
  }

  draw(now, seconds) {
    const gl = this.gl;
    if (!gl) return;
    this.energy += (this.targetEnergy - this.energy) * Math.min(1, seconds * 4);
    if (!this.still) this.drift += seconds * (1 + this.energy * 5);
    const scale = Math.min(1, 1400 / innerWidth), w = Math.round(innerWidth * scale), h = Math.round(innerHeight * scale);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.viewport(0, 0, w, h);
    const u = this.at, wipe = Math.min(1, (now - this.wipedAt) / 1100);
    gl.uniform2f(u.size, w, h);
    gl.uniform2f(u.origin, this.origin[0] * w, this.origin[1] * h);
    gl.uniform2f(u.pointer, this.pointer[0] * w, this.pointer[1] * h);
    gl.uniform3fv(u.from, rgb(this.before.ground));
    gl.uniform3fv(u.to, rgb(this.now.ground));
    gl.uniform3fv(u.inkFrom, rgb(this.before.ink));
    gl.uniform3fv(u.inkTo, rgb(this.now.ink));
    gl.uniform1f(u.time, this.drift + 20);
    gl.uniform1f(u.wipe, wipe >= 1 ? 1 : wipe * wipe * (3 - 2 * wipe));
    gl.uniform1f(u.energy, this.energy);
    gl.uniform1f(u.shock, Math.min(10, (now - this.shockedAt) / 1000));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

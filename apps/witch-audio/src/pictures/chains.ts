// The pictures of the effect chains, see engine/chains.ts. Each one shows the stages that the sound goes
// through. They are scenery, drawn by the graphics chip, and on their own they follow the drums of the song.
import { CHOPS, TURNS } from "../engine/touches.ts";
import type { TouchFx } from "../engine/touches.ts";
import { feed } from "./feed.ts";
import type { Field } from "./pen.ts";
import { all, grid, paintField } from "./scene.ts";
import type { Panel, Scene } from "./scene.ts";

/** Steps that a picture looks back. */
const BACK = 16;
const mod = (x: number, m: number) => ((x % m) + m) % m;

/** How hard the drums hit on a sixteenth since the start. */
function drums(step: number): number {
  if (step < 0) return 0;
  const cells = grid(Math.floor(step / 16)), at = step % 16;
  return Math.max(cells[at], cells[16 + at] * 0.55, cells[32 + at] * 0.9, cells[48 + at] * 0.3);
}

/** What all of these shaders know.
 * v[0..7] parts, v[8] kick, v[9] seed, v[10] energy, v[11..12] finger, v[13] its strength, v[14..15] its place on the pad.
 * spot[0] the middle of the free room, spot[1] the place in the bar and in the step, spot[2] both controls of the effect.
 * spot[3].x the shorter side of the free room. What comes after it is up to each picture.
 * more[k] what happened k sixteenths ago, 0 to 1. */
const SHARED = `
#define MID spot[0]
#define BAR spot[1].x
#define SLIDE spot[1].y
#define PLAY spot[2]
#define ON v[13]
// What happened so many steps ago. It glides from step to step.
float past(float age) { float k = max(age - SLIDE, 0.); if (k >= 15.) return 0.; int i = int(k); return mix(more[i], more[i + 1], fract(k)); }
// Keeps the colour of very bright places, like film does.
vec3 film(vec3 c) { return c / (1. + .5 * max(c.r, max(c.g, c.b))); }
mat2 turned(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
`;

/** How the finger plays: both controls and its strength. */
type Hold = { a: number; b: number; on: number; held: boolean };

/** Draws one of these shaders. `event` tells how strong a step was, from 0 to 1, and `own` gives the numbers that only this one has.
 * `a` is the first control until a finger comes, because the finger still remembers what it did on the picture before. */
function draw(field: Field, fx: TouchFx, a: number, seed: number, event: (step: number, hold: Hold) => number = drums, own: (hold: Hold) => number[] = () => []) {
  const spots = new Float32Array(16), more = new Float32Array(BACK);
  return (s: Scene) => {
    const { room, h, finger } = s, { touch } = finger.play, mine = touch?.fx === fx ? touch : { a, b: 0 }, hold = { a: mine.a, b: mine.b, on: finger.on, held: finger.held }, now = Math.floor(feed.step);
    spots.set([(room.x + room.w / 2) / h, 1 - (room.y + room.h / 2) / h, feed.step % 16, feed.step % 1, hold.a, hold.b * hold.on, Math.min(room.w, room.h) / h, ...own(hold)]);
    for (let k = 0; k < BACK; k++) more[k] = event(now - k, hold);
    paintField(s, field, seed, spots, more);
  };
}

const CATHEDRAL: Field = {
  id: "cathedral",
  code: `${SHARED}
// A pointed arch, from its edge: below zero is the opening.
float arch(vec2 q) { q.x = abs(q.x); float d = q.y < 0. ? q.x - .5 : length(q + vec2(.45, 0)) - .95; return max(d, -(q.y + .95)); }
vec3 paint(vec2 p) {
  vec2 q0 = (p - MID) / max(spot[3].x, .25) * 1.15; q0.y += .12;
  float a = atan(q0.x, q0.y), r0 = length(q0), wide = 1. + .5 * PLAY.y, go = time * .22 + v[9];
  // The window at the far end, one petal for each part.
  float petals = abs(cos(a * 4. + time * .05)), rose = smoothstep(.17, .0, r0 - .05 * petals), blaze = past(12.) * .6 + v[8] * .4;
  vec3 c = mix(col[1], col[3], rose) * (.35 + .5 * v[10]) + col[4] * rose * (.5 + blaze);
  c += col[5] * smoothstep(.012, .0, abs(r0 - .1 - .03 * petals)) * .8;
  // From the far end to the near one, each arch covers what is behind it.
  for (int k = 11; k >= 0; k--) {
    float z = float(k) + 1. - fract(go), size = .3 * z / wide + .1, id = floor(go) + float(k);
    vec2 q = q0 * size * 1.5; q.x += .05 * sin(id * .7) * (z / 12.);
    float d = arch(q), fog = exp(-z * .17), lit = past((12. - z) * .85) * (.35 + .65 * fog), w = .012 * size + .004;
    float stone = .55 + .45 * noise(vec2(atan(q.x, q.y + .3) * 9., id * 7.) * 1.7);
    float rib = exp(-max(d, 0.) * 9.), beam = exp(-max(d, 0.) * 26.);
    vec3 wall = mix(col[1] * .5, col[0], fog) * stone * (.35 + .5 * rib);
    wall += mix(col[2], col[4], lit) * beam * (.12 + .75 * lit) + col[3] * rib * lit * .16;
    // Mouldings that run along the arch.
    wall += mix(col[2], col[3], lit) * (smoothstep(w, 0., abs(d - .05)) * .5 + smoothstep(w, 0., abs(d - .1)) * .28) * (.25 + lit);
    c = mix(c, wall, smoothstep(0., w, d));
    // Haze between the arches carries the light.
    c += mix(col[2], col[4], .4) * (1. - smoothstep(0., .5, abs(d))) * lit * .035;
  }
  float rays = pow(noise(vec2(a * 5. + time * .1, time * .13)), 2.) * exp(-r0 * 1.6);
  return film(c + col[3] * rays * (.25 + .4 * past(4.) + .25 * PLAY.y));
}`,
};

const PRISM: Field = {
  id: "prism",
  code: `${SHARED}
float tri(vec2 q, float r) { q.x = abs(q.x); return max(dot(q, vec2(.866, .5)), -q.y) - r * .5; }
float gate(float band, float step) { return mod(floor(mod(step, 16.)) - band * spot[4].x + 16. * spot[3].y, spot[3].y) < spot[4].y ? 1. : 0.; }
vec3 paint(vec2 p) {
  float unit = max(spot[3].x, .3), tall = step(size.x, size.y * 1.05);
  vec2 q = (p - MID) / unit;
  // On a tall screen the light falls from the top.
  if (tall > .5) q = vec2(-q.y, q.x);
  q.x += .12;
  float dust = fbm(q * 3. + vec2(time * .05, v[9])), smoke = .35 + 1.3 * dust * dust;
  vec3 c = col[0] + col[1] * .22 * dust;
  float d = tri(q, .42), in_ = smoothstep(.004, -.004, d);
  // White light comes in from the left, a flash for every hit.
  vec2 u = vec2(.966, .259), e = q - vec2(-.16, -.02); float along = dot(e, u), off = abs(e.x * u.y - e.y * u.x);
  float hit = past(-along * 5.), before = step(along, 0.);
  vec3 white = mix(col[3], vec3(1), .5);
  c += white * before * (exp(-off * off * 9000.) * (.4 + 1.6 * hit) + exp(-off * 22.) * (.06 + .35 * hit) * smoke);
  // Inside it spreads, outside every colour goes its own way and through its own gate.
  float fan = .17 + .16 * PLAY.y;
  for (int i = 0; i < 6; i++) {
    float k = float(i), at = (2.5 - k) * fan; vec2 o = vec2(.02, .02), w = vec2(cos(at), sin(at)), f = q - o;
    float t = dot(f, w), s = abs(f.x * w.y - f.y * w.x); if (t < 0.) continue;
    // The sixth is the bass. It is never cut.
    float far = max(t - .16, 0.) * 5., x = BAR - far, soft = i < 5 ? mix(1., gate(4. - k, x) * smoothstep(0., .12, fract(x)) * smoothstep(1., .72, fract(x)), ON * smoothstep(0., .3, PLAY.y)) : 1.;
    float loud = i < 5 ? band((4.5 - k) / 6. + .12) : v[0] * .6 + v[4] * .6, wide = .0045 + .014 * t;
    vec3 tint = i == 0 ? mix(col[2], vec3(.45, .3, 1), .45) : i == 1 ? col[2] : i == 2 ? col[3] : i == 3 ? mix(col[3], col[4], .75) : i == 4 ? mix(col[4], col[5], .55) : col[5];
    float glow = exp(-s * s / (wide * wide)) * 1.3 + exp(-s / (wide * 5.)) * .3 * smoke;
    c += tint * glow * soft * (.22 + 1.5 * loud) * mix(1., .55, in_) * (1. / (1. + t * .6));
  }
  // The glass: a cold body, bright edges, and light that runs round them.
  float edge = smoothstep(.012, 0., abs(d)), run = pow(.5 + .5 * sin(atan(q.y, q.x) * 3. - time * .8), 6.);
  c = mix(c, c * .7 + col[2] * (.1 + .16 * smoothstep(-.2, 0., d)) + white * .1 * pow(noise(q.yx * vec2(3, 14) + time * .1), 3.), in_);
  return c + mix(col[3], white, run) * edge * (.45 + .7 * run + .8 * v[8]) + col[3] * exp(-abs(d) * 26.) * (.08 + .25 * v[8]);
}`,
};

const HOLE: Field = {
  id: "hole",
  code: `${SHARED}
// Light bends round the hole, so the disc behind it can be seen above and below.
vec3 paint(vec2 p) {
  float unit = max(spot[3].x, .3), pull = PLAY.y, swell = mix(.45 + .5 * v[10], 1.25 * (1. - .85 * v[8]), .3 + .7 * ON * pull);
  vec2 q = turned(.32 + .06 * sin(time * .07 + v[9])) * (p - MID) / unit;
  vec3 at = vec3(0, 1.25 + .5 * sin(time * .05), -11.), ray = normalize(vec3(q * 1.12, 1.)); 
  float tilt = atan(at.y / 11.), ct = cos(tilt), st = sin(tilt); ray.yz = vec2(ray.y * ct - ray.z * st, ray.y * st + ray.z * ct);
  vec3 turn = cross(at, ray), c = vec3(0); float spin = dot(turn, turn), left = 1., near = 99.;
  for (int i = 0; i < 44; i++) {
    float r = length(at); near = min(near, r);
    if (r < 1. || r > 14.) { if (r < 1.) left = 0.; break; }
    float dt = clamp(r * .17, .08, 1.4);
    vec3 was = at;
    ray -= at * (1.5 + .8 * pull) * spin / (r * r * r * r * r) * dt;
    at += ray * dt;
    if (was.y * at.y < 0.) {
      vec3 hit = mix(was, at, was.y / (was.y - at.y)); float d = length(hit.xz);
      if (d > 2.1 && d < 7.6) {
        float x = (d - 2.1) / 5.5, a = atan(hit.z, hit.x), flow = time * 2.6 / pow(d, 1.1);
        vec2 way = vec2(cos(a + flow), sin(a + flow)) * d;
        float gas = fbm(way * .9 + 7.) * .7 + .6 * noise(vec2(d * 5.5 + v[9], a * .6 + flow * .3)), ring = band(.08 + .85 * x);
        // What the beat sends out runs down the disc into the hole.
        float wave = past((1. - x) * 9.) * exp(-x * .6);
        float bright = smoothstep(0., .08, x) * smoothstep(1., .55, x) * (.25 + 1.5 * gas * gas) * (.55 + 1.1 * ring + wave * .9) * (.55 + swell);
        // The side that comes toward you shines more.
        bright *= pow(1. + .55 * dot(normalize(vec3(-hit.z, 0, hit.x)), normalize(ray)), 2.2);
        vec3 tint = mix(mix(vec3(1), col[4], .45), mix(col[5], col[2], smoothstep(.35, 1., x)), smoothstep(.0, .5, x));
        c += tint * bright * left * .5; left *= 1. - clamp(bright * .55, 0., .85);
      }
    }
  }
  // Stars behind it, bent too.
  vec3 sky = normalize(ray); vec2 g = vec2(atan(sky.x, sky.z), sky.y) * 26., cell = floor(g);
  float star = hash(cell + v[9]), dot_ = smoothstep(.16, 0., length(fract(g) - .3 - .4 * vec2(hash(cell + 3.), hash(cell + 9.))));
  c += left * (col[0] + col[1] * .3 * fbm(sky.xy * 3. + 2.) + mix(col[3], vec3(1), .5) * dot_ * step(.86, star) * (.4 + .6 * sin(time + star * 90.)));
  return film(c + mix(col[4], vec3(1), .5) * exp(-abs(near - 1.5) * 11.) * (.3 + .7 * swell) * .6);
}`,
};

const SPIRAL: Field = {
  id: "spiral",
  code: `${SHARED}
// A band of plates winds up a tower that turns with the bar. Sixteen plates make one round, and every round is one pass of the sound.
vec3 paint(vec2 p) {
  float unit = max(spot[3].x, .3), up = ON > .02 && PLAY.x < 0. ? -1. : 1.; vec2 q = (p - MID) / unit;
  // Up on the screen is where the passes go.
  q.y *= up; q.x += .03 * sin(q.y * 2. + time * .4);
  float R = .40 * exp(-q.y * .55), gap = .30, tip = .10, shut = ON * PLAY.y;
  vec3 c = col[0] + col[1] * .35 * exp(-abs(q.x) * 2.4) * (.6 + .5 * fbm(q * 3. + vec2(0, -time * .2)));
  c += mix(col[4], col[5], .4) * exp(-abs(q.x) * 30.) * (.10 + .5 * v[8]);
  float x = q.x / R, inside = smoothstep(1., .985, abs(x)), side = acos(clamp(x, -.9999, .9999)) / 6.28318;
  // First the far half of the round, then the near one.
  for (int half_ = 0; half_ < 2; half_++) {
    float front = float(half_), a = half_ == 1 ? side : 1. - side, z = sqrt(max(1. - x * x, 0.)) * (front * 2. - 1.);
    // Seen from a little above, the near half hangs lower.
    float y = q.y + z * tip * up * R * 2.2, at = y / gap - a, turn = floor(at + .5), dy = (at - turn) * gap;
    float n = (turn + a) * 16. + BAR, id = floor(n), f = fract(n), round_ = turn + a + 1.8;
    // The newest one comes round on the left, and the older ones go away to the right.
    float behind = mod(floor(BAR) + 7. - id, 16.), lit = more[int(behind)] * exp(-behind * .16);
    float pass = mix(.75, pow(mix(.45, .93, PLAY.y), max(round_, 0.)) * 1.3, ON), loud = band(fract(id * .0625) * .82 + .04);
    float tall = gap * (.10 + .34 * loud) * mix(1., .8 + .4 * lit, ON), edge = 1.5 / (size.y * unit);
    float plate = smoothstep(edge, -edge, abs(dy) - tall) * smoothstep(.0, .06, f) * smoothstep(.86 - .3 * shut, .8 - .3 * shut, f) * inside;
    float light = .25 + .75 * (front > .5 ? .35 + .65 * z : .28), rim = smoothstep(.022, 0., abs(abs(dy) - tall));
    vec3 hue = mix(mix(col[2], col[3], loud), col[4], clamp(round_ * .12, 0., .5)), hot = mix(col[4], col[5], clamp(round_ * .24, 0., 1.));
    vec3 face = hue * (.16 + .5 * loud + .5 * rim) * light + hot * lit * pass * (.45 + .6 * front);
    c = mix(c, face, plate * (.55 + .4 * front));
    // The rail that holds the plates, and the glow of the lit ones.
    c += hue * smoothstep(.007, 0., abs(dy)) * inside * light * .5 + hot * lit * pass * exp(-abs(dy) * 17.) * inside * (.08 + .20 * front);
  }
  return c;
}`,
};

const GLASS: Field = {
  id: "glass",
  code: `${SHARED}
vec2 seed2(vec2 n) { return vec2(hash(n + v[9]), hash(n + 41.3 + v[9])); }
vec3 paint(vec2 p) {
  // It breaks where the finger is, or in the middle. Near that place the pieces are small.
  vec2 hole = mix(MID, vec2(v[11], v[12]), ON), e = p - hole; float r = length(e), burst = spot[4].x, hard = spot[4].y;
  float shake = burst * hard * .5; e *= 1. - shake * .22 * exp(-r * 1.4);
  vec2 q = e * (3.4 / (.2 + r)) + e * 3.5 + 20.; vec2 n = floor(q), f = fract(q), best = vec2(0), to = vec2(0); float d = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = g + seed2(n + g) - f; float m = dot(o, o); if (m < d) { d = m; best = g; to = o; } }
  float rim = 9.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = best + vec2(x, y), o = g + seed2(n + g) - f; if (dot(to - o, to - o) > 1e-4) rim = min(rim, dot(.5 * (to + o), normalize(o - to))); }
  vec2 id = n + best; float own = hash(id + 5.1), pitch = hash(id + 8.8), fly = burst * hard * (.35 + .65 * own) * exp(-r * .9);
  // Each piece leans its own way, more so while it flies.
  vec2 lean = (seed2(id + 3.) - .5) * (.7 + 2.6 * fly) + e * .5; float light = dot(normalize(vec3(lean, .55)), normalize(vec3(cos(time * .23 + v[9]), sin(time * .31), .75)));
  float shine = pow(max(light, 0.), 9.), loud = band(.04 + .9 * pitch);
  vec2 look = p * 2.2 + lean * (.25 + .5 * fly); float mist = fbm(look + vec2(time * .04, v[9]));
  vec3 face = mix(col[0], mix(col[1], col[2], mist), .12 + .75 * mist * max(light, .1)) + col[3] * shine * (.18 + .55 * loud) + col[2] * loud * loud * .25;
  face *= .75 + .5 * smoothstep(0., .4, rim);
  // Through the gaps shines what is behind the glass.
  float gap = .008 + .13 * fly, crack = 1. - smoothstep(gap, gap + .035, rim), fire = burst * exp(-r * 1.7);
  vec3 behind = mix(col[5], mix(col[4], vec3(1), .4), fire) * (.1 + 1.1 * fire) + col[5] * .06;
  vec3 c = mix(face, behind, crack * (.45 + .55 * smoothstep(0., .1, fly + .02)));
  c += mix(col[3], vec3(1), .5) * smoothstep(.03, 0., abs(rim - gap - .035)) * (.1 + .45 * shine + .3 * fire);
  // A ring runs outward from every hit.
  float wave = spot[5].x * .28; c += col[4] * exp(-abs(r - wave) * 34.) * exp(-wave * 3.) * (.25 + .55 * hard);
  return c + mix(col[4], vec3(1), .5) * exp(-r * 16.) * burst * .5;
}`,
};

const LIGHTS: Field = {
  id: "lights",
  code: `${SHARED}
vec3 sky(vec2 p, float swell) {
  float r = size.x / size.y; vec3 c = mix(mix(col[0], col[1], .35), col[0] * .7, smoothstep(.2, 1., p.y));
  vec2 g = p * 46., cell = floor(g); float star = hash(cell + v[9]);
  c += mix(col[3], vec3(1), .6) * step(.93, star) * smoothstep(.2, 0., length(fract(g) - .5)) * (.35 + .4 * sin(time * 1.3 + star * 80.));
  for (int i = 0; i < 4; i++) {
    float k = float(i), t = time * (.05 + .012 * k);
    // A curtain is a line on the sky with rays that stand on it. The swell pulls it in toward the finger.
    float x = p.x * 1.35 + k * 3.1 + v[9]; x += (p.x - mix(r * .5, v[11], ON)) * swell * PLAY.y * 1.4;
    float fold = fbm(vec2(x * 1.1 + t, k * 5. + t * .6)), foot = .34 + .085 * k + (fold - .5) * .5 - .05 * swell, up = p.y - foot;
    float ray = noise(vec2(x * 13. + fold * 16. + t * 5., k)) * .6 + noise(vec2(x * 41. + fold * 40., t * 3. + k)) * .4, loud = band(fract(.12 + .22 * k + .16 * fold));
    float tall = (.07 + .26 * ray * ray + .22 * loud) * (.7 + 1.1 * swell), body = smoothstep(-.012, .012, up) * exp(-max(up, 0.) / tall);
    vec3 tint = mix(mix(col[3], col[4], .25 * k), col[2], smoothstep(0., .28, up)); tint = mix(tint, mix(col[2], col[5], .5), smoothstep(.2, .55, up));
    c += tint * body * (.25 + .85 * ray) * (.08 + .36 * loud * loud + .34 * swell) * (1. - .13 * k);
    c += mix(col[5], vec3(1), .25) * exp(-abs(up) * 95.) * ray * (.1 + .6 * swell);
  }
  return film(c);
}
vec3 paint(vec2 p) {
  float swell = spot[4].x, shore = .19; vec2 q = p;
  // Below the shore lies a lake that shows it all again.
  float under = step(p.y, shore), deep = (shore - p.y) / shore;
  if (under > .5) { q.y = shore + (shore - p.y) * 1.9; q.x += (noise(vec2(p.x * 9., deep * 26. - time * .7)) - .5) * .035 * (.3 + deep) * (1. + 3. * v[8]); }
  vec3 c = sky(q, swell);
  float hill = shore + .035 + .10 * fbm(vec2(p.x * 2.3 + v[9], 1.)) * smoothstep(0., .5, abs(p.x - .3)), wood = hill + .022 * abs(fract(p.x * 31.) - .5) * noise(vec2(floor(p.x * 31.), 3.)) * 2.;
  if (under < .5) c = mix(c, col[0] * .35, smoothstep(.003, -.003, p.y - wood));
  else { c = mix(c, col[0] * .35, smoothstep(.004, -.004, q.y - wood) * .9); c *= .62 - .25 * deep; c += col[3] * smoothstep(.05, 0., deep) * .09; }
  return c;
}`,
};

/** A step that the chosen rhythm of the chopper opens. */
const chopped = (rhythm: number, step: number) => (CHOPS[rhythm].cut[mod(step, 16)] !== "." ? 1 : 0);

/** Follows the hits of the drums: how many steps ago the last one was. */
function hits() {
  let was = 0, at = -99;
  return () => {
    const now = Math.max(feed.pulse[0], feed.pulse[1], feed.pulse[2]);
    if (now > was + 0.12) at = feed.step;
    was = now;
    return Math.max(0, feed.step - at);
  };
}

/** The shape of the swell: it rises to the end of each piece. */
const swell = (steps: number) => (mod(feed.step, steps) / steps) ** 1.8;

export const CHAINS: Panel[] = [
  {
    id: "cathedral", bleed: true, name: "Cathedral", likes: all, tag: () => "echo, hall, gate",
    make: (dice) => draw(CATHEDRAL, "vault", 0, dice.between(0, 9), (step, { a, on }) => drums(step) * (1 - on) + chopped(a, step) * on),
  },
  {
    id: "prism", bleed: true, name: "Prism", likes: ["techno", "house", "garage"], tag: () => "5 bands, 5 gates",
    make: (dice) => draw(PRISM, "prism", 0, dice.between(0, 9), drums, ({ a }) => { const { every, by, wide } = TURNS[a]; return [every, by, wide]; }),
  },
  { id: "hole", bleed: true, name: "Black hole", likes: ["ambient", "techno", "garage"], tag: () => "echo, hall, squeeze", make: (dice) => draw(HOLE, "hole", 4, dice.between(0, 9)) },
  { id: "spiral", bleed: true, name: "Spiral tower", likes: ["house", "ambient", "lofi"], tag: () => "echo, pitch, gate", make: (dice) => draw(SPIRAL, "climb", 12, dice.between(0, 9)) },
  {
    id: "glass", bleed: true, name: "Broken glass", likes: ["techno", "house", "garage"], tag: () => "hall, squeeze, gate",
    make: (dice) => {
      const last = hits();
      let burst = 0;
      return draw(GLASS, "smash", 1, dice.between(0, 9), drums, ({ a, b, on, held }) => {
        // Under the finger the pieces stay apart for as long as the gate is open.
        const since = last(), open = held ? Number(since < a) : Math.max(0, 1 - since / 2);
        burst += (open - burst) * (1 - Math.exp(-feed.dt * (open > burst ? 45 : 22)));
        return [0, burst, 0.22 + 0.78 * b * on, since];
      });
    },
  },
  {
    id: "lights", bleed: true, name: "Northern lights", likes: ["ambient", "house", "lofi"], tag: () => "backwards, hall, swell",
    make: (dice) => draw(LIGHTS, "tide", 16, dice.between(0, 9), drums, ({ a, on }) => [0, swell(16) * 0.4 * (1 - on) + swell(a) * on]),
  },
];

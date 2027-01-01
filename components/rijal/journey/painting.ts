import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

/**
 * The last pass. What the camera sees is not shown as it is: it is drawn in charcoal
 * and washed with pigment on a sheet of paper, the same sheet the words stand on.
 * Nothing can be brighter than the paper, so nothing shines.
 */
export class Painting {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly grain: THREE.Texture;

  constructor(target: THREE.WebGLRenderTarget, small: boolean, ready: () => void) {
    this.grain = new THREE.TextureLoader().load("/rijal/textures/grain.webp", ready);
    this.grain.wrapS = this.grain.wrapT = THREE.RepeatWrapping;
    this.grain.anisotropy = 1;
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      defines: small ? {} : { FINE: "" },
      uniforms: {
        uPicture: { value: target.texture }, uDepth: { value: target.depthTexture }, uGrain: { value: this.grain },
        uSize: { value: new THREE.Vector2(1, 1) }, uDots: { value: 1 }, uMiddle: { value: new THREE.Vector2(0.5, 0.5) }, uFree: { value: new THREE.Vector2(1, 1) },
        uNear: { value: 0.05 }, uFar: { value: 700 }, uNight: { value: 0 }, uWet: { value: 1 }, uOpen: { value: 0 },
      },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform sampler2D uPicture, uDepth, uGrain; uniform vec2 uSize, uMiddle, uFree; uniform float uDots, uNear, uFar, uNight, uWet, uOpen;
        varying vec2 vUv;
        const vec3 PAPER = vec3(0.941, 0.914, 0.859), CHARCOAL = vec3(0.205, 0.180, 0.160);
        float grey(vec3 c) { return dot(c, vec3(0.30, 0.55, 0.15)); }
        vec3 seen(vec2 uv) { return pow(clamp(texture2D(uPicture, uv).rgb, 0.0, 1.0), vec3(1.0 / 2.2)); }
        float far(vec2 uv) { return uNear * uFar / (uFar - texture2D(uDepth, uv).r * (uFar - uNear)); }
        void main() {
          // Everything of the paper is measured in the page's own pixels, and holds still while the land moves.
          vec2 px = vUv * uSize, one = 1.0 / uSize;
          float tooth = texture2D(uGrain, px / 512.0).r, mid = texture2D(uGrain, px / 3300.0 + 0.31).r, broad = texture2D(uGrain, px.yx / 17000.0 + 0.17).r;
          // The hand is not quite steady.
          vec2 uv = vUv + (vec2(texture2D(uGrain, px / 2100.0).r, texture2D(uGrain, px.yx / 2300.0 + 0.5).r) - 0.5) * 2.6 * one;

          // Four corners about each point; the calmest gives the colour. That lays the shades in strokes with an edge.
          vec3 c = seen(uv), sum[4]; float low = 1e3; vec3 flatly = c;
          #ifdef FINE
          float reach = 1.35;
          for (int q = 0; q < 4; q++) {
            vec2 way = vec2(q == 0 || q == 3 ? 1.0 : -1.0, q < 2 ? 1.0 : -1.0) * one * reach;
            vec3 a = seen(uv + way * vec2(1.0, 0.25)), b = seen(uv + way * vec2(0.25, 1.0)), d = seen(uv + way * vec2(1.7, 1.7));
            vec3 mean = (c + a + b + d) * 0.25; vec3 off = abs(a - mean) + abs(b - mean) + abs(d - mean) + abs(c - mean);
            float busy = off.r + off.g + off.b;
            sum[q] = mean;
            if (busy < low) { low = busy; flatly = mean; }
          }
          #else
          for (int q = 0; q < 4; q++) sum[q] = seen(uv + vec2(q == 0 || q == 3 ? 1.0 : -1.0, q < 2 ? 1.0 : -1.0) * one);
          flatly = mix(c, (sum[0] + sum[1] + sum[2] + sum[3]) * 0.25, 0.5);
          #endif

          // Where one thing ends and another begins the charcoal went first.
          float slope = length(vec2(grey(sum[0]) - grey(sum[2]), grey(sum[1]) - grey(sum[3])));
          vec2 r = one * 1.1;
          float at = far(uv), n = far(uv + vec2(0.0, r.y)), s = far(uv - vec2(0.0, r.y)), e = far(uv + vec2(r.x, 0.0)), w = far(uv - vec2(r.x, 0.0));
          float bend = max(n + s - 2.0 * at, e + w - 2.0 * at) / at;
          float line = max(smoothstep(0.006, 0.030, bend) * smoothstep(0.05, 0.16, -log(clamp(min(min(grey(sum[0]), grey(sum[1])), min(grey(sum[2]), grey(sum[3]))) / 0.91, 0.03, 1.0))), 0.62 * smoothstep(0.07, 0.30, slope));

          // How far from the middle of what is looked at. There the colour is full, and towards the edge the drawing is left as it was.
          float away = length((vUv - uMiddle) / uFree), rag = (broad - 0.5) * 0.55 + (mid - 0.5) * 0.10;
          float left = 1.0 - 0.72 * smoothstep(0.52, 1.02, away + rag * 0.6) * (1.0 - uNight) * (1.0 - uOpen);
          float edge = away + rag - (uWet * 2.1 - 0.35), wet = 1.0 - smoothstep(-0.10, 0.0, edge);
          float rim = wet * smoothstep(-0.17, -0.05, edge) * step(uWet, 0.999);

          // Pigment takes light away from the paper. It settles in the hollows, dries darker at the edge of a stroke, and never lies evenly.
          vec3 stuff = -log(clamp(flatly / PAPER, 0.03, 1.0));
          float dark = grey(stuff);
          stuff = mix(stuff, vec3(dark) * vec3(0.90, 1.0, 1.16), 0.16);
          // The darker the wash, the less of the sheet shows through it: without that a night sea would be all grain.
          stuff *= 1.0 + ((0.5 - tooth) * 0.30 + (broad - 0.5) * 0.24 + (mid - 0.5) * 0.16) / (1.0 + 1.6 * dark);
          stuff *= 1.0 + 0.55 * smoothstep(0.02, 0.16, slope);
          vec3 paint = stuff * left * wet + rim * (0.10 + dark * 0.35) * vec3(0.75, 1.0, 1.25);

          // Charcoal is rubbed over the tooth and catches only its heights.
          float rub = mix(smoothstep(0.34, 0.66, tooth), 0.5, 0.6 * uNight);
          float coal = line * mix(0.30, 1.0, rub) * mix(0.50, 0.62, 1.0 - left * wet);
          coal = max(coal, (1.0 - left * wet) * smoothstep(0.10, 0.75, dark) * mix(0.10, 0.85, rub) * 0.55);
          vec3 sheet = PAPER * (1.0 + (tooth - 0.5) * 0.055 + (broad - 0.5) * 0.03);
          vec3 done = sheet * exp(-paint);
          done = mix(done, mix(CHARCOAL, vec3(0.045, 0.060, 0.066), uNight), clamp(coal, 0.0, 1.0) * mix(1.0, 0.7, uNight));
          gl_FragColor = vec4(done, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** `wet`: how much of the sheet has its colour, from the middle outwards. `open`: seen through the round opening, which has an edge of its own. */
  show(renderer: THREE.WebGLRenderer, { w, h }: { w: number; h: number }, middle: { x: number; y: number }, free: { width: number; height: number }, night: number, wet: number, open: number) {
    const u = this.material.uniforms;
    u.uSize.value.set(w, h);
    u.uMiddle.value.set(middle.x, middle.y);
    u.uFree.value.set((free.width / w) * 0.72, (free.height / h) * 0.82);
    u.uNight.value = night;
    u.uWet.value = wet;
    u.uOpen.value = open;
    this.quad.render(renderer);
  }

  dispose() {
    this.grain.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

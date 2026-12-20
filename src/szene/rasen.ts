import * as THREE from 'three';
import { ANZAHL_FELDER, bloecke, FELD, reiheVon, spalteVon } from '../lib/feld.ts';
import { PLATZ } from '../verein.ts';

const { laenge: L, breite: B } = PLATZ;
/** Auflösung der Namen auf dem Platz in Pixeln je Meter. */
const NAMEN_PX = 24;

export interface Bereich {
  s: number;
  r: number;
  breite: number;
  hoehe: number;
}

/** Das Spielfeld: ein Block je Feld, Farbe und Höhe hängen vom Status ab. */
export class Rasen {
  readonly mesh: THREE.InstancedMesh;
  private readonly ist = new Float32Array(ANZAHL_FELDER * 2);
  private readonly soll = new Float32Array(ANZAHL_FELDER * 2);
  private readonly attribut: THREE.InstancedBufferAttribute;
  private readonly inBewegung = new Set<number>();
  private readonly namen: THREE.CanvasTexture;
  private readonly uniforms;

  constructor(private readonly schrift: string) {
    const canvas = document.createElement('canvas');
    canvas.width = L * NAMEN_PX;
    canvas.height = B * NAMEN_PX;
    this.namen = new THREE.CanvasTexture(canvas);
    this.namen.anisotropy = 8;

    this.uniforms = {
      uMasse: { value: new THREE.Vector2(L, B) },
      uFeld: { value: new THREE.Vector2(FELD.breite, FELD.hoehe) },
      uNamen: { value: this.namen },
      uWelle: { value: -100 },
      uHover: { value: new THREE.Vector4(0, 0, 0, 0) },
      uHoverStaerke: { value: 0 },
      uFreiA: { value: new THREE.Color('#8fd455') },
      uFreiB: { value: new THREE.Color('#78c242') },
      uBelegt: { value: new THREE.Color('#858f9c') },
      uAuswahl: { value: new THREE.Color('#d8101a') },
    };

    const geometrie = new THREE.BoxGeometry(FELD.breite, 1, FELD.hoehe).translate(0, -0.5, 0);
    this.attribut = new THREE.InstancedBufferAttribute(this.ist, 2);
    this.attribut.setUsage(THREE.DynamicDrawUsage);
    geometrie.setAttribute('aStatus', this.attribut);

    const material = new THREE.MeshStandardMaterial({ roughness: 0.82 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERTEX_KOPF}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_KOPF}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT}`);
    };

    this.mesh = new THREE.InstancedMesh(geometrie, material, ANZAHL_FELDER);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    for (let feld = 0; feld < ANZAHL_FELDER; feld++) {
      this.mesh.setMatrixAt(
        feld,
        matrix.makeTranslation((spalteVon(feld) + 0.5) * FELD.breite - L / 2, 0, (reiheVon(feld) + 0.5) * FELD.hoehe - B / 2),
      );
    }
  }

  setzeStand(belegt: ReadonlySet<number>, auswahl: ReadonlySet<number>, sofort = false) {
    for (let feld = 0; feld < ANZAHL_FELDER; feld++) {
      const a = auswahl.has(feld) ? 1 : 0;
      const b = !a && belegt.has(feld) ? 1 : 0;
      const i = feld * 2;
      if (this.soll[i] === b && this.soll[i + 1] === a) continue;
      this.soll[i] = b;
      this.soll[i + 1] = a;
      if (sofort) {
        this.ist[i] = b;
        this.ist[i + 1] = a;
      } else this.inBewegung.add(feld);
    }
    this.attribut.needsUpdate = true;
  }

  /** Schreibt freigegebene Namen auf die vergebenen Felder, wie auf dem Papierplan. */
  setzeNamen(namen: ReadonlyMap<number, string>) {
    const canvas = this.namen.image as HTMLCanvasElement;
    const c = canvas.getContext('2d')!;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const breite = FELD.breite * NAMEN_PX;
    const hoehe = FELD.hoehe * NAMEN_PX;
    c.font = `600 ${Math.round(hoehe * 0.52)}px ${this.schrift}`;

    const jeName = new Map<string, number[]>();
    for (const [feld, name] of namen) jeName.set(name, [...(jeName.get(name) ?? []), feld]);
    for (const [name, felder] of jeName) {
      for (const [s, von, bis] of bloecke(felder)) {
        // Lange Streifen bekommen den Namen mehrfach, etwa alle sechs Reihen
        const anzahl = Math.max(1, Math.round((bis - von + 1) / 6));
        for (let i = 0; i < anzahl; i++) {
          const r = Math.floor(von + ((bis - von + 1) * (i + 0.5)) / anzahl);
          c.fillText(name, (s + 0.5) * breite, (r + 0.54) * hoehe, breite * 0.92);
        }
      }
    }
    this.namen.needsUpdate = true;
  }

  /** Markiert einen Bereich in Feldkoordinaten. null blendet die Markierung aus. */
  setzeHover(bereich: Bereich | null, staerke = 0.5) {
    this.uniforms.uHoverStaerke.value = bereich ? staerke : 0;
    if (bereich) {
      this.uniforms.uHover.value.set(bereich.s, bereich.r, bereich.s + bereich.breite, bereich.r + bereich.hoehe);
    }
  }

  /** Radius der Welle, die beim Start über den Platz läuft. */
  setzeWelle(radius: number) {
    this.uniforms.uWelle.value = radius;
  }

  aktualisiere(dt: number) {
    if (!this.inBewegung.size) return;
    const k = 1 - Math.exp(-dt * 11);
    for (const feld of this.inBewegung) {
      let fertig = true;
      for (const i of [feld * 2, feld * 2 + 1]) {
        const rest = this.soll[i] - this.ist[i];
        if (Math.abs(rest) < 0.004) this.ist[i] = this.soll[i];
        else {
          this.ist[i] += rest * k;
          fertig = false;
        }
      }
      if (fertig) this.inBewegung.delete(feld);
    }
    this.attribut.needsUpdate = true;
  }

  zerstoere() {
    this.namen.dispose();
  }
}

const VERTEX_KOPF = /* glsl */ `
attribute vec2 aStatus;
uniform float uWelle;
varying vec2 vStatus;
varying vec3 vOrt;
varying float vOben;
`;

const VERTEX = /* glsl */ `
vStatus = aStatus;
float wellenAbstand = (length(instanceMatrix[3].xz) - uWelle) / 6.0;
transformed.y += aStatus.y * 0.7 - aStatus.x * 0.08 + exp(-wellenAbstand * wellenAbstand) * 1.8;
vOrt = (instanceMatrix * vec4(transformed, 1.0)).xyz;
vOben = step(0.5, normal.y);
`;

const FRAGMENT_KOPF = /* glsl */ `
uniform vec2 uMasse;
uniform vec2 uFeld;
uniform sampler2D uNamen;
uniform vec4 uHover;
uniform float uHoverStaerke;
uniform vec3 uFreiA;
uniform vec3 uFreiB;
uniform vec3 uBelegt;
uniform vec3 uAuswahl;
varying vec2 vStatus;
varying vec3 vOrt;
varying float vOben;

float rechteck(vec2 p, vec2 mitte, vec2 halb) {
  vec2 d = abs(p - mitte) - halb;
  return abs(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0));
}

// Abstand zur nächsten Spielfeldlinie in Metern
float linienAbstand(vec2 p) {
  vec2 h = uMasse * 0.5;
  float d = rechteck(p, vec2(0.0), h - 0.06);
  d = min(d, abs(p.x));
  d = min(d, abs(length(p) - 9.15));
  d = min(d, max(length(p) - 0.12, 0.0));
  vec2 q = vec2(h.x - abs(p.x), p.y);
  d = min(d, rechteck(q, vec2(8.25, 0.0), vec2(8.25, 20.16)));
  d = min(d, rechteck(q, vec2(2.75, 0.0), vec2(2.75, 9.16)));
  d = min(d, max(length(q - vec2(11.0, 0.0)) - 0.12, 0.0));
  if (q.x > 16.5) d = min(d, abs(length(q - vec2(11.0, 0.0)) - 9.15));
  d = min(d, abs(length(vec2(q.x, h.y - abs(p.y))) - 1.0));
  return d;
}

float streu(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float rauschen(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(streu(i), streu(i + vec2(1, 0)), f.x), mix(streu(i + vec2(0, 1)), streu(i + vec2(1, 1)), f.x), f.y);
}
`;

const FRAGMENT = /* glsl */ `
vec2 meter = vOrt.xz + uMasse * 0.5;
vec2 zelle = meter / uFeld;
float pixel = max(fwidth(vOrt.x), fwidth(vOrt.z));
vec3 frei = mix(uFreiA, uFreiB, step(0.5, fract(floor(zelle.x) * 0.5)));

// Halme: grob aus der Ferne, fein aus der Nähe
float fein = (rauschen(vOrt.xz * vec2(34.0, 13.0)) - 0.5) * (1.0 - smoothstep(0.02, 0.08, pixel));
float grob = rauschen(vOrt.xz * 0.35) * 0.6 + rauschen(vOrt.xz * 1.7) * 0.4 - 0.5;
frei *= 1.0 + fein * 0.34 + grob * 0.16;

vec3 farbe = mix(frei, uBelegt * (1.0 + fein * 0.12), vStatus.x);
farbe = mix(farbe, uAuswahl, vStatus.y);

if (vOben > 0.5) {
  vec2 kante = abs(fract(zelle - 0.5) - 0.5) * uFeld;
  float fuge = 1.0 - smoothstep(0.035, 0.035 + pixel * 1.2, min(kante.x, kante.y));
  farbe *= 1.0 - fuge * 0.42;

  float linie = 1.0 - smoothstep(0.06, 0.06 + pixel * 1.1, linienAbstand(vOrt.xz));
  farbe = mix(farbe, vec3(0.95), linie * mix(0.95, 0.4, max(vStatus.x, vStatus.y)));

  float name = texture2D(uNamen, vec2(meter.x / uMasse.x, 1.0 - meter.y / uMasse.y)).a;
  farbe = mix(farbe, vec3(1.0), name * vStatus.x);

  vec2 innen = step(uHover.xy, zelle) * step(zelle, uHover.zw);
  farbe = mix(farbe, vec3(1.0), innen.x * innen.y * uHoverStaerke);
} else {
  farbe *= 0.6;
}
diffuseColor.rgb = farbe;
`;

import * as THREE from 'three';

/** Richtung, aus der Licht und Schatten kommen. Tief im Westen, damit es nach Abendspiel aussieht. */
export const LICHT = new THREE.Vector3(-0.87, 0.47, -0.12).normalize();
/** Sichtbare Sonne. Steht etwas tiefer als das Licht, damit sie beim Einflug im Bild ist. */
const SICHTBAR = new THREE.Vector3(-0.88, 0.215, -0.42).normalize();

/** Himmel mit Verlauf und Sonnenglühen, dazu Blendenflecken über dem ganzen Bild. */
export class Sonne {
  readonly himmel: THREE.Mesh;
  readonly blende: THREE.Mesh;
  private readonly uniforms = {
    uSonne: { value: new THREE.Vector2(-1, 1) },
    uSeite: { value: 1 },
    uStaerke: { value: 0 },
    uZeit: { value: 0 },
  };
  private readonly strahl = new THREE.Raycaster();
  private frei = 1;
  private sicht = 1;
  private zaehler = 0;

  constructor() {
    this.himmel = new THREE.Mesh(
      new THREE.SphereGeometry(1200, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uRichtung: { value: SICHTBAR } },
        vertexShader: HIMMEL_VERTEX,
        fragmentShader: HIMMEL_FRAGMENT,
      }),
    );
    this.himmel.renderOrder = -1;

    this.blende = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        // Wie "Negativ multiplizieren": helle Flächen brennen nicht aus
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcColorFactor,
        uniforms: this.uniforms,
        vertexShader: BLENDE_VERTEX,
        fragmentShader: BLENDE_FRAGMENT,
      }),
    );
    this.blende.frustumCulled = false;
    this.blende.renderOrder = 1000;
  }

  aktualisiere(kamera: THREE.PerspectiveCamera, hindernisse: THREE.Object3D, zeit: number, dt: number) {
    const blick = SICHTBAR.clone().transformDirection(kamera.matrixWorldInverse);
    const tan = Math.tan(THREE.MathUtils.degToRad(kamera.fov / 2));
    const tiefe = Math.max(-blick.z, 0.05);
    const ort = new THREE.Vector2(blick.x / (tiefe * tan * kamera.aspect), blick.y / (tiefe * tan));
    const weite = Math.max(Math.abs(ort.x), Math.abs(ort.y));
    const imBild = -blick.z > 0 && weite < 1;

    if (imBild && this.zaehler++ % 10 === 0) {
      // Steht etwas vor der Sonne, verschwinden auch die Blendenflecken
      this.strahl.set(kamera.position, SICHTBAR);
      this.frei = this.strahl.intersectObject(hindernisse, true).length ? 0.25 : 1;
    } else if (!imBild) this.frei = 1;
    this.sicht += (this.frei - this.sicht) * Math.min(1, dt * 8);

    // Außerhalb des Bildes scheint die Sonne vom Rand herein, statt einfach zu verschwinden
    if (weite > 1.06) ort.multiplyScalar(1.06 / weite);
    this.uniforms.uSonne.value.copy(ort);
    this.uniforms.uSeite.value = kamera.aspect;
    this.uniforms.uZeit.value = zeit;
    // Mit der Sonne im Rücken gibt es keine Blendenflecken
    const rueckenlicht = 1 - THREE.MathUtils.smoothstep(blick.z, 0, 0.35);
    this.uniforms.uStaerke.value = this.sicht * rueckenlicht * THREE.MathUtils.mapLinear(Math.min(weite, 2), 0, 2, 0.8, 1.35);
  }
}

const HIMMEL_VERTEX = /* glsl */ `
varying vec3 vRichtung;
void main() {
  vRichtung = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HIMMEL_FRAGMENT = /* glsl */ `
uniform vec3 uRichtung;
varying vec3 vRichtung;
void main() {
  vec3 r = normalize(vRichtung);
  float h = clamp(r.y, 0.0, 1.0);
  vec3 farbe = mix(vec3(0.93, 0.80, 0.62), vec3(0.50, 0.70, 0.88), smoothstep(0.0, 0.28, h));
  farbe = mix(farbe, vec3(0.16, 0.38, 0.68), smoothstep(0.2, 0.9, h));
  float s = max(dot(r, uRichtung), 0.0);
  farbe += vec3(1.0, 0.72, 0.38) * (pow(s, 10.0) * 0.14 + pow(s, 90.0) * 0.22);
  farbe += vec3(1.0, 0.95, 0.82) * smoothstep(0.9992, 0.9996, s) * 3.0;
  gl_FragColor = vec4(min(farbe, 1.0), 1.0);
}
`;

const BLENDE_VERTEX = /* glsl */ `
varying vec2 vOrt;
void main() {
  vOrt = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BLENDE_FRAGMENT = /* glsl */ `
uniform vec2 uSonne;
uniform float uSeite;
uniform float uStaerke;
uniform float uZeit;
varying vec2 vOrt;

float fleck(vec2 p, vec2 mitte, float radius, float weich) {
  return 1.0 - smoothstep(radius - weich, radius, length(p - mitte));
}

float ring(vec2 p, vec2 mitte, float radius, float breite) {
  float d = (length(p - mitte) - radius) / breite;
  return exp(-d * d);
}

void main() {
  vec2 seite = vec2(uSeite, 1.0);
  vec2 p = vOrt * seite;
  vec2 s = uSonne * seite;
  vec2 d = p - s;
  float abstand = length(d);
  float winkel = atan(d.y, d.x);

  // Kern und Glühen
  vec3 licht = vec3(1.0, 0.93, 0.78) * exp(-abstand * 13.0) * 1.5;
  licht += vec3(1.0, 0.70, 0.36) * exp(-abstand * 2.8) * 0.46;
  licht += vec3(1.0, 0.62, 0.30) * exp(-abstand * 0.9) * 0.17;

  // Strahlen, die sich ganz langsam bewegen
  float strahlen = pow(abs(sin(winkel * 4.0 + 0.4)), 60.0) + 0.5 * pow(abs(sin(winkel * 7.0 - uZeit * 0.05)), 34.0);
  licht += vec3(1.0, 0.86, 0.62) * strahlen * exp(-abstand * 2.0) * 0.62;
  licht += vec3(1.0, 0.78, 0.50) * exp(-abs(d.y) * 60.0) * exp(-abs(d.x) * 1.5) * 0.4;

  // Blendenflecken liegen auf der Linie von der Sonne durch die Bildmitte
  licht += vec3(1.0, 0.55, 0.25) * fleck(p, s * 0.52, 0.05, 0.03) * 0.20;
  licht += vec3(0.55, 0.85, 0.40) * fleck(p, s * 0.30, 0.09, 0.02) * 0.09;
  licht += vec3(1.0, 0.75, 0.35) * fleck(p, s * -0.18, 0.035, 0.02) * 0.22;
  licht += vec3(0.40, 0.70, 1.0) * fleck(p, s * -0.42, 0.14, 0.02) * 0.08;
  licht += vec3(1.0, 0.45, 0.35) * ring(p, s * -0.42, 0.14, 0.010) * 0.12;
  licht += vec3(1.0, 0.60, 0.30) * fleck(p, s * -0.78, 0.24, 0.03) * 0.06;
  licht += vec3(0.50, 0.80, 1.0) * ring(p, s * -0.78, 0.24, 0.014) * 0.09;
  licht.r += ring(p, s, 0.80, 0.03) * 0.07;
  licht.g += ring(p, s, 0.77, 0.03) * 0.06;
  licht.b += ring(p, s, 0.74, 0.03) * 0.07;

  gl_FragColor = vec4(clamp(licht * uStaerke, 0.0, 1.0), 1.0);
}
`;

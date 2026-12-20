import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { ANZAHL_FELDER, FELD, feldNummer, reiheVon, spalteVon } from '../lib/feld.ts';
import { PLATZ } from '../verein.ts';
import { Rasen, type Bereich } from './rasen.ts';
import { LICHT, Sonne } from './sonne.ts';
import { Stadion } from './stadion.ts';

const { laenge: L, breite: B, spalten: SPALTEN, reihen: REIHEN } = PLATZ;
const SICHTFELD = 34;
/** Dunst am Horizont, passend zum unteren Rand des Himmels. */
const DUNST = '#e6cfa8';
/** Ab so vielen Pixeln ist die gewählte Fläche groß genug, um sie sicher zu treffen. */
const TREFFBAR = { maus: 13, finger: 22 };

/** Wie viele Felder ein Klick umfasst: Spalten mal Reihen. */
export type Pinsel = readonly [spalten: number, reihen: number];

export interface Zeiger {
  feld: number;
  x: number;
  y: number;
  /** true, wenn ein Klick erst heranfährt statt auszuwählen */
  zuWeit: boolean;
}

interface Ereignisse {
  onWahl: (felder: number[]) => void;
  onZeiger: (zeiger: Zeiger | null) => void;
}

interface Fahrt {
  t: number;
  dauer: number;
  vonOrt: THREE.Vector3;
  vonZiel: THREE.Vector3;
  nachOrt: THREE.Vector3;
  nachZiel: THREE.Vector3;
}

export class Szene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly szene = new THREE.Scene();
  private readonly kamera = new THREE.PerspectiveCamera(SICHTFELD, 1, 0.5, 1400);
  private readonly steuerung: MapControls;
  private readonly rasen: Rasen;
  private readonly stadion: Stadion;
  private readonly sonne = new Sonne();
  private readonly strahl = new THREE.Raycaster();
  private readonly ebene = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly beobachter: ResizeObserver;
  private readonly ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly abbruch = new AbortController();
  private pinsel: Pinsel = [1, 1];
  private gesperrt = false;
  private fahrt: Fahrt | null = null;
  private welle = -1;
  private ersterStand = true;
  private inUebersicht = true;
  private druck: { x: number; y: number; finger: boolean } | null = null;
  private letzteZeit = 0;
  private bild = 0;

  constructor(
    private readonly behaelter: HTMLElement,
    private readonly ereignisse: Ereignisse,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    behaelter.append(this.renderer.domElement);

    this.licht();
    const schrift = getComputedStyle(document.body).fontFamily;
    this.rasen = new Rasen(schrift);
    this.stadion = new Stadion(schrift);
    this.szene.add(this.rasen.mesh, this.stadion.gruppe, this.sonne.himmel, this.sonne.blende);

    this.steuerung = new MapControls(this.kamera, this.renderer.domElement);
    this.steuerung.enableDamping = !this.ruhig;
    this.steuerung.dampingFactor = 0.09;
    this.steuerung.maxPolarAngle = 1.36;
    this.steuerung.minDistance = 9;
    this.steuerung.maxDistance = 420;
    this.steuerung.zoomToCursor = true;

    this.beobachter = new ResizeObserver(() => this.passeAn());
    this.passeAn();
    this.beobachter.observe(behaelter);
    this.horche();

    const ziel = this.uebersicht();
    if (this.ruhig) {
      this.kamera.position.copy(ziel.ort);
      this.steuerung.target.copy(ziel.ziel);
    } else {
      // Einflug: flach über dem Platz in die Sonne blicken und dann nach oben ziehen
      this.kamera.position.set(50, 8, 31);
      this.steuerung.target.set(-10, 12, 0);
      this.fahre(ziel.ort, ziel.ziel, 4);
      this.welle = 0;
    }
    // Schatten stehen still, einmal rechnen genügt
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.bild = requestAnimationFrame(this.zeichne);
  }

  setzeStand(belegt: ReadonlySet<number>, auswahl: ReadonlySet<number>) {
    this.rasen.setzeStand(belegt, auswahl, this.ersterStand || this.ruhig);
    this.ersterStand = false;
    let frei = ANZAHL_FELDER - belegt.size;
    for (const feld of auswahl) if (!belegt.has(feld)) frei--;
    this.stadion.setzeAnzeige(frei);
  }

  setzeNamen(namen: ReadonlyMap<number, string>) {
    this.rasen.setzeNamen(namen);
  }

  setzePinsel(pinsel: Pinsel) {
    this.pinsel = pinsel;
    this.rasen.setzeHover(null);
  }

  setzeGesperrt(gesperrt: boolean) {
    this.gesperrt = gesperrt;
    if (gesperrt) this.zeigerWeg();
  }

  zeigeUebersicht() {
    const { ort, ziel } = this.uebersicht();
    this.fahre(ort, ziel, 1.1);
    this.inUebersicht = true;
  }

  zeigeVonOben() {
    const ziel = new THREE.Vector3();
    // Minimal gekippt, damit die Ausrichtung eindeutig bleibt
    const richtung = this.hochkant() ? new THREE.Vector3(0.001, 1, 0) : new THREE.Vector3(0, 1, 0.001);
    this.fahre(this.einpassen(ziel, richtung.normalize(), 0.94), ziel, 1.1);
    this.inUebersicht = false;
  }

  /** Fährt so nah heran, dass alle übergebenen Felder gut zu sehen sind. */
  zeigeFelder(felder: number[]) {
    if (!felder.length) return;
    const s = felder.map(spalteVon);
    const r = felder.map(reiheVon);
    const [s0, s1, r0, r1] = [Math.min(...s), Math.max(...s), Math.min(...r), Math.max(...r)];
    this.fahreZu(
      ((s0 + s1 + 1) / 2) * FELD.breite - L / 2,
      ((r0 + r1 + 1) / 2) * FELD.hoehe - B / 2,
      Math.max((s1 - s0 + 1) * FELD.breite, (r1 - r0 + 1) * FELD.hoehe),
    );
  }

  zerstoere() {
    cancelAnimationFrame(this.bild);
    this.abbruch.abort();
    this.beobachter.disconnect();
    this.steuerung.dispose();
    this.szene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) {
        m.map?.dispose();
        m.dispose();
      }
    });
    this.rasen.zerstoere();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private licht() {
    this.szene.fog = new THREE.Fog(DUNST, 200, 760);
    this.szene.add(new THREE.HemisphereLight('#dbe8ff', '#9a9468', 1.7));
    const sonne = new THREE.DirectionalLight('#ffd7a0', 4.6);
    sonne.position.copy(LICHT).multiplyScalar(170);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(4096, 4096);
    Object.assign(sonne.shadow.camera, { left: -105, right: 105, top: 70, bottom: -70, near: 10, far: 330 });
    sonne.shadow.normalBias = 0.12;
    sonne.shadow.bias = -0.0004;
    this.szene.add(sonne);
  }

  private hochkant() {
    return this.behaelter.clientWidth < this.behaelter.clientHeight * 1.05;
  }

  private passeAn() {
    const { clientWidth: b, clientHeight: h } = this.behaelter;
    if (!b || !h) return;
    this.renderer.setSize(b, h);
    this.kamera.aspect = b / h;
    this.kamera.updateProjectionMatrix();
    if (!this.inUebersicht) return;
    const { ort, ziel } = this.uebersicht();
    if (this.fahrt) {
      this.fahrt.nachOrt.copy(ort);
      this.fahrt.nachZiel.copy(ziel);
    } else {
      this.kamera.position.copy(ort);
      this.steuerung.target.copy(ziel);
    }
  }

  private uebersicht() {
    const hochkant = this.hochkant();
    // Im Querformat kommt so die Tribüne mit ins Bild, im Hochformat bleibt unten Platz für die Legende
    const ziel = hochkant ? new THREE.Vector3(10, 0, 0) : new THREE.Vector3(0, 0, -6);
    const richtung = hochkant ? new THREE.Vector3(0.62, 1, 0) : new THREE.Vector3(0, 0.92, 1);
    return { ziel, ort: this.einpassen(ziel, richtung.normalize(), 0.9) };
  }

  /** Kleinster Abstand, bei dem alle vier Ecken des Spielfelds im Bild sind. */
  private einpassen(ziel: THREE.Vector3, richtung: THREE.Vector3, rand: number) {
    const probe = this.kamera.clone();
    let nah = 10;
    let fern = 400;
    for (let i = 0; i < 18; i++) {
      const mitte = (nah + fern) / 2;
      probe.position.copy(ziel).addScaledVector(richtung, mitte);
      probe.lookAt(ziel);
      probe.updateMatrixWorld();
      const passt = [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([x, z]) => {
        const p = new THREE.Vector3((x * L) / 2, 0, (z * B) / 2).project(probe);
        return Math.abs(p.x) < rand && Math.abs(p.y) < rand;
      });
      if (passt) fern = mitte;
      else nah = mitte;
    }
    return ziel.clone().addScaledVector(richtung, fern);
  }

  private fahre(nachOrt: THREE.Vector3, nachZiel: THREE.Vector3, dauer: number) {
    this.zeigerWeg();
    if (this.ruhig) {
      this.kamera.position.copy(nachOrt);
      this.steuerung.target.copy(nachZiel);
      return;
    }
    this.fahrt = {
      t: 0,
      dauer,
      vonOrt: this.kamera.position.clone(),
      vonZiel: this.steuerung.target.clone(),
      nachOrt: nachOrt.clone(),
      nachZiel: nachZiel.clone(),
    };
    this.steuerung.enabled = false;
  }

  private beendeFahrt() {
    this.fahrt = null;
    this.steuerung.enabled = true;
  }

  private fahreZu(x: number, z: number, groesse: number) {
    const ziel = new THREE.Vector3(x, 0, z);
    const blick = this.kamera.position.clone().sub(this.steuerung.target).setY(0);
    if (blick.lengthSq() < 0.01) blick.set(0, 0, 1);
    blick.normalize().multiplyScalar(0.75).setY(1).normalize();
    const { clientWidth: b, clientHeight: h } = this.behaelter;
    const meter = Math.max(Math.min(b, h) / 34, Math.min(groesse * 2.4, groesse + 30));
    const abstand = (meter * h) / Math.min(b, h) / (2 * Math.tan(THREE.MathUtils.degToRad(SICHTFELD / 2)));
    this.fahre(ziel.clone().addScaledVector(blick, Math.max(abstand, 14)), ziel, 0.9);
    this.inUebersicht = false;
  }

  private horche() {
    const el = this.renderer.domElement;
    const signal = this.abbruch.signal;
    el.addEventListener(
      'pointerdown',
      (e) => {
        // Wer selbst steuert, soll nie auf eine Kamerafahrt warten. Der Klick hält sie nur an.
        const inFahrt = !!this.fahrt;
        if (inFahrt) this.beendeFahrt();
        this.druck = !inFahrt && e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, finger: e.pointerType !== 'mouse' } : null;
      },
      { signal, capture: true },
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        if (this.druck && Math.hypot(e.clientX - this.druck.x, e.clientY - this.druck.y) > (this.druck.finger ? 10 : 5)) {
          this.druck = null;
          this.zeigerWeg();
        }
        if (e.pointerType === 'mouse' && !e.buttons) this.bewege(e);
      },
      { signal },
    );
    el.addEventListener(
      'pointerup',
      (e) => {
        const druck = this.druck;
        this.druck = null;
        if (druck) this.klicke(e, druck.finger);
      },
      { signal },
    );
    el.addEventListener('pointercancel', () => (this.druck = null), { signal });
    el.addEventListener('pointerleave', () => this.zeigerWeg(), { signal });
    el.addEventListener('wheel', () => this.fahrt && this.beendeFahrt(), { signal, capture: true, passive: true });
    this.steuerung.addEventListener('start', () => (this.inUebersicht = false));
  }

  private zeigerWeg() {
    this.rasen.setzeHover(null);
    this.renderer.domElement.style.cursor = '';
    this.ereignisse.onZeiger(null);
  }

  private treffer(e: PointerEvent, finger: boolean) {
    const rand = this.renderer.domElement.getBoundingClientRect();
    const x = e.clientX - rand.left;
    const y = e.clientY - rand.top;
    this.strahl.setFromCamera(new THREE.Vector2((x / rand.width) * 2 - 1, 1 - (y / rand.height) * 2), this.kamera);
    const punkt = this.strahl.ray.intersectPlane(this.ebene, new THREE.Vector3());
    if (!punkt) return null;
    const spalte = Math.floor((punkt.x + L / 2) / FELD.breite);
    const reihe = Math.floor((punkt.z + B / 2) / FELD.hoehe);
    if (spalte < 0 || reihe < 0 || spalte >= SPALTEN || reihe >= REIHEN) return null;
    const pixelJeMeter =
      rand.height / (2 * Math.tan(THREE.MathUtils.degToRad(SICHTFELD / 2)) * punkt.distanceTo(this.kamera.position));
    const meter = Math.min(this.pinsel[0] * FELD.breite, this.pinsel[1] * FELD.hoehe);
    const zuWeit = pixelJeMeter * meter < (finger ? TREFFBAR.finger : TREFFBAR.maus);
    return { spalte, reihe, x, y, punkt, zuWeit };
  }

  private bereich(spalte: number, reihe: number, [breite, hoehe]: Pinsel): Bereich {
    const s = THREE.MathUtils.clamp(spalte - Math.floor((breite - 1) / 2), 0, SPALTEN - breite);
    const r = THREE.MathUtils.clamp(reihe - Math.floor((hoehe - 1) / 2), 0, REIHEN - hoehe);
    return { s, r, breite, hoehe };
  }

  private bewege(e: PointerEvent) {
    const t = this.gesperrt || this.fahrt ? null : this.treffer(e, false);
    if (!t) return this.zeigerWeg();
    if (t.zuWeit) this.rasen.setzeHover(this.bereich(t.spalte, t.reihe, [3, 7]), 0.28);
    else this.rasen.setzeHover(this.bereich(t.spalte, t.reihe, this.pinsel), 0.55);
    this.renderer.domElement.style.cursor = t.zuWeit ? 'zoom-in' : 'pointer';
    this.ereignisse.onZeiger({ feld: feldNummer(t.spalte, t.reihe), x: t.x, y: t.y, zuWeit: t.zuWeit });
  }

  private klicke(e: PointerEvent, finger: boolean) {
    if (this.gesperrt) return;
    const t = this.treffer(e, finger);
    if (!t) return;
    if (t.zuWeit) return this.fahreZu(t.punkt.x, t.punkt.z, 1);
    const { s, r, breite, hoehe } = this.bereich(t.spalte, t.reihe, this.pinsel);
    const felder = [feldNummer(t.spalte, t.reihe)];
    for (let j = 0; j < hoehe; j++) {
      for (let i = 0; i < breite; i++) {
        const feld = feldNummer(s + i, r + j);
        if (feld !== felder[0]) felder.push(feld);
      }
    }
    this.ereignisse.onWahl(felder);
  }

  private readonly zeichne = (zeit: number) => {
    this.bild = requestAnimationFrame(this.zeichne);
    const dt = Math.min((zeit - this.letzteZeit) / 1000, 0.2);
    this.letzteZeit = zeit;

    if (this.fahrt) {
      const f = this.fahrt;
      f.t = Math.min(f.t + dt / f.dauer, 1);
      const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      this.kamera.position.lerpVectors(f.vonOrt, f.nachOrt, k);
      this.steuerung.target.lerpVectors(f.vonZiel, f.nachZiel, k);
      this.kamera.lookAt(this.steuerung.target);
      if (f.t === 1) this.beendeFahrt();
    } else {
      const ziel = this.steuerung.target;
      ziel.x = THREE.MathUtils.clamp(ziel.x, -L / 2 - 8, L / 2 + 8);
      ziel.z = THREE.MathUtils.clamp(ziel.z, -B / 2 - 8, B / 2 + 8);
      this.steuerung.update();
    }

    if (this.welle >= 0) {
      this.welle += dt * 30;
      this.rasen.setzeWelle(this.welle - 15);
      if (this.welle > 100) {
        this.welle = -1;
        this.rasen.setzeWelle(-100);
      }
    }
    this.rasen.aktualisiere(dt);
    if (!this.ruhig) this.stadion.aktualisiere(zeit / 1000);
    this.kamera.updateMatrixWorld();
    this.sonne.aktualisiere(this.kamera, this.stadion.gruppe, this.ruhig ? 0 : zeit / 1000, dt);
    this.renderer.render(this.szene, this.kamera);
  };
}

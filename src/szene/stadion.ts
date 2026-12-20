import * as THREE from 'three';
import { buchstabe, FELD, zahl } from '../lib/feld.ts';
import { PLATZ, VEREIN } from '../verein.ts';

const HX = PLATZ.laenge / 2;
const HZ = PLATZ.breite / 2;
const ROT = '#c40a0a';

const matt = (farbe: string, roughness = 0.9) => new THREE.MeshStandardMaterial({ color: farbe, roughness });
const MAT = {
  wiese: matt('#6f9a4c', 1),
  pflaster: matt('#c3bfb6'),
  beton: matt('#d3d0c9'),
  stahl: matt('#8f979c', 0.5),
  weiss: matt('#f4f4f1', 0.6),
  rot: matt(ROT, 0.7),
  dunkel: matt('#2a2d30', 0.7),
  holz: matt('#8a6a4c'),
  glas: new THREE.MeshStandardMaterial({ color: '#bcd3dd', roughness: 0.2, transparent: true, opacity: 0.45 }),
};

function zufall(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function textur(breite: number, hoehe: number, male: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = breite;
  canvas.height = hoehe;
  male(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 5 x 7 Raster für den Schriftzug aus Sitzschalen
const ZEICHEN: Record<string, string[]> = {
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  f: ['0011', '0100', '1110', '0100', '0100', '0100', '0100'],
  L: ['1000', '1000', '1000', '1000', '1000', '1000', '1111'],
  '1': ['010', '110', '010', '010', '010', '010', '111'],
  '9': ['0110', '1001', '1001', '0111', '0001', '0001', '0110'],
  '2': ['0110', '1001', '0001', '0010', '0100', '1000', '1111'],
  '3': ['1110', '0001', '0001', '0110', '0001', '0001', '1110'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
};

export class Stadion {
  readonly gruppe = new THREE.Group();
  private readonly fahnen: { geometrie: THREE.BufferGeometry; basis: Float32Array; versatz: number; laenge: number }[] = [];
  private readonly tafel: THREE.CanvasTexture;
  private readonly schrift: string;
  private readonly logo: THREE.CanvasTexture;
  private anzeige = -1;

  constructor(schrift: string) {
    this.schrift = schrift;
    this.logo = this.logotuch();
    this.boden();
    this.tore();
    this.banden();
    this.haupttribuene();
    this.stehraenge();
    this.gegenseite();
    this.flutlicht();
    this.umgebung();
    this.eckfahnen();
    for (let i = 0; i < 3; i++) this.fahnenmast(-HX + 1 + i * 4.6, -HZ - 20);
    this.tafel = this.anzeigetafel();
  }

  /** Schreibt die Zahl der freien Felder auf die Anzeigetafel. */
  setzeAnzeige(frei: number) {
    if (frei === this.anzeige) return;
    this.anzeige = frei;
    const c = (this.tafel.image as HTMLCanvasElement).getContext('2d')!;
    c.fillStyle = '#15181a';
    c.fillRect(0, 0, 1024, 512);
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    c.font = `600 76px ${this.schrift}`;
    c.fillText('Freie Felder', 512, 130);
    c.fillStyle = '#b9ec8c';
    c.font = `700 230px ${this.schrift}`;
    c.fillText(zahl(frei), 512, 370, 960);
    this.tafel.needsUpdate = true;
  }

  aktualisiere(zeit: number) {
    for (const { geometrie, basis, versatz, laenge } of this.fahnen) {
      const pos = geometrie.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = basis[i * 3];
        const t = x / laenge;
        pos.setZ(i, Math.sin(t * 7 - zeit * 5 + versatz) * 0.14 * laenge * t);
        pos.setY(i, basis[i * 3 + 1] - t * t * 0.12 * laenge);
      }
      pos.needsUpdate = true;
      geometrie.computeVertexNormals();
    }
  }

  private quader(
    material: THREE.Material,
    [b, h, t]: [number, number, number],
    [x, y, z]: [number, number, number],
    ziel: THREE.Object3D = this.gruppe,
    schatten = true,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = schatten;
    mesh.receiveShadow = true;
    ziel.add(mesh);
    return mesh;
  }

  private flaeche(material: THREE.Material, breite: number, tiefe: number, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(breite, tiefe).rotateX(-Math.PI / 2), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    this.gruppe.add(mesh);
  }

  private boden() {
    const wiese = new THREE.Mesh(new THREE.CircleGeometry(900, 64).rotateX(-Math.PI / 2), MAT.wiese);
    wiese.position.y = -0.6;
    wiese.receiveShadow = true;
    this.gruppe.add(wiese);
    this.flaeche(MAT.pflaster, PLATZ.laenge + 30, PLATZ.breite + 24, 0, -0.35, 0);
    this.flaeche(this.auslauf(), PLATZ.laenge + 8, PLATZ.breite + 8, 0, -0.16, 0);
  }

  /** Streifen rund ums Feld mit den Bezeichnungen vom Plan: Spalten A bis T, Reihen 1 bis 31. */
  private auslauf() {
    const px = 18;
    const rand = 4;
    const breite = (PLATZ.laenge + rand * 2) * px;
    const hoehe = (PLATZ.breite + rand * 2) * px;
    return new THREE.MeshStandardMaterial({
      roughness: 1,
      map: textur(breite, hoehe, (c) => {
        c.fillStyle = '#4c7f3c';
        c.fillRect(0, 0, breite, hoehe);
        c.fillStyle = '#ffffff';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `700 ${2.3 * px}px ${this.schrift}`;
        for (let s = 0; s < PLATZ.spalten; s++) {
          const x = (rand + (s + 0.5) * FELD.breite) * px;
          for (const y of [rand / 2, PLATZ.breite + rand * 1.5]) c.fillText(buchstabe(s), x, y * px);
        }
        c.font = `700 ${1.5 * px}px ${this.schrift}`;
        for (let r = 0; r < PLATZ.reihen; r++) {
          const y = (rand + (r + 0.54) * FELD.hoehe) * px;
          for (const x of [rand / 2, PLATZ.laenge + rand * 1.5]) c.fillText(String(r + 1), x * px, y);
        }
      }),
    });
  }

  private tore() {
    const netz = textur(128, 128, (c) => {
      c.strokeStyle = 'rgba(255,255,255,0.95)';
      c.lineWidth = 7;
      c.strokeRect(0, 0, 128, 128);
    });
    netz.wrapS = netz.wrapT = THREE.RepeatWrapping;
    const netzMaterial = new THREE.MeshBasicMaterial({ map: netz, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const netzflaeche = (punkte: number[][], u: number, v: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(punkte.flat(), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, v], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return new THREE.Mesh(g, netzMaterial);
    };
    for (const seite of [-1, 1]) {
      const tor = new THREE.Group();
      const b = 3.66;
      this.quader(MAT.weiss, [0.13, 2.5, 0.13], [0, 1.25, -b], tor);
      this.quader(MAT.weiss, [0.13, 2.5, 0.13], [0, 1.25, b], tor);
      this.quader(MAT.weiss, [0.13, 0.13, b * 2 + 0.13], [0, 2.5, 0], tor);
      tor.add(
        netzflaeche([[1.9, 0, -b], [1.9, 0, b], [0.9, 2.5, b], [0.9, 2.5, -b]], 30, 11),
        netzflaeche([[0.9, 2.5, -b], [0.9, 2.5, b], [0, 2.5, b], [0, 2.5, -b]], 30, 4),
        netzflaeche([[0, 0, -b], [1.9, 0, -b], [0.9, 2.5, -b], [0, 2.5, -b]], 8, 11),
        netzflaeche([[0, 0, b], [1.9, 0, b], [0.9, 2.5, b], [0, 2.5, b]], 8, 11),
      );
      tor.position.x = seite * (HX + 0.07);
      if (seite < 0) tor.rotation.y = Math.PI;
      this.gruppe.add(tor);
    }
  }

  private banden() {
    const bande = (hintergrund: string, farbe: string) =>
      new THREE.MeshStandardMaterial({
        roughness: 0.7,
        map: textur(1024, 160, (c) => {
          c.fillStyle = hintergrund;
          c.fillRect(0, 0, 1024, 160);
          c.fillStyle = farbe;
          c.font = `700 104px ${this.schrift}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(VEREIN.name, 512, 86, 960);
        }),
      });
    const arten = [bande(ROT, '#ffffff'), bande('#ffffff', ROT)];
    const geometrie = new THREE.BoxGeometry(6.3, 1, 0.12);
    const reihe = (anzahl: number, setze: (m: THREE.Mesh, versatz: number) => void) => {
      for (let i = 0; i < anzahl; i++) {
        const mesh = new THREE.Mesh(geometrie, arten[i % 2]);
        mesh.castShadow = mesh.receiveShadow = true;
        setze(mesh, (i - (anzahl - 1) / 2) * 6.4);
        this.gruppe.add(mesh);
      }
    };
    reihe(16, (m, v) => m.position.set(v, 0.35, -HZ - 4.2));
    for (const seite of [-1, 1]) {
      reihe(11, (m, v) => {
        m.position.set(seite * (HX + 4.2), 0.35, v);
        m.rotation.y = (-seite * Math.PI) / 2;
      });
    }
    // Zur Kamera hin nur ein niedriges Geländer, damit das Feld frei bleibt
    this.quader(MAT.stahl, [PLATZ.laenge + 8, 0.07, 0.07], [0, 0.75, HZ + 4.2]);
    for (let x = -HX - 4; x <= HX + 4; x += 3.5) this.quader(MAT.stahl, [0.07, 1.1, 0.07], [x, 0.2, HZ + 4.2]);
  }

  private haupttribuene() {
    const gruppe = new THREE.Group();
    gruppe.position.set(0, -0.35, -HZ - 8);
    this.gruppe.add(gruppe);

    const reihen = 11;
    const breite = 66;
    const tiefe = 0.85;
    const stufe = 0.48;
    for (let r = 0; r < reihen; r++) {
      const h = 0.9 + r * stufe;
      this.quader(MAT.beton, [breite, h, tiefe], [0, h / 2, -r * tiefe], gruppe);
    }
    const hinten = -reihen * tiefe;
    const hoehe = 0.9 + reihen * stufe;
    this.quader(MAT.weiss, [breite, 9.6, 0.3], [0, 4.8, hinten - 0.1], gruppe);
    for (const s of [-1, 1]) this.quader(MAT.glas, [0.12, 3.4, 5], [s * (breite / 2 - 0.1), hoehe + 1.2, hinten + 2.6], gruppe, false);

    // Dach und Binder
    const dach = this.quader(MAT.weiss, [breite + 3, 0.28, 6.6], [0, 9.9, hinten + 2.6], gruppe);
    dach.rotation.x = -0.09;
    this.quader(MAT.rot, [breite + 3, 0.75, 0.2], [0, 10.15, hinten + 5.95], gruppe);
    for (let x = -breite / 2; x <= breite / 2 + 0.1; x += breite / 8) {
      this.quader(MAT.stahl, [0.22, 10.4, 0.22], [x, 5.2, hinten - 0.5], gruppe);
      this.quader(MAT.stahl, [0.16, 0.3, 6.2], [x, 9.6, hinten + 2.6], gruppe).rotation.x = -0.09;
    }

    // Sitzschalen mit Schriftzug
    const text = 'VfL 1923';
    const spalten: boolean[][] = [];
    for (const zeichen of text) {
      const raster = ZEICHEN[zeichen];
      for (let s = 0; s < raster[0].length; s++) for (let n = 0; n < 2; n++) spalten.push(raster.map((zeile) => zeile[s] === '1'));
      for (let n = 0; n < 2; n++) spalten.push(Array(7).fill(false));
    }
    const abstand = 0.58;
    const proReihe = Math.floor((breite - 1) / abstand);
    const start = Math.floor((proReihe - spalten.length) / 2);
    const sitzform = new THREE.BoxGeometry(0.46, 0.42, 0.4).translate(0, 0.21, 0);
    const sitze = new THREE.InstancedMesh(sitzform, new THREE.MeshStandardMaterial({ roughness: 0.55 }), proReihe * reihen);
    sitze.castShadow = sitze.receiveShadow = true;
    const rot = new THREE.Color(ROT);
    const weiss = new THREE.Color('#ffffff');
    const matrix = new THREE.Matrix4();
    let n = 0;
    for (let r = 0; r < reihen; r++) {
      for (let s = 0; s < proReihe; s++) {
        // Aufgänge frei lassen
        const anRand = s - start < -3 || s - start > spalten.length + 1;
        if (anRand && s % 14 < 2) continue;
        matrix.makeTranslation((s - (proReihe - 1) / 2) * abstand, 0.9 + r * stufe, -r * tiefe - 0.1);
        sitze.setMatrixAt(n, matrix);
        const pixel = spalten[s - start]?.[reihen - 3 - r];
        sitze.setColorAt(n++, pixel ? weiss : rot);
      }
    }
    sitze.count = n;
    gruppe.add(sitze);
  }

  private stehraenge() {
    for (const seite of [-1, 1]) {
      for (let r = 0; r < 4; r++) {
        const h = 0.5 + r * 0.42;
        this.quader(MAT.beton, [1.3, h, 52], [seite * (HX + 7.5 + r * 1.3), h / 2 - 0.35, 2]);
      }
      for (const r of [1, 3]) {
        const y = 0.5 + r * 0.42 - 0.35;
        const x = seite * (HX + 7.5 + r * 1.3 - 0.4);
        for (let i = 0; i < 6; i++) {
          const z = -19.5 + i * 8.6;
          this.quader(MAT.rot, [0.08, 0.08, 5.4], [x, y + 1.05, z]);
          for (const p of [-2.6, 0, 2.6]) this.quader(MAT.rot, [0.07, 1.05, 0.07], [x, y + 0.52, z + p]);
        }
      }
    }
  }

  private gegenseite() {
    for (const s of [-1, 1]) {
      const bank = new THREE.Group();
      bank.position.set(s * 13, -0.35, HZ + 7.4);
      this.quader(MAT.glas, [7, 2, 0.08], [0, 1.1, 0.9], bank, false);
      this.quader(MAT.glas, [0.08, 2, 1.7], [-3.5, 1.1, 0.1], bank, false);
      this.quader(MAT.glas, [0.08, 2, 1.7], [3.5, 1.1, 0.1], bank, false);
      this.quader(MAT.weiss, [7.3, 0.1, 2.1], [0, 2.15, 0.1], bank);
      this.quader(MAT.rot, [6.4, 0.45, 0.5], [0, 0.4, 0.4], bank);
      this.gruppe.add(bank);
    }
  }

  private flutlicht() {
    const leuchte = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6dc', emissiveIntensity: 0.7 });
    const mast = new THREE.CylinderGeometry(0.14, 0.34, 20, 10).translate(0, 10, 0);
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const gruppe = new THREE.Group();
        const stange = new THREE.Mesh(mast, MAT.stahl);
        // Die Schatten der westlichen Masten sähen auf dem Platz wie vergebene Felder aus
        stange.castShadow = x > 0;
        gruppe.add(stange);
        const kopf = new THREE.Group();
        kopf.position.y = 20;
        this.quader(MAT.dunkel, [4.4, 1.9, 0.22], [0, 0, 0], kopf, x > 0);
        for (let i = 0; i < 8; i++) {
          this.quader(leuchte, [0.8, 0.65, 0.16], [-1.5 + (i % 4), i < 4 ? 0.42 : -0.42, 0.16], kopf, false);
        }
        kopf.rotation.x = 0.4;
        gruppe.add(kopf);
        gruppe.position.set(x * (HX + 10), -0.5, z * (HZ + 9.5));
        gruppe.rotation.y = Math.atan2(-x * HX, -z * HZ);
        this.gruppe.add(gruppe);
      }
    }
  }

  private anzeigetafel() {
    const t = textur(1024, 512, () => {});
    const gruppe = new THREE.Group();
    const bild = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 5.8), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    bild.position.set(0, 7, 0.32);
    gruppe.add(bild);
    this.quader(MAT.dunkel, [12.2, 6.4, 0.6], [0, 7, 0], gruppe);
    this.quader(MAT.rot, [12.2, 0.35, 0.7], [0, 10.3, 0], gruppe);
    for (const x of [-4.2, 4.2]) this.quader(MAT.stahl, [0.35, 5, 0.35], [x, 2, -0.1], gruppe);
    gruppe.position.set(HX + 2, -0.4, -HZ - 11);
    gruppe.rotation.y = -0.5;
    this.gruppe.add(gruppe);
    return t;
  }

  private fahne(material: THREE.Material, breite: number, hoehe: number, teile: number) {
    const geometrie = new THREE.PlaneGeometry(breite, hoehe, teile, 3).translate(breite / 2, 0, 0);
    this.fahnen.push({
      geometrie,
      basis: (geometrie.attributes.position.array as Float32Array).slice(),
      versatz: this.fahnen.length * 1.3,
      laenge: breite,
    });
    const mesh = new THREE.Mesh(geometrie, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Weißes Tuch mit dem Vereinslogo, für Fahnen und Vereinsheim. */
  private logotuch() {
    const t = textur(512, 512, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 512, 512);
    });
    const bild = new Image();
    bild.onload = () => {
      const breite = (440 * bild.width) / bild.height;
      (t.image as HTMLCanvasElement).getContext('2d')!.drawImage(bild, 256 - breite / 2, 36, breite, 440);
      t.needsUpdate = true;
    };
    bild.src = '/logo.webp';
    return t;
  }

  private fahnenmast(x: number, z: number) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 12, 8), MAT.weiss);
    mast.position.set(x, 5.6, z + 8);
    mast.castShadow = true;
    const stoff = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: 0.8,
      map: this.logo,
    });
    const tuch = this.fahne(stoff, 3.4, 3.4, 14);
    tuch.position.set(x + 0.08, 9.7, z + 8);
    this.gruppe.add(mast, tuch);
  }

  private eckfahnen() {
    const stoff = new THREE.MeshStandardMaterial({ color: ROT, side: THREE.DoubleSide });
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        this.quader(MAT.weiss, [0.06, 1.7, 0.06], [x * (HX + 0.05), 0.7, z * (HZ + 0.05)]);
        const tuch = this.fahne(stoff, 0.6, 0.4, 5);
        tuch.position.set(x * (HX + 0.05), 1.35, z * (HZ + 0.05));
        this.gruppe.add(tuch);
      }
    }
  }

  private umgebung() {
    // Vereinsheim
    const heim = new THREE.Group();
    heim.position.set(-HX - 4, -0.5, -HZ - 25);
    this.quader(MAT.weiss, [20, 4, 9], [0, 2, 0], heim);
    const dach = new THREE.Mesh(
      new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-5.4, 0), new THREE.Vector2(5.4, 0), new THREE.Vector2(0, 3.2)]), {
        depth: 21.4,
        bevelEnabled: false,
      }),
      matt('#8d4b3b'),
    );
    dach.rotation.y = Math.PI / 2;
    dach.position.set(-10.7, 4, 0);
    dach.castShadow = true;
    heim.add(dach);
    for (let i = 0; i < 5; i++) this.quader(MAT.dunkel, [2, 1.5, 0.1], [-7.4 + i * 3.7, 2.1, 4.5], heim, false);
    const schild = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshStandardMaterial({ map: this.logo, roughness: 0.8 }));
    schild.position.set(8.6, 2.1, 4.55);
    heim.add(schild);
    this.gruppe.add(heim);

    // Bäume, nach vorne offen damit die Sicht frei bleibt
    const rnd = zufall(1923);
    const orte: [number, number, number][] = [];
    while (orte.length < 190) {
      const winkel = rnd() * Math.PI * 2;
      const weite = 1 + rnd() ** 1.6 * 1.9;
      const x = Math.cos(winkel) * 92 * weite;
      const z = Math.sin(winkel) * 70 * weite;
      if (z > 62 || (x < -35 && x > -78 && z < -45 && z > -72)) continue;
      orte.push([x, z, 0.75 + rnd() * 0.75]);
    }
    const krone = new THREE.IcosahedronGeometry(3.3, 1);
    const kp = krone.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < kp.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(kp, i);
      v.multiplyScalar(0.9 + 0.2 * Math.abs(Math.sin(v.x * 3.1 + v.y * 5.3 + v.z * 4.7)));
      kp.setXYZ(i, v.x, v.y * 1.15, v.z);
    }
    krone.computeVertexNormals();
    const kronen = new THREE.InstancedMesh(krone, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), orte.length);
    const staemme = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.4, 4, 6), MAT.holz, orte.length);
    const toene = ['#5c8449', '#6b9150', '#4f7743', '#7a9b55'].map((f) => new THREE.Color(f));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    orte.forEach(([x, z, s], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6);
      kronen.setMatrixAt(i, m.compose(new THREE.Vector3(x, 5.4 * s, z), q, new THREE.Vector3(s, s, s)));
      kronen.setColorAt(i, toene[Math.floor(rnd() * toene.length)]);
      staemme.setMatrixAt(i, m.compose(new THREE.Vector3(x, 1.6 * s, z), q, new THREE.Vector3(s, s, s)));
    });
    kronen.castShadow = staemme.castShadow = true;
    this.gruppe.add(kronen, staemme);

    // Hügel am Horizont
    for (let i = 0; i < 14; i++) {
      const winkel = Math.PI + (i / 13) * Math.PI + (rnd() - 0.5) * 0.2;
      const weite = 330 + rnd() * 160;
      const huegel = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 12), MAT.wiese);
      huegel.scale.set(110 + rnd() * 80, 20 + rnd() * 26, 80);
      huegel.position.set(Math.cos(winkel) * weite, -5, Math.sin(winkel) * weite);
      huegel.rotation.y = -winkel + Math.PI / 2;
      this.gruppe.add(huegel);
    }
  }
}

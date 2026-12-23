// A cena do Oráculo (three.js): o anel de barras, os feixes de ligação, a árvore em 3D em que a altura é o tempo, e a passagem
// de um para o outro. Vem de design/teia/oraculo.js. O que não é pixel (grupos, ângulos, alturas, ligações) está em oraculo-modelo.ts.
// O painel, a legenda e os botões são React (telas/Oraculo.tsx); aqui moram o canvas, os rótulos sobre ele e a dica, que seguem o
// mouse e a câmera quadro a quadro. Só textContent: nenhum HTML é montado como texto.
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ESTADOS, HUE, type Estado } from '@contrato/base';
import { plural, tt } from '@/i18n';
import {
  GAP_FR, K_NOTA, K_PESSOA, K_PROJ, K_RAIZ, K_SUB, MAX_DEC, R1, R2, TAU, Y_T0, Y_T1, dataLonga, ehItem, grupoLigados, nomeGrupo, semente, somaEstados, unidadeDe,
  type Grupo, type Oraculo
} from './oraculo-modelo';
import { fitasDe } from './oraculo-fitas';

// anel (unidades do mundo)
const R_IN = 60, R_ARC = 95.5, ARC_W = 1.7, R_GRP = 92.6, R_LIN = 58.3, R_DEC = 55, R_LBL = 101, R_NL = 98.5;
const RB_GRUPO = 38, RB_FR = 17, BETA = 0.82, BETA_ARTE = 0.04;
const EL3 = 0.22, FOV = 38, DIM = 0.14, MORPH_S = 2.8, ABRE_S = 0.75, PAINEL_W = 380;
export const COR_ESTADO: Record<Estado, string> = { firme: '--firme', incerto: '--incerto', conflito: '--conflito', entregue: '--violeta' };

// ---------- cor: oklch para sRGB linear (o renderer converte na saída) ----------
type RGB = [number, number, number];
export function oklch(L: number, C: number, h: number): RGB {
  const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const c = (v: number): number => Math.min(1, Math.max(0, v));
  return [c(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), c(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), c(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
function lerVar(raiz: Element, nome: string): RGB {
  const m = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(getComputedStyle(raiz).getPropertyValue(nome));
  return m ? oklch(+(m[1] as string), +(m[2] as string), +(m[3] as string)) : [1, 1, 1];
}
function bezier(x1: number, y1: number, x2: number, y2: number): (u: number) => number {
  const fx = (t: number): number => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const fy = (t: number): number => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  return u => { let a = 0, b = 1; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (fx(m) < u) a = m; else b = m; } return fy((a + b) / 2); };
}

// ---------- shaders ----------
const VS_BARRA = `
  attribute float aF, aS, aH, aLuz; attribute vec3 aCor;
  uniform float uIni[NF], uExt[NF], uPasso[NF]; uniform float uTilt;
  varying vec3 vC; varying float vA, vX;
  void main() {
    int f = int(aF + .5);
    float a = uIni[f] + aS * uExt[f], larg = uPasso[f] * uExt[f] * .74;
    float r = ${R_IN.toFixed(1)} + position.x * aH * mix(1., .2, uTilt) * mix(1., 1.06, clamp(aLuz - 1., 0., 1.));
    float th = 1.5707963 - a - position.y * larg; // cunha: largura angular constante
    vec2 p = vec2(cos(th), sin(th)) * r;
    float al = -1.5707963 * uTilt;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, p.y * cos(al), p.y * sin(al), 1.);
    vC = aCor; vA = min(aLuz, 1.6) * mix(1., .5, uTilt); vX = position.x;
  }`;
const FS_BARRA = `
  uniform float uClaro; varying vec3 vC; varying float vA, vX;
  void main() { gl_FragColor = vec4(vC * mix(.82 + .3 * vX, 1., uClaro), vA * mix(.92, 1., uClaro));
    #include <colorspace_fragment>
  }`;
const VS_ARCO = `
  attribute float aF, aS0, aS1, aR, aW, aLuz; attribute vec3 aCor;
  uniform float uIni[NF], uExt[NF]; uniform float uTilt;
  varying vec3 vC; varying float vA, vY;
  void main() {
    int f = int(aF + .5);
    float a = uIni[f] + mix(aS0, aS1, position.x) * uExt[f], th = 1.5707963 - a;
    vec2 p = vec2(cos(th), sin(th)) * (aR + position.y * aW);
    float al = -1.5707963 * uTilt;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, p.y * cos(al), p.y * sin(al), 1.);
    vC = aCor; vA = min(aLuz, 1.6); vY = position.y;
  }`;
const FS_ARCO = `
  varying vec3 vC; varying float vA, vY;
  void main() { gl_FragColor = vec4(vC, min(vA, 1.) * (1. - smoothstep(.3, .5, abs(vY)) * .6));
    #include <colorspace_fragment>
  }`;
// pontos: em 2D presos ao anel por (frente, s, raio); em 3D na árvore. A subida passa pelo chão, pelo tronco até a altura da data e sai pelo galho.
const VS_PONTO = `
  attribute float aF, aS, aR2, aDel, aT2, aT3, aA2, aEst, aLuz; attribute vec3 aP3, aCor;
  uniform float uIni[NF], uExt[NF]; uniform float uTilt, uLift, uTime, uCint, uEsc, uMin, uMax;
  varying vec3 vC; varying float vA;
  void main() {
    int f = int(aF + .5);
    float a = uIni[f] + aS * uExt[f], th = 1.5707963 - a, al = -1.5707963 * uTilt;
    vec2 q = vec2(cos(th), sin(th)) * aR2;
    vec3 p0 = vec3(q.x, q.y * cos(al), q.y * sin(al)), p;
    float t = clamp((uLift - aDel * .5) / .5, 0., 1.);
    vec3 base = vec3(0., 1.5, 0.), alto = vec3(0., aP3.y, 0.);
    if (t <= 0.) p = p0;
    else if (t < .3) { float e = t / .3; e = e * e * (3. - 2. * e); p = mix(p0, base, e); }
    else if (t < .62) { float e = (t - .3) / .32, y = mix(1.5, aP3.y, e), ph = fract(aS * 97.31 + aR2 * .173) * 6.2831853 + y * .12, rr = 1.2 + 2.6 * fract(aS * 53.7); p = vec3(cos(ph) * rr, y, sin(ph) * rr); }
    else { float e = (t - .62) / .38; e = 1. - (1. - e) * (1. - e); vec3 c = vec3(aP3.x * .4, aP3.y + 5., aP3.z * .4); float u = 1. - e; p = u * u * alto + 2. * u * e * c + e * e * aP3; }
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    float dist = max(-mv.z, 1e-3), voo = smoothstep(0., .22, t), tronco = t > .26 && t < .64 ? 1. : 0.;
    gl_PointSize = clamp(mix(aT2, aT3, t) * mix(1., .65, tronco) * mix(1., 1.35, clamp(aLuz - 1., 0., 1.)) * uEsc / dist, uMin, uMax);
    gl_Position = projectionMatrix * mv;
    float pisca = 1.;
    if (aEst > .5 && aEst < 1.5) pisca = mix(1., .6 + .4 * sin(uTime * 1.3 + aDel * 37.), uCint);
    else if (aEst > 1.5 && aEst < 2.5) pisca = mix(1., .55 + .45 * sin(uTime * 3.4 + aDel * 23.), uCint);
    vC = aCor; vA = mix(aA2, 1., voo) * min(aLuz, 1.6) * pisca * mix(1., .3, tronco); // no tronco são centenas juntas: mais fracas
  }`;
const FS_PONTO = `
  uniform float uClaro; varying vec3 vC; varying float vA;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    if (d > 1. || vA < .003) discard;
    float nucleo = smoothstep(.34, 0., d), halo = exp(-d * d * 5.) * mix(.5, .35, uClaro);
    gl_FragColor = vec4(mix(vC, vec3(1.), nucleo * mix(.3, 0., uClaro)), min((nucleo + halo) * vA, 1.));
    #include <colorspace_fragment>
  }`;
const VS_LINHA = `
  attribute vec3 cor; attribute float alfa, luz, dist, trac, ao;
  uniform float uVis, uGrow; varying vec3 vC; varying float vA, vD, vT, vG;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    float a = luz <= 1. ? alfa * luz : mix(alfa, trac > .5 ? .55 : .9, min(luz - 1., 1.));
    vC = cor; vA = a * uVis; vD = dist; vT = trac; vG = ao - uGrow;
  }`;
const FS_LINHA = `
  uniform float uPer; varying vec3 vC; varying float vA, vD, vT, vG;
  void main() {
    if (vG > 0. || vA < .002) discard;
    if (vT > .5 && fract(vD / uPer) > .5) discard;
    gl_FragColor = vec4(vC, vA);
    #include <colorspace_fragment>
  }`;
// fitas entre frentes: cor chapada, mais leve no meio, e sem somar luz
const VS_FITA = `
  attribute vec3 cor; attribute float alfa, luz; uniform float uVis; varying vec3 vC; varying float vA;
  void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); vC = cor; vA = min(alfa * luz, .92) * uVis; }`;
const FS_FITA = `
  varying vec3 vC; varying float vA;
  void main() { if (vA < .002) discard; gl_FragColor = vec4(vC, vA);
    #include <colorspace_fragment>
  }`;
const VS_TRONCO = `
  attribute vec4 aSem; uniform float uTime, uVis, uEsc, uMin, uMax, uMov; uniform vec3 uCor; varying vec3 vC; varying float vA;
  void main() {
    float y = fract(aSem.x + uTime * .03 * uMov) * ${Y_T1.toFixed(1)}, k = y / ${Y_T1.toFixed(1)};
    float rr = aSem.y * (3. - 1.6 * k) + (1. - smoothstep(0., .1, k)) * aSem.w * 18.;
    float ph = aSem.z * 6.2831853 + y * .08;
    vec4 mv = modelViewMatrix * vec4(cos(ph) * rr, y, sin(ph) * rr, 1.);
    gl_PointSize = clamp(1.1 * uEsc / max(-mv.z, 1.), uMin, uMax);
    gl_Position = projectionMatrix * mv;
    vC = uCor; vA = uVis * .5 * smoothstep(0., .05, k) * (1. - smoothstep(.9, 1., k)) * (.5 + .5 * aSem.w);
  }`;
// seiva: sobe pelos galhos e raminhos, que são verticais
const VS_SEIVA = `
  attribute vec3 aA, aB, cor; attribute float aOff;
  uniform float uTime, uVis, uEsc, uMin, uMax, uMov; varying vec3 vC; varying float vA;
  void main() {
    float s = fract(aOff + uTime * .06 * uMov);
    vec4 mv = modelViewMatrix * vec4(mix(aA, aB, s), 1.);
    gl_PointSize = clamp(1.4 * uEsc / max(-mv.z, 1.), uMin, uMax);
    gl_Position = projectionMatrix * mv;
    vC = cor; vA = uVis * .8 * sin(3.1415926 * s);
  }`;
const VS_CEU = `
  attribute float aT, aA; uniform float uEsc, uMin, uMax; varying vec3 vC; varying float vA; uniform vec3 uCor;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = clamp(aT * uEsc / max(-mv.z, 1.), uMin, 3.); gl_Position = projectionMatrix * mv; vC = uCor; vA = aA; }`;
const FS_SUAVE = `
  varying vec3 vC; varying float vA;
  void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(vC, exp(-d * d * 3.5) * vA);
    #include <colorspace_fragment>
  }`;

type Uni = Record<string, T.IUniform>;
// Nada soma luz: onde muita coisa se cruza, somar virava um clarão branco no escuro.
const material = (vs: string, fs: string, uniforms: Uni, nf: number): T.ShaderMaterial =>
  new T.ShaderMaterial({ vertexShader: '#define NF ' + nf + '\n' + vs, fragmentShader: fs, uniforms, transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide, blending: T.NormalBlending });
function quadInstanciado(n: number): T.InstancedBufferGeometry {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
  return g;
}
const ia = (g: T.BufferGeometry, nome: string, arr: Float32Array, k: number, din = false): T.InstancedBufferAttribute => { const a = new T.InstancedBufferAttribute(arr, k); if (din) a.setUsage(T.DynamicDrawUsage); g.setAttribute(nome, a); return a; };
const ba = (g: T.BufferGeometry, nome: string, arr: Float32Array, k: number, din = false): T.BufferAttribute => { const a = new T.BufferAttribute(arr, k); if (din) a.setUsage(T.DynamicDrawUsage); g.setAttribute(nome, a); return a; };
const cl = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

// Um rótulo sobre o canvas: o botão e o que já foi escrito nele, para não mexer no DOM sem necessidade.
interface Rot { el: HTMLButtonElement; op: string; tr: string; x: number; i: number; cls: string; w: number; h: number }

export interface EstadoCena {
  modo: 0 | 1; nivel: 'base' | 'frente' | 'grupo' | 'nota'; grupoAberto: number; notaSel: number;
  painel: boolean; lado: 0 | 1; girar: boolean; estreita: boolean; trocando: boolean;
}
export interface OpcoesCena {
  // Um tema claro desenha com mistura normal e cores mais escuras; o escuro soma luz.
  claro: boolean; reduz: boolean;
  aoMudar: (e: EstadoCena) => void;
  // Os elementos da interface sobre a cena que os rótulos devem desviar (título, botões, legenda).
  reservas: () => (Element | null)[];
}
export interface Cena {
  destruir: () => void;
  trocarModo: (m: 0 | 1) => void;
  visaoGeral: () => void; voltar: () => void; fecharNota: () => void;
  abrirFrente: (f: number) => void; abrirGrupo: (gi: number) => void; abrirNota: (i: number) => void;
  alternarGiro: () => void; medir: () => void; legenda: (aberta: boolean) => void;
}

export function criarCena(o: Oraculo, raiz: HTMLElement, opc: OpcoesCena): Cena {
  const T3 = tt().oraculo;
  const { claro, reduz } = opc;
  const { ents, n, kind, casa, desc, frentes, fDe, nItens, unidades, porFrenteItens, grupos, sItem, grupoDoItem, grupoDaEnt, util, ini0, ext0, grauT, altura, dT0, dT1, yDe, galho, p3, lig, ligsDe } = o;
  const NF = frentes.length, NL = lig.length;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rnd = semente(7141961);
  const gauss = (): number => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rnd()); };
  const item = (i: number): boolean => ehItem(o, i);
  const porDia = (a: number, b: number): number => o.dia[a]! - o.dia[b]! || a - b;
  const hueDe = (i: number): number => HUE[ents[i]!.cor];
  const dispose: (() => void)[] = [];
  const escuta = <K extends keyof HTMLElementEventMap>(alvo: EventTarget, tipo: K | string, fn: (e: never) => void, opcoes?: AddEventListenerOptions): void => { alvo.addEventListener(tipo, fn as EventListener, opcoes); dispose.push(() => alvo.removeEventListener(tipo, fn as EventListener, opcoes)); };
  let morta = false;

  const passo = new Float32Array(NF); for (let f = 0; f < NF; f++) passo[f] = 1 / unidades[f]!;
  const ini = Float32Array.from(ini0), ext = Float32Array.from(ext0);
  const iniDe = new Float32Array(NF), extDe = new Float32Array(NF), iniPara = Float32Array.from(ini0), extPara = Float32Array.from(ext0);
  const angItem = (i: number): number => ini[fDe[i]!]! + sItem[i]! * ext[fDe[i]!]!;
  const angGrupo = (g: Grupo, I?: Float32Array, E?: Float32Array): number => (I ?? ini)[g.f]! + (g.s0 + g.s1) / 2 * (E ?? ext)[g.f]!;
  const xy = (a: number, r: number): [number, number] => [r * Math.sin(a), r * Math.cos(a)]; // 2D: x à direita, y para cima

  // ---- cores: lidas dos tokens. No papel branco a escala se inverte: o que no escuro acende, no claro fica mais denso; o que recua, clareia ----
  const Lc = (L: number): number => (claro ? cl(1.34 - L, 0.44, 0.8) : L);
  const cTexto2 = lerVar(raiz, '--texto-2'), cViol = lerVar(raiz, '--violeta');
  const cEst: RGB[] = ESTADOS.map(e => lerVar(raiz, COR_ESTADO[e]));
  const corFrente = (f: number, L: number, C: number): RGB => oklch(Lc(L), C, hueDe(frentes[f]!));
  const corItem = new Float32Array(n * 3);
  for (let f = 0; f < NF; f++) {
    const its = porFrenteItens[f]!.slice().sort(porDia);
    its.forEach((i, k) => { const t = its.length > 1 ? k / (its.length - 1) : 1; corItem.set(corFrente(f, 0.6 + 0.26 * t, 0.1 + 0.04 * t), i * 3); });
  }

  // O renderer primeiro: sem WebGL ele lança, e nada do DOM abaixo chegou a existir.
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr); renderer.setClearAlpha(0);
  // ---- DOM da cena ----
  const cena = document.createElement('div'); cena.className = 'or-cena';
  const rotulosEl = document.createElement('div'); rotulosEl.className = 'or-rotulos';
  const regua = document.createElement('div'); regua.className = 'or-regua';
  const numeros = document.createElement('div'); numeros.className = 'or-numeros';
  const dica = document.createElement('div'); dica.className = 'gr-dica or-dica'; dica.hidden = true;
  raiz.prepend(cena, rotulosEl, regua, numeros);
  raiz.append(dica);
  dispose.push(() => { cena.remove(); rotulosEl.remove(); regua.remove(); numeros.remove(); dica.remove(); });
  const nProj = grupos.filter(g => g.proj).length, nNotas = [...Array(n).keys()].filter(i => kind[i] === K_NOTA).length;
  { const b = document.createElement('b'); b.textContent = plural(nNotas, T3.notas) + ' · ' + plural(nProj, T3.projetos); numeros.append(b); }

  // ---- renderer e câmera ----
  cena.append(renderer.domElement);
  const canvas = renderer.domElement, scene = new T.Scene();
  const camera = new T.PerspectiveCamera(FOV, 1, 1, 4000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.07; controls.rotateSpeed = 0.55; controls.zoomSpeed = 0.9; controls.autoRotateSpeed = 0.35; controls.screenSpacePanning = true;
  let W = raiz.clientWidth || 1000, H = raiz.clientHeight || 700, D2 = 400, D3 = 400;
  const tanM = Math.tan(FOV * Math.PI / 360);
  const ppuEm = (d: number): number => (H / 2) / (d * tanM);
  function enquadrar(): void {
    // o anel até os rótulos cabe na altura; dos lados sobra espaço para o texto dos rótulos
    const ppu2 = Math.max(0.4, Math.min((H / 2 - 84) / (R_LBL + 6), (W / 2 - 170) / R_LBL));
    D2 = (H / 2) / (ppu2 * tanM);
    // a copa fica abaixo do título e dos botões
    const ppu3 = Math.max(0.5, Math.min((H / 2 - 60) / 114, (W / 2 - (W > 1000 ? 150 : 30)) / 108));
    D3 = (H / 2) / (ppu3 * tanM);
  }
  enquadrar();
  const ALVO3 = new T.Vector3(0, (Y_T0 + Y_T1) / 2 - 2, 0);
  camera.position.set(0, 0, D2); controls.target.set(0, 0, 0); controls.update();

  // ---- uniforms comuns ----
  const ligado = (v: number): number => (reduz ? 0 : v);
  const uni = {
    uIni: { value: ini }, uExt: { value: ext }, uPasso: { value: passo }, uTilt: { value: 0 }, uLift: { value: 0 }, uTime: { value: 0 },
    uCint: { value: ligado(1) }, uEsc: { value: 1 }, uMin: { value: 1.2 * dpr }, uMax: { value: 28 * dpr }, uMov: { value: ligado(1) }, uClaro: { value: claro ? 1 : 0 }
  };
  const escala = (): void => { uni.uEsc.value = H * dpr / (2 * tanM); };
  const geoms: T.BufferGeometry[] = [], mats: T.Material[] = [];
  const mat = (vs: string, fs: string, u: Uni): T.ShaderMaterial => { const m = material(vs, fs, u, NF); mats.push(m); return m; };
  const geo = <G extends T.BufferGeometry>(g: G): G => { geoms.push(g); return g; };

  // ---- barras: uma por nota ou pessoa ----
  const itens: number[] = []; for (let i = 0; i < n; i++) if (item(i) && fDe[i]! >= 0) itens.push(i);
  const NB = itens.length;
  const gB = geo(quadInstanciado(NB)), bF = new Float32Array(NB), bS = new Float32Array(NB), bH = new Float32Array(NB), bCor = new Float32Array(NB * 3), bLuz = new Float32Array(NB).fill(1);
  itens.forEach((i, k) => { bF[k] = fDe[i]!; bS[k] = sItem[i]!; bH[k] = altura(i); bCor.set(corItem.subarray(i * 3, i * 3 + 3), k * 3); });
  ia(gB, 'aF', bF, 1); ia(gB, 'aS', bS, 1); ia(gB, 'aH', bH, 1); ia(gB, 'aCor', bCor, 3); const atBLuz = ia(gB, 'aLuz', bLuz, 1, true);
  const barras = new T.Mesh(gB, mat(VS_BARRA, FS_BARRA, uni)); barras.frustumCulled = false; barras.renderOrder = 2;

  // ---- arcos: a frente por fora, cada grupo logo por dentro, a linha de base no pé das barras ----
  const arcos: [number, number, number, number, number, RGB, number][] = []; // [f, s0, s1, r, w, cor, grupo]
  for (let f = 0; f < NF; f++) {
    const c = corFrente(f, 0.8, 0.13), cb = corFrente(f, 0.55, 0.06), k = 72;
    for (let j = 0; j < k; j++) arcos.push([f, j / k, (j + 1) / k, R_ARC, ARC_W, c, -1], [f, j / k, (j + 1) / k, R_LIN, 0.32, cb, -1]);
  }
  for (const g of grupos) {
    if (g.ent < 0 && g.itens.length === 0) continue;
    const k = Math.max(2, Math.ceil((g.s1 - g.s0) * 72)), c = corFrente(g.f, 0.7, 0.09);
    for (let j = 0; j < k; j++) arcos.push([g.f, g.s0 + (g.s1 - g.s0) * j / k, g.s0 + (g.s1 - g.s0) * (j + 1) / k, R_GRP, 0.7, c, g.gi]);
  }
  const NA = arcos.length, gA = geo(quadInstanciado(NA)), aF = new Float32Array(NA), aS0 = new Float32Array(NA), aS1 = new Float32Array(NA), aR = new Float32Array(NA), aW = new Float32Array(NA), aCorA = new Float32Array(NA * 3), aLuzA = new Float32Array(NA).fill(1), aGrp = new Int32Array(NA);
  arcos.forEach((a, k) => { aF[k] = a[0]; aS0[k] = a[1]; aS1[k] = a[2] + (a[6] < 0 ? 0.002 : 0); aR[k] = a[3]; aW[k] = a[4]; aCorA.set(a[5], k * 3); aGrp[k] = a[6]; if (a[6] >= 0) aLuzA[k] = 0.55; });
  ia(gA, 'aF', aF, 1); ia(gA, 'aS0', aS0, 1); ia(gA, 'aS1', aS1, 1); ia(gA, 'aR', aR, 1); ia(gA, 'aW', aW, 1); ia(gA, 'aCor', aCorA, 3); const atALuz = ia(gA, 'aLuz', aLuzA, 1, true);
  const arcoMesh = new T.Mesh(gA, mat(VS_ARCO, FS_ARCO, uni)); arcoMesh.frustumCulled = false; arcoMesh.renderOrder = 1;

  // ---- pontos: itens, grupos, frentes e decisões ----
  const P = { f: [] as number[], s: [] as number[], r2: [] as number[], p3: [] as number[], del: [] as number[], t2: [] as number[], t3: [] as number[], a2: [] as number[], est: [] as number[], cor: [] as number[], dono: [] as number[] };
  const pontoDe = new Int32Array(n).fill(-1);
  const delDe = (a: number): number => (((a % TAU) + TAU) % TAU) / TAU * 0.72 + rnd() * 0.28; // sobem em espiral, na ordem do relógio
  const add = (dono: number, f: number, s: number, r2: number, pos: ArrayLike<number>, t2: number, t3: number, a2: number, est: number, cor: ArrayLike<number>): number => {
    P.f.push(f); P.s.push(s); P.r2.push(r2); P.p3.push(pos[0]!, pos[1]!, pos[2]!); P.del.push(delDe(ini0[f]! + s * ext0[f]!)); P.t2.push(t2); P.t3.push(t3); P.a2.push(a2); P.est.push(est); P.cor.push(cor[0]!, cor[1]!, cor[2]!); P.dono.push(dono);
    return P.f.length - 1;
  };
  for (const i of itens) pontoDe[i] = add(i, fDe[i]!, sItem[i]!, R_IN + altura(i), p3.subarray(i * 3, i * 3 + 3), 0.6, kind[i] === K_PESSOA ? 1.4 : 1.0 + Math.sqrt(grauT[i]!) * 0.2, 0, -1, corItem.subarray(i * 3, i * 3 + 3));
  for (const g of grupos) if (g.ent >= 0) pontoDe[g.ent] = add(g.ent, g.f, (g.s0 + g.s1) / 2, R_ARC, p3.subarray(g.ent * 3, g.ent * 3 + 3), 1, 2.8 + Math.sqrt(g.itens.length) * 0.26, 0, -1, corFrente(g.f, 0.88, 0.1));
  frentes.forEach((r, f) => { pontoDe[r] = add(r, f, 0.5, R_ARC, p3.subarray(r * 3, r * 3 + 3), 1, 3.8, 0, -1, corFrente(f, 0.9, 0.11)); });
  // As decisões: em 2D uma fileira por dentro do anel, no vão do projeto; em 3D em volta do raminho. O app guarda o estado de cada
  // decisão mas não a data, então elas se espalham pela altura do projeto (o protótipo as põe na data, quando há).
  const decisoes = (g: Grupo): number[] => {
    const lst = (ents[g.ent]?.decisoes ?? []).map(([e]) => ESTADOS.indexOf(e)).filter(x => x >= 0);
    if (lst.length <= MAX_DEC) return lst;
    return Array.from({ length: MAX_DEC }, (_, k) => lst[Math.floor((k + 0.5) * lst.length / MAX_DEC)]!);
  };
  for (const g of grupos) {
    if (!g.proj) continue;
    const lst = decisoes(g); if (!lst.length) continue;
    const larg = (g.s1 - g.s0) * ext0[g.f]! * R_DEC, porFila = Math.max(1, Math.floor(larg / 1.35)), r2 = semente(4441 + g.ent * 17);
    lst.forEach((c, k) => {
      const fila = Math.floor(k / porFila), naFila = Math.min(porFila, lst.length - fila * porFila), j = k % porFila;
      const s = g.s0 + (g.s1 - g.s0) * (naFila === 1 ? 0.5 : (j + 0.5) / naFila);
      const ang = r2() * TAU, rr = g.rj + 1.4 + r2() * 0.8, y = g.y0 + (g.y1 - g.y0) * r2();
      add(g.ent, g.f, s, R_DEC - fila * 1.4, [g.x + Math.cos(ang) * rr, y, g.z + Math.sin(ang) * rr], 1.6, 1.5, 1, c, cEst[c]!);
    });
  }
  const NP = P.f.length, gP = geo(new T.BufferGeometry()), pLuz = new Float32Array(NP).fill(1);
  ba(gP, 'position', new Float32Array(NP * 3), 3);
  ba(gP, 'aF', new Float32Array(P.f), 1); ba(gP, 'aS', new Float32Array(P.s), 1); ba(gP, 'aR2', new Float32Array(P.r2), 1);
  ba(gP, 'aP3', new Float32Array(P.p3), 3); ba(gP, 'aDel', new Float32Array(P.del), 1); ba(gP, 'aT2', new Float32Array(P.t2), 1); ba(gP, 'aT3', new Float32Array(P.t3), 1);
  ba(gP, 'aA2', new Float32Array(P.a2), 1); ba(gP, 'aEst', new Float32Array(P.est), 1); ba(gP, 'aCor', new Float32Array(P.cor), 3);
  const atPLuz = ba(gP, 'aLuz', pLuz, 1, true);
  const pontos = new T.Points(gP, mat(VS_PONTO, FS_PONTO, uni)); pontos.frustumCulled = false; pontos.renderOrder = 4;
  const donoP = Int32Array.from(P.dono), p3P = Float32Array.from(P.p3), estP = Float32Array.from(P.est);

  // ---- feixes 2D: links e citações pela hierarquia (item, grupo, frente, centro) ----
  const SUB = 3;
  const vIni2 = new Int32Array(NL), nSeg2 = new Int32Array(NL); let nV2 = 0;
  for (let l = 0; l < NL; l++) { nSeg2[l] = (lig[l]!.caminho.length + 1) * SUB; vIni2[l] = nV2; nV2 += nSeg2[l]! * 2; }
  const gL2 = geo(new T.BufferGeometry()), l2Pos = new Float32Array(nV2 * 3), l2Cor = new Float32Array(nV2 * 3), l2Alfa = new Float32Array(nV2), l2Luz = new Float32Array(nV2).fill(1), l2Dist = new Float32Array(nV2), l2Trac = new Float32Array(nV2);
  const corLig = (f: number): RGB => { const c = corFrente(f, 0.74, 0.1), k = claro ? 0.12 : 0.3, m = (x: 0 | 1 | 2): number => c[x] * (1 - k) + cTexto2[x] * k; return [m(0), m(1), m(2)]; };
  // Em repouso, entre frentes quem aparece são as fitas; os fios de uma nota só acendem quando ela está em foco.
  // Dentro da frente os fios ficam, bem leves quando são muitos.
  const leve = Math.max(0.3, Math.min(1, Math.sqrt(48 / Math.max(NL, 1))));
  const repouso = (l: number): number => (lig[l]!.cruza ? 0 : 1);
  for (let l = 0; l < NL; l++) {
    const { a, b, trac, alfa, cruza } = lig[l]!, ca = corLig(fDe[a]!), cb = corLig(fDe[b]!), S = nSeg2[l]!;
    for (let s = 0; s < S; s++) for (let e = 0; e < 2; e++) {
      const v = vIni2[l]! + s * 2 + e, t = (s + e) / S;
      l2Cor[v * 3] = ca[0] + (cb[0] - ca[0]) * t; l2Cor[v * 3 + 1] = ca[1] + (cb[1] - ca[1]) * t; l2Cor[v * 3 + 2] = ca[2] + (cb[2] - ca[2]) * t;
      l2Alfa[v] = alfa * (cruza ? 1 : leve) * (claro ? 2 : 1); l2Trac[v] = trac; l2Luz[v] = repouso(l);
    }
  }
  const atL2Pos = ba(gL2, 'position', l2Pos, 3, true); ba(gL2, 'cor', l2Cor, 3); ba(gL2, 'alfa', l2Alfa, 1); const atL2Luz = ba(gL2, 'luz', l2Luz, 1, true);
  const atL2Dist = ba(gL2, 'dist', l2Dist, 1, true); ba(gL2, 'trac', l2Trac, 1); ba(gL2, 'ao', new Float32Array(nV2), 1);
  const uniL2 = { uVis: { value: 1 }, uGrow: { value: 1 }, uPer: { value: 1.6 } };
  const feixes = new T.LineSegments(gL2, mat(VS_LINHA, FS_LINHA, uniL2)); feixes.frustumCulled = false; feixes.renderOrder = 0.5;
  const anel = new T.Group(); anel.add(feixes);

  // ---- fitas entre frentes (oraculo-fitas.ts): F_T passos ao longo, F_E na largura ----
  const F_T = 40, F_E = 6, F_V = (F_T + 1) * (F_E + 1);
  const fitas = fitasDe(lig, fDe, ext0), NFt = fitas.length, pesoMax = fitas[0]?.peso ?? 1;
  const gF = geo(new T.BufferGeometry()), fPos = new Float32Array(NFt * F_V * 3), fCor = new Float32Array(NFt * F_V * 3), fAlfa = new Float32Array(NFt * F_V), fLuz = new Float32Array(NFt * F_V).fill(1), fIdx: number[] = [];
  fitas.forEach((ft, k) => {
    const ca = corFrente(ft.a, claro ? 0.68 : 0.66, 0.115), cb = corFrente(ft.b, claro ? 0.68 : 0.66, 0.115), forca = 0.62 + 0.38 * Math.sqrt(ft.peso / pesoMax);
    for (let i = 0; i <= F_T; i++) for (let e = 0; e <= F_E; e++) {
      const v = k * F_V + i * (F_E + 1) + e, t = i / F_T, m = t * t * (3 - 2 * t);
      for (let c = 0; c < 3; c++) fCor[v * 3 + c] = ca[c as 0]! + (cb[c as 0]! - ca[c as 0]!) * m;
      fAlfa[v] = (claro ? 0.4 : 0.46) * forca * (1 - 0.55 * Math.sin(Math.PI * t));
      if (i < F_T && e < F_E) { const n1 = v + F_E + 1; fIdx.push(v, n1, v + 1, v + 1, n1, n1 + 1); }
    }
  });
  gF.setIndex(fIdx);
  const atFPos = ba(gF, 'position', fPos, 3, true); ba(gF, 'cor', fCor, 3); ba(gF, 'alfa', fAlfa, 1); const atFLuz = ba(gF, 'luz', fLuz, 1, true);
  const fitasMesh = new T.Mesh(gF, mat(VS_FITA, FS_FITA, { uVis: uniL2.uVis })); fitasMesh.frustumCulled = false; fitasMesh.renderOrder = 0; anel.add(fitasMesh);
  function refazerFitas(): void {
    fitas.forEach((ft, k) => {
      for (let e = 0; e <= F_E; e++) {
        // a borda de um lado encontra a borda oposta do outro, para a fita não torcer
        const w = e / F_E, A = xy(ini[ft.a]! + (ft.a0 + (ft.a1 - ft.a0) * w) * ext[ft.a]!, R_LIN - 1), Bp = xy(ini[ft.b]! + (ft.b1 + (ft.b0 - ft.b1) * w) * ext[ft.b]!, R_LIN - 1);
        const cx = (A[0] + Bp[0]) * 0.16, cy = (A[1] + Bp[1]) * 0.16; // vizinhas fazem um arco raso; opostas cruzam o meio
        for (let i = 0; i <= F_T; i++) {
          const v = (k * F_V + i * (F_E + 1) + e) * 3, t = i / F_T, q = 1 - t;
          fPos[v] = q * q * A[0] + 2 * q * t * cx + t * t * Bp[0]; fPos[v + 1] = q * q * A[1] + 2 * q * t * cy + t * t * Bp[1];
        }
      }
    });
    atFPos.needsUpdate = true;
  }
  const betaL = new Float32Array(NL).fill(BETA), betaAlvo = new Float32Array(NL).fill(BETA);
  const ctl = new Float32Array(16 * 2), pad = new Float32Array(20 * 2);
  function ponto2(no: [number, number], ponta: boolean): [number, number] {
    const [t, i] = no;
    if (t === 3) return [0, 0];
    if (t === 0) return xy(angItem(i), R_LIN - 0.5);
    if (t === 1) return xy(angGrupo(grupos[i]!), ponta ? R_LIN - 0.5 : RB_GRUPO);
    return xy(ini[i]! + ext[i]! / 2, ponta ? R_LIN - 0.5 : RB_FR);
  }
  // a B-spline de cada feixe; beta perto de zero deixa a ligação reta (a "arte" da nota escolhida)
  function refazerFeixe(l: number): void {
    const c = lig[l]!.caminho, k = c.length, beta = betaL[l]!;
    for (let j = 0; j < k; j++) { const p = ponto2(c[j]!, j === 0 || j === k - 1); ctl[j * 2] = p[0]; ctl[j * 2 + 1] = p[1]; }
    const x0 = ctl[0]!, y0 = ctl[1]!, x1 = ctl[(k - 1) * 2]!, y1 = ctl[(k - 1) * 2 + 1]!;
    for (let j = 0; j < k; j++) { const t = j / (k - 1); ctl[j * 2] = beta * ctl[j * 2]! + (1 - beta) * (x0 + (x1 - x0) * t); ctl[j * 2 + 1] = beta * ctl[j * 2 + 1]! + (1 - beta) * (y0 + (y1 - y0) * t); }
    const np = k + 4; pad[0] = pad[2] = x0; pad[1] = pad[3] = y0;
    for (let j = 0; j < k; j++) { pad[(j + 2) * 2] = ctl[j * 2]!; pad[(j + 2) * 2 + 1] = ctl[j * 2 + 1]!; }
    pad[(np - 2) * 2] = pad[(np - 1) * 2] = x1; pad[(np - 2) * 2 + 1] = pad[(np - 1) * 2 + 1] = y1;
    let v = vIni2[l]!, px = x0, py = y0, acum = 0;
    for (let sgm = 0; sgm < np - 3; sgm++) for (let st = 1; st <= SUB; st++) {
      const t = st / SUB, t2 = t * t, t3 = t2 * t, b0 = (1 - t) ** 3 / 6, b1 = (3 * t3 - 6 * t2 + 4) / 6, b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, b3 = t3 / 6;
      const q = sgm * 2, x = b0 * pad[q]! + b1 * pad[q + 2]! + b2 * pad[q + 4]! + b3 * pad[q + 6]!, y = b0 * pad[q + 1]! + b1 * pad[q + 3]! + b2 * pad[q + 5]! + b3 * pad[q + 7]!;
      const d = Math.hypot(x - px, y - py);
      l2Pos[v * 3] = px; l2Pos[v * 3 + 1] = py; l2Pos[v * 3 + 2] = 0; l2Dist[v] = acum; v++;
      acum += d; l2Pos[v * 3] = x; l2Pos[v * 3 + 1] = y; l2Pos[v * 3 + 2] = 0; l2Dist[v] = acum; v++;
      px = x; py = y;
    }
  }
  function refazerFeixes(): void { refazerFitas(); for (let l = 0; l < NL; l++) refazerFeixe(l); atL2Pos.needsUpdate = true; atL2Dist.needsUpdate = true; }
  refazerFeixes();

  // ---- árvore: galhos, raminhos, ligações 3D, anéis do tempo, tronco, seiva ----
  const L3 = { pos: [] as number[], cor: [] as number[], alfa: [] as number[], dist: [] as number[], trac: [] as number[], ao: [] as number[] };
  type V3 = [number, number, number];
  const quad = (a: V3, c: V3, b: V3, t: number): V3 => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], u * u * a[2] + 2 * u * t * c[2] + t * t * b[2]]; };
  function curva3(a: V3, c: V3 | null, b: V3, S: number, cor0: RGB, cor1: RGB, alfa: number, trac: number, ao0: number, ao1: number): void {
    let prev = a, acum = 0;
    for (let s = 1; s <= S; s++) {
      const t = s / S, p: V3 = c ? quad(a, c, b, t) : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], d = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
      for (const [q2, tt2, dd] of [[prev, (s - 1) / S, acum], [p, t, acum + d]] as [V3, number, number][]) {
        L3.pos.push(q2[0], q2[1], q2[2]); L3.cor.push(cor0[0] + (cor1[0] - cor0[0]) * tt2, cor0[1] + (cor1[1] - cor0[1]) * tt2, cor0[2] + (cor1[2] - cor0[2]) * tt2);
        L3.alfa.push(alfa); L3.dist.push(dd); L3.trac.push(trac); L3.ao.push(ao0 + (ao1 - ao0) * tt2);
      }
      acum += d; prev = p;
    }
  }
  const hastes: [V3, V3, RGB][] = []; // [base, topo, cor] para a seiva
  frentes.forEach((_r, f) => {
    const G = galho[f]!, c = corFrente(f, 0.76, 0.12), ct = corFrente(f, 0.6, 0.05), B0: V3 = [G.dx * R1, G.y0, G.dz * R1], B1: V3 = [G.dx * R1, G.y1 + 3, G.dz * R1];
    curva3([0, G.y0, 0], [G.dx * R1 * 0.45, G.y0 + 4, G.dz * R1 * 0.45], B0, 10, ct, c, 0.55, 0, 0, 0.3);
    if (B1[1] - B0[1] > 0.5) { curva3(B0, null, B1, 6, c, c, 0.5, 0, 0.3, 0.55); hastes.push([B0, B1, c]); }
    for (const g of grupos) if (g.f === f && !g.noGalho) {
      const cg = corFrente(f, 0.84, 0.1), L0: V3 = [G.dx * R1, g.y0, G.dz * R1], S0: V3 = [g.x, g.y0, g.z], S1: V3 = [g.x, g.y1 + 2.5, g.z];
      curva3(L0, [G.dx * R1 + (g.x - G.dx * R1) * 0.4, g.y0 + 3, G.dz * R1 + (g.z - G.dz * R1) * 0.4], S0, 10, c, cg, 0.3, 0, 0.55, 0.75);
      if (S1[1] - S0[1] > 0.5) { curva3(S0, null, S1, 6, cg, cg, 0.42, 0, 0.75, 1); hastes.push([S0, S1, cg]); }
    }
  });
  const p3de = (e: number): V3 => { const k = pontoDe[e]!; if (k >= 0) return [p3P[k * 3]!, p3P[k * 3 + 1]!, p3P[k * 3 + 2]!]; const G = galho[fDe[e]!]!; return [G.dx * R1, G.y1, G.dz * R1]; };
  const vIni3 = new Int32Array(NL), nV3 = new Int32Array(NL);
  for (let l = 0; l < NL; l++) {
    const { a, b, trac, cruza } = lig[l]!, A = p3de(a), Bp = p3de(b);
    vIni3[l] = L3.pos.length / 3;
    if (cruza && !trac) { const d = Math.hypot(A[0] - Bp[0], A[2] - Bp[2]), mid: V3 = [(A[0] + Bp[0]) / 2, Math.max(A[1], Bp[1]) + 6 + d * 0.15, (A[2] + Bp[2]) / 2]; curva3(A, mid, Bp, 18, corFrente(fDe[a]!, 0.82, 0.13), corFrente(fDe[b]!, 0.82, 0.13), 0.28, 0, 0.6, 1); }
    else curva3(A, null, Bp, 1, corLig(fDe[a]!), corLig(fDe[b]!), trac ? 0 : 0.05, trac, 0.7, 1);
    nV3[l] = L3.pos.length / 3 - vIni3[l]!;
  }
  // o tempo em 3D: um anel tracejado em cada marca da régua
  const marcas: { d: number; rot: string }[] = [];
  {
    const a0 = new Date(dT0 * 864e5), a1 = new Date(dT1 * 864e5), meses = (a1.getUTCFullYear() - a0.getUTCFullYear()) * 12 + a1.getUTCMonth() - a0.getUTCMonth();
    const passoM = meses <= 8 ? 1 : meses <= 15 ? 3 : meses <= 30 ? 6 : 12;
    for (let y = a0.getUTCFullYear(), mm = a0.getUTCMonth() + 1; ; mm++) {
      if (mm > 11) { mm = 0; y++; }
      const d = Date.UTC(y, mm, 1) / 864e5; if (d > dT1) break;
      if (mm % passoM === 0) marcas.push({ d, rot: (T3.meses[mm] ?? '') + ' ' + y });
    }
  }
  const cAnel: RGB = cViol;
  for (const mk of marcas) { const y = yDe(mk.d), r = R2 + 16; for (let k = 0; k < 96; k++) { const a0 = k / 96 * TAU, a1 = (k + 1) / 96 * TAU; curva3([Math.sin(a0) * r, y, -Math.cos(a0) * r], null, [Math.sin(a1) * r, y, -Math.cos(a1) * r], 1, cAnel, cAnel, 0.1, 1, 0.2, 0.2); } }
  const NV3 = L3.pos.length / 3, gL3 = geo(new T.BufferGeometry()), l3Luz = new Float32Array(NV3).fill(1);
  ba(gL3, 'position', new Float32Array(L3.pos), 3); ba(gL3, 'cor', new Float32Array(L3.cor), 3); ba(gL3, 'alfa', new Float32Array(L3.alfa), 1);
  const atL3Luz = ba(gL3, 'luz', l3Luz, 1, true); ba(gL3, 'dist', new Float32Array(L3.dist), 1); ba(gL3, 'trac', new Float32Array(L3.trac), 1); ba(gL3, 'ao', new Float32Array(L3.ao), 1);
  const uniL3 = { uVis: { value: 0 }, uGrow: { value: 0 }, uPer: { value: 1.4 } };
  const arvore = new T.LineSegments(gL3, mat(VS_LINHA, FS_LINHA, uniL3)); arvore.frustumCulled = false; arvore.renderOrder = 0;

  const NT = 700, gT = geo(new T.BufferGeometry()), tSem = new Float32Array(NT * 4);
  for (let k = 0; k < NT; k++) { tSem[k * 4] = rnd(); tSem[k * 4 + 1] = rnd() ** 1.5; tSem[k * 4 + 2] = rnd(); tSem[k * 4 + 3] = rnd() < 0.18 ? rnd() : 0; }
  ba(gT, 'position', new Float32Array(NT * 3), 3); ba(gT, 'aSem', tSem, 4);
  const uniT = { uTime: uni.uTime, uVis: { value: 0 }, uEsc: uni.uEsc, uMin: uni.uMin, uMax: uni.uMax, uMov: uni.uMov, uCor: { value: new T.Vector3(...cTexto2.map((v, k) => v * 0.6 + cViol[k]! * 0.4) as RGB) } };
  const tronco = new T.Points(gT, mat(VS_TRONCO, FS_SUAVE, uniT)); tronco.frustumCulled = false;

  const porHaste = hastes.map(([a, b]) => Math.max(2, Math.round((b[1] - a[1]) / 9)));
  const NSV = porHaste.reduce((a, b) => a + b, 0), gS = geo(new T.BufferGeometry()), svA = new Float32Array(NSV * 3), svB = new Float32Array(NSV * 3), svC = new Float32Array(NSV * 3), svO = new Float32Array(NSV);
  { let k = 0; hastes.forEach(([a, b, c], h) => { for (let j = 0; j < porHaste[h]!; j++, k++) { svA.set(a, k * 3); svB.set(b, k * 3); svC.set(c, k * 3); svO[k] = (j + rnd() * 0.7) / porHaste[h]!; } }); }
  ba(gS, 'position', new Float32Array(NSV * 3), 3); ba(gS, 'aA', svA, 3); ba(gS, 'aB', svB, 3); ba(gS, 'cor', svC, 3); ba(gS, 'aOff', svO, 1);
  const uniS = { uTime: uni.uTime, uVis: { value: 0 }, uEsc: uni.uEsc, uMin: uni.uMin, uMax: uni.uMax, uMov: uni.uMov };
  const seiva = new T.Points(gS, mat(VS_SEIVA, FS_SUAVE, uniS)); seiva.frustumCulled = false;

  // céu: poucas estrelas longe, para o 3D ter fundo (no tema claro não há céu)
  const NC = claro ? 0 : 1400, gC = geo(new T.BufferGeometry()), cPos = new Float32Array(NC * 3), cT = new Float32Array(NC), cA = new Float32Array(NC);
  for (let k = 0; k < NC; k++) { const x = gauss(), y = gauss(), z = gauss(), l = Math.hypot(x, y, z) || 1, r = 900 + rnd() * 900; cPos.set([x / l * r, y / l * r * 0.7 + 70, z / l * r], k * 3); cT[k] = 1.4 + rnd() * 2.2; cA[k] = 0.15 + rnd() ** 3 * 0.55; }
  ba(gC, 'position', cPos, 3); ba(gC, 'aT', cT, 1); ba(gC, 'aA', cA, 1);
  const ceu = new T.Points(gC, mat(VS_CEU, FS_SUAVE, { uEsc: uni.uEsc, uMin: uni.uMin, uMax: uni.uMax, uCor: { value: new T.Vector3(...cTexto2) } })); ceu.frustumCulled = false;

  scene.add(ceu, anel, arcoMesh, barras, arvore, tronco, seiva, pontos);

  // ---- estado: modo, passagem, níveis (frente aberta, grupo aberto, nota), foco ----
  // foco e hover: índice de entidade (>= 0) ou grupo codificado como -(gi + 2)
  const G_ = (gi: number): number => -(gi + 2), ehG = (x: number): boolean => x <= -2, gDe = (x: number): number => -x - 2;
  let modo: 0 | 1 = 0, u = 0, uAlvo = 0;
  let setor = -1, abre = 1, grupoAberto = -1, notaSel = -1, painelLado: 0 | 1 = 1, painelAberto = false, legendaAberta = false;
  let hover = -1, foco = -1, animando = false, girar = !reduz, interagindo = false, timerGiro = 0;
  const alvoE = new Float32Array(n).fill(1), luzE = new Float32Array(n).fill(1), lit = new Uint8Array(n);
  const alvoLg = new Float32Array(NL).fill(1), luzLg = new Float32Array(NL).fill(1);
  // o anel tem a sua própria luz por fio (em repouso o que cruza frentes some), e cada fita a dela
  const alvoL2 = Float32Array.from(lig, (_, l) => repouso(l)), luzL2 = Float32Array.from(alvoL2);
  const alvoF = new Float32Array(NFt).fill(1), luzF = new Float32Array(NFt).fill(1);
  const alvoG = new Float32Array(grupos.length).fill(0.55), luzG = new Float32Array(grupos.length).fill(0.55);
  const ease = bezier(0.2, 0, 0, 1), easeIO = (t: number): number => t * t * (3 - 2 * t);
  const selAtual = (): number => notaSel >= 0 ? notaSel : grupoAberto >= 0 ? G_(grupoAberto) : setor >= 0 ? frentes[setor]! : -1;
  const estreita = (): boolean => W <= 900, folhaH = (): number => Math.min(H * 0.56, 520) + 12;

  let ultimo = '';
  function avisar(): void {
    const nivel = notaSel >= 0 ? 'nota' : grupoAberto >= 0 ? 'grupo' : setor >= 0 ? 'frente' : 'base';
    const e: EstadoCena = { modo, nivel, grupoAberto, notaSel, painel: painelAberto, lado: painelLado, girar, estreita: estreita(), trocando: u !== uAlvo };
    // Com um projeto aberto nada da cena aparece acima da fileira de botões: o CSS apaga o canvas ali (.or-raiz[data-projeto]).
    if (grupoAberto >= 0 && modo === 0) { raiz.dataset['projeto'] = ''; raiz.style.setProperty('--or-topo', Math.round(topoY) + 'px'); } else delete raiz.dataset['projeto'];
    const s = JSON.stringify(e);
    if (s !== ultimo) { ultimo = s; opc.aoMudar(e); }
  }

  function recalcular(): void {
    const f = hover !== -1 ? hover : selAtual();
    if (f === foco) return;
    foco = f; animando = true; lit.fill(0);
    betaAlvo.fill(BETA);
    if (foco === -1) { alvoE.fill(1); alvoLg.fill(1); alvoG.fill(0.55); alvoF.fill(1); for (let l = 0; l < NL; l++) alvoL2[l] = repouso(l); return; }
    const fr = ehG(foco) ? grupos[gDe(foco)]!.f : fDe[foco]!, naFrente = !ehG(foco) && kind[foco] === K_RAIZ;
    // numa frente as fitas dela acendem; numa nota ou projeto elas recuam e quem fala são os fios
    fitas.forEach((ft, k) => { alvoF[k] = !naFrente ? 0.16 : ft.a === fr || ft.b === fr ? 1.7 : 0.14; });
    const dim = setor >= 0 || grupoAberto >= 0 ? 0.3 : DIM; // com uma frente aberta o resto fica de contexto, não some
    alvoE.fill(dim); alvoG.fill(0.3);
    const marca = (x: number, v: number): void => { lit[x] = 1; alvoE[x] = Math.max(alvoE[x] === dim ? 0 : alvoE[x]!, v); };
    const subirCasas = (x: number): void => { let c = casa[x]!, g = 0; while (c >= 0 && g++ < 20) { marca(c, 1); c = casa[c]!; } };
    if (ehG(foco)) {
      const g = grupos[gDe(foco)]!;
      for (const i of g.itens) marca(i, 1.25);
      if (g.ent >= 0) { marca(g.ent, 1.5); subirCasas(g.ent); } else marca(frentes[g.f]!, 1);
      alvoG[g.gi] = 1.6;
      const dentro = new Uint8Array(n); for (const i of g.itens) dentro[i] = 1; if (g.ent >= 0) dentro[g.ent] = 1;
      for (let l = 0; l < NL; l++) {
        const a = lig[l]!.a, b = lig[l]!.b, da = dentro[a]!, db = dentro[b]!;
        alvoLg[l] = da && db ? 0.9 : da || db ? 1.9 : DIM * 0.6;
        if (da !== db) { const out = da ? b : a; marca(out, 0.85); const go = grupoDoItem[out]! >= 0 ? grupoDoItem[out]! : grupoDaEnt.get(out); if (go !== undefined && go >= 0) alvoG[go] = Math.max(alvoG[go]!, 0.9); }
      }
      alvoL2.set(alvoLg);
      return;
    }
    marca(foco, 1.5); subirCasas(foco);
    const cont = !item(foco);
    if (cont) for (const d of desc(foco)) marca(d, 1); else { for (const v of o.viz[foco]!) marca(v, 1.1); for (const v of o.cit[foco]!) marca(v, 1); }
    if (!cont && grupoDoItem[foco]! >= 0) alvoG[grupoDoItem[foco]!] = 1;
    if (cont && grupoDaEnt.has(foco)) alvoG[grupoDaEnt.get(foco)!] = 1.6;
    if (cont && kind[foco] === K_RAIZ) for (const g of grupos) if (g.f === fDe[foco]) alvoG[g.gi] = 0.9;
    for (let l = 0; l < NL; l++) {
      const a = lig[l]!.a, b = lig[l]!.b;
      alvoLg[l] = (a === foco || b === foco) ? 2 : (lit[a] && lit[b]) ? (cont ? 1 : 0.5) : DIM * 0.6;
      alvoL2[l] = naFrente && lig[l]!.cruza ? 0 : alvoLg[l]!;
    }
    // a nota sob o mouse ou escolhida estica as suas ligações em linha reta
    if (!cont) for (const l of ligsDe[foco]!) betaAlvo[l] = BETA_ARTE;
  }
  const tAcende = parseFloat(getComputedStyle(raiz).getPropertyValue('--t-acende')) / 1000 || 0.12;
  function transicoes(dt: number): void {
    if (!animando) return;
    let mudou = false, mudouForma = false; const sobe = dt / tAcende, desce = dt / 0.18, dobra = dt / 0.5;
    const passo1 = (arr: Float32Array, alvo: Float32Array, k: number): boolean => { const d = alvo[k]! - arr[k]!; if (d === 0) return false; const s = d > 0 ? sobe : desce; arr[k] = Math.abs(d) <= s ? alvo[k]! : arr[k]! + Math.sign(d) * s; return true; };
    for (let i = 0; i < n; i++) if (passo1(luzE, alvoE, i)) mudou = true;
    for (let g = 0; g < grupos.length; g++) if (passo1(luzG, alvoG, g)) mudou = true;
    for (let l = 0; l < NL; l++) {
      if (passo1(luzLg, alvoLg, l)) {
        mudou = true; const v = luzLg[l]!;
        for (let k = vIni3[l]!, e = k + nV3[l]!; k < e; k++) l3Luz[k] = v;
      }
      if (passo1(luzL2, alvoL2, l)) { mudou = true; const v = luzL2[l]!; for (let k = vIni2[l]!, e = k + nSeg2[l]! * 2; k < e; k++) l2Luz[k] = v; }
      const db = betaAlvo[l]! - betaL[l]!;
      if (db !== 0) { betaL[l] = Math.abs(db) <= dobra ? betaAlvo[l]! : betaL[l]! + Math.sign(db) * dobra; if (abre >= 1) refazerFeixe(l); mudou = mudouForma = true; }
    }
    for (let k = 0; k < NFt; k++) if (passo1(luzF, alvoF, k)) { mudou = true; atFLuz.needsUpdate = true; fLuz.fill(luzF[k]!, k * F_V, (k + 1) * F_V); }
    for (let k = 0; k < NB; k++) bLuz[k] = luzE[itens[k]!]!;
    for (let k = 0; k < NP; k++) pLuz[k] = luzE[donoP[k]!]!;
    const fFoco = foco === -1 ? -1 : ehG(foco) ? grupos[gDe(foco)]!.f : fDe[foco]!;
    for (let k = 0; k < NA; k++) aLuzA[k] = aGrp[k]! >= 0 ? luzG[aGrp[k]!]! : fFoco < 0 || aF[k] === fFoco ? 1 : 0.35;
    atBLuz.needsUpdate = atPLuz.needsUpdate = atL2Luz.needsUpdate = atL3Luz.needsUpdate = atALuz.needsUpdate = true;
    if (mudouForma) { atL2Pos.needsUpdate = true; atL2Dist.needsUpdate = true; }
    if (!mudou) animando = false;
  }

  // setor aberto: a frente escolhida passa a ~42% do anel e as outras encolhem, com o meio dela parado
  function layoutSetor(f: number, iOut: Float32Array, eOut: Float32Array): void {
    if (f < 0) { iOut.set(ini0); eOut.set(ext0); return; }
    const alvo = Math.max(Math.min(util * 0.62, ext0[f]! * 1.35), util * 0.42), resto = (util - alvo) / Math.max(util - ext0[f]!, 1e-6);
    let a = 0; for (let k = 0; k < NF; k++) { eOut[k] = k === f ? alvo : ext0[k]! * resto; iOut[k] = a + GAP_FR / 2; a += eOut[k]! + GAP_FR; }
    const desl = (ini0[f]! + ext0[f]! / 2) - (iOut[f]! + eOut[f]! / 2);
    for (let k = 0; k < NF; k++) iOut[k] = iOut[k]! + desl;
  }
  function abrirSetor(f: number): void {
    if (f === setor && abre >= 1) return;
    iniDe.set(ini); extDe.set(ext); setor = f; layoutSetor(f, iniPara, extPara); abre = reduz ? 1 : 0;
    if (reduz) aplicarAbre(1);
  }
  function aplicarAbre(t: number): void {
    const e = ease(t);
    for (let k = 0; k < NF; k++) { ini[k] = iniDe[k]! + (iniPara[k]! - iniDe[k]!) * e; ext[k] = extDe[k]! + (extPara[k]! - extDe[k]!) * e; }
    refazerFeixes();
  }

  // ---- voo da câmera ----
  const voo = { ativo: false, t: 0, dur: 1.1, c0: new T.Vector3(), c1: new T.Vector3(), p0: new T.Vector3(), p1: new T.Vector3() };
  function voar(alvo: T.Vector3, pos: T.Vector3, dur?: number): void {
    voo.c0.copy(controls.target); voo.p0.copy(camera.position); voo.c1.copy(alvo); voo.p1.copy(pos); voo.t = 0; voo.dur = dur || 1.1; voo.ativo = true;
    if (reduz) passoVoo(0, true);
  }
  function passoVoo(dt: number, fim: boolean): void {
    voo.t += dt; const k = fim ? 1 : Math.min(voo.t / voo.dur, 1), e = ease(k);
    controls.target.lerpVectors(voo.c0, voo.c1, e); camera.position.lerpVectors(voo.p0, voo.p1, e);
    if (k >= 1) { voo.ativo = false; controls.update(); }
  }
  // o centro da área livre da tela: com o painel aberto, a metade oposta a ele
  const livreX = (): number => painelAberto && !estreita() ? (painelLado === 1 ? (W - PAINEL_W - 40) / 2 : (PAINEL_W + 40 + W) / 2) : W / 2;
  // A área da tela que o grupo aberto pode usar: abaixo da fileira de botões, do lado oposto ao painel, com uma margem.
  function areaLivre(): { x0: number; y0: number; x1: number; y1: number } {
    const m = 32, y0 = Math.max(64, topoY + 24);
    if (estreita()) return { x0: 16, y0, x1: W - 16, y1: H - folhaH() - 8 };
    return painelLado === 1 ? { x0: m, y0, x1: W - PAINEL_W - 20 - m, y1: H - m } : { x0: 20 + PAINEL_W + m, y0, x1: W - m, y1: H - m };
  }
  // Enquadra o arco do grupo, e os nomes das notas no raio quando as barras têm espaço para eles, na área livre.
  function poseGrupo(g: Grupo): [T.Vector3, T.Vector3] {
    const f = g.f, passoA = extPara[f]! / unidades[f]!, livre = areaLivre();
    const a0 = iniPara[f]! + g.s0 * extPara[f]! - passoA, a1 = iniPara[f]! + g.s1 * extPara[f]! + passoA; // meia barra de folga de cada lado
    // A caixa vai do pé das decisões até o arco da frente: tudo o que o grupo desenha (as pontas das barras ficam entre os dois).
    const caixa = (rFora: number): [number, number, number, number] => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const r of [R_DEC - 6, R_ARC + ARC_W, rFora]) {
        if (!r) continue;
        for (let k = 0; k <= 32; k++) { const [x, y] = xy(a0 + (a1 - a0) * k / 32, r); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      return [x0, y0, x1, y1];
    };
    const ajusta = (c: [number, number, number, number]): number => Math.min((livre.x1 - livre.x0) / Math.max(c[2] - c[0], 1), (livre.y1 - livre.y0) / Math.max(c[3] - c[1], 1));
    const sem = ajusta(caixa(0));
    // Nunca mais perto que o zoom de projeto do protótipo (0,34 de D2). Os nomes das notas do grupo só entram se, nesse limite,
    // as barras já têm 12,5 px entre si; senão não aparece nome nenhum.
    const ppuMax = ppuEm(D2 * 0.34), minimo = 12.5 / (passoA * R_NL) * 1.02;
    const maior = Math.min(150, Math.max(...g.itens.map(i => larguraTxt(ents[i]!.titulo, 11.5)), 0));
    let p = sem, rotulos = false;
    if (maior > 0 && ppuMax >= minimo) {
      let q = sem;
      for (let k = 0; k < 5; k++) q = ajusta(caixa(R_NL + maior / q));
      q = Math.min(q, ppuMax);
      if (q >= minimo) { p = q; rotulos = true; }
    }
    const d = cl((H / 2) / (p * tanM), D2 * 0.34, D2 * 1.1), ppu = ppuEm(d);
    if (rotulos && ppu < minimo) rotulos = false;
    const c = caixa(rotulos ? R_NL + maior / ppu : 0), cx = (c[0] + c[2]) / 2, cy = (c[1] + c[3]) / 2;
    const tx = cx - ((livre.x0 + livre.x1) / 2 - W / 2) / ppu, ty = cy - (H / 2 - (livre.y0 + livre.y1) / 2) / ppu;
    return [new T.Vector3(tx, ty, 0), new T.Vector3(tx, ty, d)];
  }
  function pose2D(): [T.Vector3, T.Vector3] {
    if (grupoAberto >= 0) return poseGrupo(grupos[grupoAberto]!);
    if (setor < 0) return [new T.Vector3(0, 0, 0), new T.Vector3(0, 0, D2)];
    const [x, y] = xy(iniPara[setor]! + extPara[setor]! / 2, R_IN * 0.3);
    return [new T.Vector3(x, y, 0), new T.Vector3(x, y, D2 * 0.84)];
  }
  function voar3D(lista: number[], comPainel: boolean): void {
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (const x of lista) { const p = p3de(x); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
    const c = new T.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), r = Math.max(Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, 12);
    const dir = camera.position.clone().sub(controls.target).normalize();
    const d = Math.max(r / Math.sin(Math.atan(tanM * Math.min(1, (comPainel ? W - PAINEL_W : W) / H))) * 1.15, 40);
    const dirteita = new T.Vector3().crossVectors(dir.clone().negate(), new T.Vector3(0, 1, 0)).normalize();
    const alvo = c.clone().addScaledVector(dirteita, -((comPainel ? livreX() : W / 2) - W / 2) / ppuEm(d));
    voar(alvo, alvo.clone().addScaledVector(dir, d), 1.2);
  }

  // ---- navegação: frente, grupo, nota ----
  function abrirPainel(lado: 0 | 1): void { painelLado = lado; painelAberto = true; }
  function fecharPainel(): void { painelAberto = false; }
  function abrirFrente(f: number): void {
    if (u !== uAlvo || f < 0 || f >= NF) return;
    notaSel = -1; grupoAberto = -1; fecharPainel();
    if (modo === 1) { recalcular(); voar3D([frentes[f]!, ...desc(frentes[f]!)], false); avisar(); return; }
    abrirSetor(f); recalcular(); const [c, p] = pose2D(); voar(c, p); avisar();
  }
  function ladoDoGrupo(g: Grupo): 0 | 1 {
    if (modo === 1) { tela(g.x, (g.y0 + g.y1) / 2, g.z, sc); return sc[0]! > W / 2 ? 0 : 1; }
    return Math.sin(angGrupo(g, iniPara, extPara)) >= 0 ? 0 : 1; // grupo na direita do disco: painel na esquerda
  }
  function abrirGrupo(gi: number): void {
    if (u !== uAlvo) return;
    const g = grupos[gi]; if (!g) return;
    notaSel = -1;
    if (modo === 0 && setor !== g.f) abrirSetor(g.f);
    grupoAberto = gi; abrirPainel(ladoDoGrupo(g)); recalcular();
    if (modo === 0) { const [c, p] = pose2D(); voar(c, p, 1.0); } else voar3D(g.itens.length ? g.itens : [g.ent], true);
    avisar();
  }
  function abrirNota(i: number): void {
    if (u !== uAlvo || !item(i) || fDe[i]! < 0) return;
    const gi = grupoDoItem[i]!;
    if (gi >= 0 && grupoAberto !== gi) {
      const g = grupos[gi]!; if (modo === 0 && setor !== g.f) abrirSetor(g.f);
      grupoAberto = gi; abrirPainel(ladoDoGrupo(g));
      if (modo === 0) { const [c, p] = pose2D(); voar(c, p, 1.0); } else voar3D(g.itens, true);
    } else if (!painelAberto) abrirPainel(painelLado);
    notaSel = i; recalcular(); avisar();
  }
  function fecharNota(): void { if (notaSel < 0) return; notaSel = -1; recalcular(); avisar(); }
  function voltar(): void {
    if (u !== uAlvo) return;
    if (notaSel >= 0 && grupoAberto >= 0) { fecharNota(); return; }
    if (grupoAberto >= 0 || notaSel >= 0) {
      grupoAberto = -1; notaSel = -1; fecharPainel(); recalcular();
      if (modo === 0) { const [c, p] = pose2D(); voar(c, p); } else visaoGeral();
      avisar(); return;
    }
    visaoGeral();
  }
  function visaoGeral(): void {
    notaSel = -1; grupoAberto = -1; fecharPainel();
    if (modo === 0) { if (setor >= 0) abrirSetor(-1); recalcular(); const [c, p] = pose2D(); voar(c, p); }
    else { recalcular(); const dir = camera.position.clone().sub(controls.target).normalize(); dir.y = Math.sin(EL3); dir.normalize(); voar(ALVO3.clone(), ALVO3.clone().addScaledVector(dir, D3)); }
    avisar();
  }

  // ---- passagem 2D <-> 3D ----
  const cam = { de0: { c: new T.Vector3(), d: 1, az: 0, el: 0 }, para: { c: new T.Vector3(), az: 0, el: 0, d: 1 } };
  function trocarModo(alvo: 0 | 1): void {
    if (alvo === uAlvo) return;
    voo.ativo = false; hover = -1; notaSel = -1; grupoAberto = -1; fecharPainel(); recalcular(); mostrarDica(-1);
    const off = camera.position.clone().sub(controls.target), d = off.length();
    cam.de0 = { c: controls.target.clone(), d, az: Math.atan2(off.x, off.z), el: Math.asin(cl(off.y / d, -1, 1)) };
    if (alvo === 1) { cam.para.c.copy(ALVO3); cam.para.d = D3; cam.para.az = cam.de0.az + (reduz ? 0 : 0.5); cam.para.el = EL3; if (setor >= 0) abrirSetor(-1); }
    else { cam.para.c.set(0, 0, 0); cam.para.d = D2; cam.para.az = Math.round(cam.de0.az / TAU) * TAU; cam.para.el = 0; }
    modo = alvo; uAlvo = alvo; controls.enabled = false;
    if (reduz) { u = alvo; poseCam(1); controls.enabled = true; controls.update(); } // sem movimento: vai direto ao fim
    atualizaModo(); avisar();
  }
  function aplicarU(): number {
    const v = u;
    const tilt = easeIO(cl(v / 0.42, 0, 1)), lift = cl((v - 0.2) / 0.72, 0, 1), cresce = ease(cl((v - 0.64) / 0.36, 0, 1));
    ceu.visible = v > 0.02; // no anel as estrelas pareciam sujeira na tela
    uni.uTilt.value = tilt; uni.uLift.value = lift;
    uniL2.uVis.value = 1 - cl(v / 0.3, 0, 1);
    uniL3.uVis.value = cl((v - 0.6) / 0.2, 0, 1); uniL3.uGrow.value = cresce;
    uniT.uVis.value = cl((v - 0.35) / 0.4, 0, 1); uniS.uVis.value = cresce;
    anel.rotation.x = -Math.PI / 2 * tilt;
    return v;
  }
  function camMorph(): void { poseCam(uAlvo === 1 ? easeIO(cl(u / 0.62, 0, 1)) : easeIO(cl((1 - u) / 0.62, 0, 1))); }
  function poseCam(k: number): void {
    // a câmera vai junto: do plano de frente (2D) para a vista de lado, um pouco acima (3D)
    const A = cam.de0, Bp = cam.para;
    const c = A.c.clone().lerp(Bp.c, k), d = A.d + (Bp.d - A.d) * k, az = A.az + (Bp.az - A.az) * k, elv = A.el + (Bp.el - A.el) * k;
    controls.target.copy(c); camera.position.set(c.x + d * Math.cos(elv) * Math.sin(az), c.y + d * Math.sin(elv), c.z + d * Math.cos(elv) * Math.cos(az));
    camera.lookAt(c);
  }
  function atualizaModo(): void {
    if (uAlvo === 0) { controls.enableRotate = false; controls.mouseButtons.LEFT = T.MOUSE.PAN; controls.minDistance = D2 * 0.12; controls.maxDistance = D2 * 1.6; }
    else { controls.enableRotate = true; controls.mouseButtons.LEFT = T.MOUSE.ROTATE; controls.minDistance = 14; controls.maxDistance = D3 * 2.4; }
  }

  // ---- giro (só na árvore) ----
  function atualizaGiro(): void { controls.autoRotate = uAlvo === 1 && girar && !voo.ativo && !interagindo && u === uAlvo && !painelAberto; }
  controls.addEventListener('start', () => { interagindo = true; voo.ativo = false; clearTimeout(timerGiro); });
  controls.addEventListener('end', () => { clearTimeout(timerGiro); timerGiro = window.setTimeout(() => { interagindo = false; }, 8000); });
  dispose.push(() => clearTimeout(timerGiro));

  // ---- ponteiro ----
  let mx = 0, my = 0, dentro = false, arrastando = false, down: { x: number; y: number; t: number } | null = null;
  const local = (e: { clientX: number; clientY: number }): [number, number] => { const r = raiz.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  escuta(canvas, 'pointermove', (e: PointerEvent) => { [mx, my] = local(e); dentro = true; if (dicaVisivel) moverDica(); });
  escuta(canvas, 'pointerleave', () => { dentro = false; });
  escuta(canvas, 'pointerdown', (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; arrastando = true; });
  escuta(window, 'pointerup', (e: PointerEvent) => {
    arrastando = false; if (!down) return;
    const d = Math.hypot(e.clientX - down.x, e.clientY - down.y), t = performance.now() - down.t; down = null;
    if (e.target !== canvas || d > 5 || t > 500) return;
    if (hover === -1) voltar(); else irPara(hover);
  });
  function irPara(x: number): void {
    if (x === -1) return;
    if (ehG(x)) abrirGrupo(gDe(x));
    else if (item(x)) abrirNota(x);
    else if (kind[x] === K_RAIZ) abrirFrente(fDe[x]!);
    else if (grupoDaEnt.has(x)) abrirGrupo(grupoDaEnt.get(x)!);
  }
  escuta(document, 'keydown', (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const alvo = e.target as HTMLElement | null;
    if (alvo?.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('[aria-modal="true"], dialog[open], .menu:not([hidden])')) return;
    if (e.key === 'Escape') {
      if (legendaAberta) return; // quem abriu a legenda a fecha (Oraculo.tsx)
      if (notaSel >= 0 || grupoAberto >= 0 || setor >= 0 || painelAberto) { e.preventDefault(); voltar(); }
    } else if (e.key === 'm' || e.key === 'M') trocarModo(uAlvo ? 0 : 1);
    else if (/^[1-9]$/.test(e.key) && frentes[+e.key - 1] !== undefined) abrirFrente(+e.key - 1);
  });

  // ---- acerto do ponteiro: em 2D pelo ângulo no plano do anel, em 3D pelo ponto mais perto na tela ----
  const ray = new T.Raycaster(), plano = new T.Plane(new T.Vector3(0, 0, 1), 0), ndc = new T.Vector2(), hit = new T.Vector3();
  const porFrente: number[][] = Array.from({ length: NF }, () => []);
  for (const i of itens) porFrente[fDe[i]!]!.push(i);
  for (const l of porFrente) l.sort((a, b) => sItem[a]! - sItem[b]!);
  const relogio = (x: number, y: number): number => { let a = Math.atan2(x, y); if (a < 0) a += TAU; return a; };
  function acerto2D(): number {
    ndc.set(mx / W * 2 - 1, -(my / H) * 2 + 1); ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plano, hit)) return -1;
    const r = Math.hypot(hit.x, hit.y), a = relogio(hit.x, hit.y);
    let f = -1, s = 0;
    for (let k = 0; k < NF; k++) { let d = a - ini[k]!; d = ((d % TAU) + TAU) % TAU; if (d <= ext[k]!) { f = k; s = d / ext[k]!; break; } }
    if (f < 0) return -1;
    const ppu = ppuEm(camera.position.distanceTo(controls.target));
    const grupoEm = (): Grupo | null => { for (const g of grupos) if (g.f === f && s >= g.s0 - 0.004 && s <= g.s1 + 0.004) return g; return null; };
    if (r > R_IN - 3 && r < R_ARC - 2.5) {
      const g = grupoEm(); if (!g) return -1;
      // nota a nota só com o grupo aberto, ou quando as barras já têm espaço para o dedo
      const passoPx = ext[f]! / unidades[f]! * r * ppu;
      if (grupoAberto === g.gi || (passoPx >= 11 && !(setor >= 0 && grupoAberto < 0))) {
        const l = porFrente[f]!; let lo = 0, hi = l.length - 1;
        while (lo < hi) { const md = (lo + hi) >> 1; if (sItem[l[md]!]! < s) lo = md + 1; else hi = md; }
        let best = -1, bd = 1e9; for (const k of [lo - 1, lo]) if (k >= 0 && k < l.length) { const dd = Math.abs(sItem[l[k]!]! - s); if (dd < bd) { bd = dd; best = l[k]!; } }
        if (best >= 0 && bd * ext[f]! * r * ppu < Math.max(4, passoPx * 0.6) && r < R_IN + Math.max(altura(best), 7) + 3) return best;
        return -1;
      }
      return G_(g.gi);
    }
    if (r >= R_ARC - 2.5 && r < R_LBL + 6) return frentes[f]!;
    if (r > R_DEC - 6 && r < R_IN - 0.5) { const g = grupoEm(); return g ? G_(g.gi) : -1; }
    return -1;
  }
  const vp = new T.Matrix4();
  const tela = (x: number, y: number, z: number, out: Float32Array): Float32Array => {
    const e = vp.elements, w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
    if (w <= 0) { out[2] = -1; return out; }
    out[0] = ((e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) / w * 0.5 + 0.5) * W; out[1] = (1 - ((e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) / w * 0.5 + 0.5)) * H; out[2] = w; return out;
  };
  const sc = new Float32Array(3);
  const bonus3: Record<number, number> = { [K_NOTA]: 0, 1: 2, [K_PROJ]: 8, [K_SUB]: 6, [K_RAIZ]: 10 };
  function acerto3D(): number {
    let melhor = -1, nota = 1e9;
    for (let k = 0; k < NP; k++) {
      if (estP[k]! >= 0) continue;
      const e = donoP[k]!;
      tela(p3P[k * 3]!, p3P[k * 3 + 1]!, p3P[k * 3 + 2]!, sc); if (sc[2]! <= 0) continue;
      const dx = sc[0]! - mx, dy = sc[1]! - my; if (dx > 16 || dx < -16 || dy > 16 || dy < -16) continue;
      const d = Math.hypot(dx, dy); if (d > 16) continue;
      const s = d - (bonus3[kind[e]!] ?? 0); if (s < nota) { nota = s; melhor = e; }
    }
    return melhor;
  }

  // ---- dica ----
  let dicaVisivel = false, dicaW = 0, dicaH = 0, dicaDe = -2;
  const tipoNome = (k: number): string => [T3.tipoNota, T3.tipoPessoa, T3.tipoProjeto, T3.tipoSubfrente, T3.tipoFrente][k] ?? '';
  const textoEstados = (lista: number[]): string => {
    const tot = somaEstados(o, lista); if (!tot) return '';
    const nd = ESTADOS.reduce((a, e) => a + tot[e], 0);
    return plural(nd, T3.decisoes) + ' (' + ESTADOS.filter(e => tot[e]).map(e => plural(tot[e], T3.estado[e])).join(', ') + ')';
  };
  const unidadeTxt = (f: number, nn: number): string => plural(nn, T3[unidadeDe(o, f)]);
  function mostrarDica(x: number): void {
    if (x === dicaDe) return;
    dicaDe = x;
    if (x === -1) { dica.hidden = true; dicaVisivel = false; return; }
    let nome: string, sub: string, cont: string;
    if (ehG(x)) {
      const g = grupos[gDe(x)]!, fora = grupoLigados(o, g), total = fora.reduce((a, c) => a + c.n, 0);
      nome = nomeGrupo(o, g); sub = [g.proj ? T3.tipoProjeto : g.ent >= 0 ? T3.tipoSubfrente : T3.semGrupo, ents[frentes[g.f]!]!.titulo].join(' · ');
      cont = [unidadeTxt(g.f, g.itens.length), total ? plural(total, T3.ligacoes) + T3.com + plural(fora.length, T3.outrosGrupos) : T3.semLigacaoGrupos, textoEstados([g.ent])].filter(Boolean).join(' · ');
    } else {
      const e = ents[x]!, k = kind[x]!; nome = e.titulo;
      sub = [tipoNome(k), fDe[x]! >= 0 && frentes[fDe[x]!] !== x ? ents[frentes[fDe[x]!]!]!.titulo : '', dataLonga(e.dia)].filter(Boolean).join(' · ');
      let nc = 0, na = 0; o.citTipo[x]!.forEach(t => { if (t) na++; else nc++; });
      const partes: string[] = [];
      if (!item(x)) partes.push(k === K_RAIZ ? unidadeTxt(fDe[x]!, nItens[fDe[x]!]!) : plural(o.nNotas[x]!, T3.notas));
      if (o.grau[x] || item(x)) partes.push(plural(o.grau[x]!, T3.links));
      if (nc || item(x)) partes.push(plural(nc, T3.citacoes));
      if (na) partes.push(plural(na, T3.atalhos));
      const ds = !item(x) ? textoEstados([x, ...desc(x)]) : ''; if (ds) partes.push(ds);
      cont = partes.join(' · ');
    }
    const b = document.createElement('b'), s1 = document.createElement('span'), s2 = document.createElement('span');
    b.textContent = nome; s1.textContent = sub; s2.className = 'cont'; s2.textContent = cont;
    dica.replaceChildren(b, s1, s2);
    dica.hidden = false; dicaVisivel = true; dicaW = dica.offsetWidth; dicaH = dica.offsetHeight;
    dica.style.animation = 'none'; void dica.offsetWidth; dica.style.animation = '';
    moverDica();
  }
  function moverDica(): void {
    let x = mx + 16, y = my + 16;
    // no anel a dica abre para fora do centro, para não tampar as fitas que ela explica
    if (uAlvo === 0) { proj2(0, 0, w2d); if (mx < w2d[0]!) x = mx - 16 - dicaW; if (my < w2d[1]!) y = my - 16 - dicaH; }
    if (x + dicaW > W - 8) x = Math.max(8, W - 8 - dicaW);
    if (y + dicaH > H - 8) y = my - 16 - dicaH;
    if (x < 8) x = 8;
    dica.style.transform = 'translate(' + Math.max(8, x) + 'px,' + Math.max(8, y) + 'px)';
  }

  // ---- rótulos: as frentes e os grupos (do modelo), e um punhado de notas que o quadro reaproveita ----
  let rotSob: Rot | null = null; // o botão de rótulo sob o mouse (ou com o foco)
  const rotulo = (cls: string, x: number): Rot => {
    const r: Rot = { el: document.createElement('button'), op: '', tr: '', x, i: -1, cls: '', w: 0, h: 0 };
    r.el.className = cls; r.el.type = 'button'; r.el.tabIndex = -1; r.el.style.pointerEvents = 'none';
    r.el.onclick = () => irPara(r.x);
    const entra = (px: number, py: number): void => { rotSob = r; mx = px; my = py; dentro = true; };
    r.el.addEventListener('pointerenter', e => { [mx, my] = local(e); rotSob = r; dentro = true; });
    r.el.addEventListener('pointermove', e => { [mx, my] = local(e); if (dicaVisivel) moverDica(); });
    r.el.addEventListener('pointerleave', () => { if (rotSob === r) rotSob = null; dentro = false; }); // o canvas liga de novo no próximo movimento
    r.el.addEventListener('focus', () => { const b = r.el.getBoundingClientRect(), c = raiz.getBoundingClientRect(); entra(b.left - c.left + b.width / 2, b.bottom - c.top); });
    r.el.addEventListener('blur', () => { if (rotSob === r) { rotSob = null; dentro = false; } });
    rotulosEl.append(r.el); return r;
  };
  const rotFr = frentes.map((r, f) => {
    const d = rotulo('or-fr', r), b = document.createElement('b'), s = document.createElement('span');
    b.textContent = ents[r]!.titulo; s.textContent = unidadeTxt(f, nItens[f]!); d.el.append(b, s); return d;
  });
  const rotGrp = grupos.map(g => { const d = rotulo('or-gr', G_(g.gi)); d.el.textContent = nomeGrupo(o, g); return d; });
  const POOL = 96, rotNota: Rot[] = []; for (let k = 0; k < POOL; k++) rotNota.push(rotulo('or-nl', -1));
  const marcasEl = marcas.map(mk => {
    const d = document.createElement('div'), i = document.createElement('i'), s = document.createElement('span');
    d.className = 'or-marca'; s.textContent = mk.rot; d.append(i, s); regua.append(d); return d;
  });
  const marcasTr: string[] = marcas.map(() => '');

  const op = (r: Rot, v: number): void => { const s = String(Math.round(v * 100) / 100); if (r.op !== s) { r.op = s; r.el.style.opacity = s; const on = v > 0.2; r.el.style.pointerEvents = on ? 'auto' : 'none'; r.el.tabIndex = on ? 0 : -1; } };
  const trans = (r: Rot, s: string): void => { if (r.tr !== s) { r.tr = s; r.el.style.transform = s; } };
  const opEl = (e: HTMLElement, v: number): void => { const s = String(Math.round(v * 100) / 100); if (e.dataset['op'] !== s) { e.dataset['op'] = s; e.style.opacity = s; } };
  let reserva: [number, number, number, number][] = [];
  let caixas: DOMRect[] = [], caixasSemTitulo: DOMRect[] = [], topoY = 50;
  function medir(): void {
    const c = raiz.getBoundingClientRect(), els = opc.reservas();
    const rect = (e: Element | null): DOMRect[] => { const r = e?.getBoundingClientRect(); return r && r.width > 0 ? [new DOMRect(r.left - c.left, r.top - c.top, r.width, r.height)] : []; };
    caixas = els.flatMap(rect); caixasSemTitulo = els.slice(1).flatMap(rect);
    topoY = rect(els[1] ?? null)[0]?.bottom ?? 50;
  }
  const montarReserva = (): void => {
    reserva = (painelAberto ? caixasSemTitulo : caixas).map(r => [r.left - 6, r.top - 4, r.right + 6, r.bottom + 4]);
    if (painelAberto) { if (estreita()) reserva.push([0, H - folhaH() - 12, W, H]); else { const x0 = painelLado ? W - PAINEL_W - 26 : 0; reserva.push([x0, 0, x0 + PAINEL_W + 26, H]); } }
  };
  const naReserva = (x0: number, y0: number, x1: number, y1: number): boolean => reserva.some(r => x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]);
  const ocup: [number, number, number, number][] = [];
  const livre = (x0: number, y0: number, x1: number, y1: number): boolean => {
    if (naReserva(x0, y0, x1, y1)) return false;
    for (const r of ocup) if (x0 < r[2] + 4 && x1 > r[0] - 4 && y0 < r[3] + 2 && y1 > r[1] - 2) return false;
    ocup.push([x0, y0, x1, y1]); return true;
  };
  const w2d = new Float32Array(3);
  const proj2 = (x: number, y: number, out: Float32Array): Float32Array => { const al = -Math.PI / 2 * uni.uTilt.value; return tela(x, y * Math.cos(al), y * Math.sin(al), out); };
  const larguraTxt = (s: string, px: number): number => s.length * px * 0.52 + 6;
  const rotuloNota = (r: Rot, i: number): void => {
    if (r.i !== i) { r.i = r.x = i; r.el.textContent = ents[i]!.titulo; r.el.setAttribute('aria-label', T3.notaAria.replace('{titulo}', ents[i]!.titulo)); }
    r.el.classList.toggle('sel', i === notaSel);
  };
  function sobreposicoes(v: number): void {
    ocup.length = 0; montarReserva();
    const ver2 = 1 - cl(v / 0.15, 0, 1), ver3 = cl((v - 0.85) / 0.15, 0, 1), dist = camera.position.distanceTo(controls.target);
    const ppu = ppuEm(dist);
    // 2D: nomes das notas em raio, por fora do anel, quando o passo entre barras passa de 12 px
    let usados = 0; const comNota = new Uint8Array(NF);
    if (ver2 > 0) for (let f = 0; f < NF && usados < POOL; f++) {
      if (ext[f]! / unidades[f]! * R_NL * ppu < 12.5 || (setor >= 0 && grupoAberto < 0)) continue;
      for (const i of porFrente[f]!) {
        if (usados >= POOL) break;
        if (grupoAberto >= 0 && grupoDoItem[i] !== grupoAberto) continue; // com um projeto aberto, só os nomes dele
        const a = angItem(i), [x, y] = xy(a, R_NL); proj2(x, y, w2d);
        if (w2d[2]! <= 0 || w2d[0]! < -40 || w2d[0]! > W + 40 || w2d[1]! < -20 || w2d[1]! > H + 20 || naReserva(w2d[0]! - 4, w2d[1]! - 4, w2d[0]! + 4, w2d[1]! + 4)) continue;
        { const wt = larguraTxt(ents[i]!.titulo, 11.5), ex = w2d[0]! + Math.sin(a) * wt, ey = w2d[1]! - Math.cos(a) * wt, mx2 = (w2d[0]! + ex) / 2, my2 = (w2d[1]! + ey) / 2; if (ex < 4 || ex > W - 4 || ey < 4 || ey > H - 4 || naReserva(ex - 4, ey - 4, ex + 4, ey + 4) || naReserva(mx2 - 4, my2 - 4, mx2 + 4, my2 + 4)) continue; } // o texto corre para fora do anel
        const d = rotNota[usados++]!, esq = Math.sin(a) < 0, ang = Math.atan2(-Math.cos(a), Math.sin(a)) * 180 / Math.PI + (esq ? 180 : 0);
        rotuloNota(d, i);
        trans(d, 'translate(' + w2d[0]!.toFixed(1) + 'px,' + w2d[1]!.toFixed(1) + 'px) rotate(' + ang.toFixed(2) + 'deg) translate(' + (esq ? '-100%' : '0') + ',-50%)');
        op(d, ver2 * (foco === -1 || lit[i] ? 1 : 0.25)); comNota[f] = 1;
      }
    }
    // 3D: notas acesas de perto
    if (ver3 > 0 && foco !== -1) for (let i = 0; i < n && usados < POOL; i++) {
      if (!lit[i] || !item(i)) continue;
      const p = p3de(i); tela(p[0], p[1], p[2], sc); if (sc[2]! <= 0 || sc[2]! > D3 * 0.6) continue;
      const w = larguraTxt(ents[i]!.titulo, 12); if (!livre(sc[0]! + 7, sc[1]! - 9, sc[0]! + 7 + w, sc[1]! + 9)) continue;
      const d = rotNota[usados++]!; rotuloNota(d, i);
      trans(d, 'translate(' + (sc[0]! + 7).toFixed(1) + 'px,' + (sc[1]!).toFixed(1) + 'px) translate(0,-50%)'); op(d, ver3);
    }
    for (let k = usados; k < POOL; k++) if (rotNota[k]!.op !== '0') op(rotNota[k]!, 0);
    // frentes
    const noAnel: [Rot, number][] = [];
    frentes.forEach((r, f) => {
      const d = rotFr[f]!;
      if (ver2 > 0) {
        const sx = Math.sin(ini[f]! + ext[f]! / 2);
        d.el.className = 'or-fr ' + (Math.abs(sx) < 0.22 ? 'c' : sx > 0 ? 'd' : 'e'); noAnel.push([d, f]);
        // com os nomes das notas no raio, o da frente só aparece quando o mouse está nela (senão os textos se sobrepõem)
        op(d, ver2 * (f === setor && abre > 0.5 ? 0 : comNota[f] ? (foco === r ? 1 : 0) : setor >= 0 ? 0.7 : foco !== -1 && !ehG(foco) && fDe[foco] !== f ? 0.7 : 1));
      } else if (ver3 > 0) {
        tela(galho[f]!.dx * R1, galho[f]!.y1 + 3, galho[f]!.dz * R1, sc); d.el.className = 'or-fr t3';
        const wf = larguraTxt(ents[r]!.titulo, 16);
        if (sc[2]! > 0 && livre(sc[0]! - wf / 2, sc[1]! - 32, sc[0]! + wf / 2, sc[1]! - 8)) { trans(d, 'translate(' + sc[0]!.toFixed(1) + 'px,' + (sc[1]! - 10).toFixed(1) + 'px) translate(-50%,-100%)'); op(d, ver3 * (foco === -1 || lit[r] ? 1 : 0.3)); }
        else op(d, 0);
      } else op(d, 0);
    });
    // 2D: cada nome se apoia no anel pelo lado de fora. Os das frentes maiores escolhem primeiro; o que não cabe sobe um degrau para fora e, se ainda assim
    // bater em outro, some (a frente continua na lista de cores, no canto).
    noAnel.sort((p, q) => (foco === frentes[q[1]] ? 1 : 0) - (foco === frentes[p[1]] ? 1 : 0) || nItens[q[1]]! - nItens[p[1]]! || p[1] - q[1]);
    for (const [d, f] of noAnel) {
      if (d.op === '0') continue;
      if (d.cls !== d.el.className) { d.cls = d.el.className; d.w = d.el.offsetWidth; d.h = d.el.offsetHeight; }
      const a = ini[f]! + ext[f]! / 2, hx = cl(Math.sin(a) / 0.22, -1, 1);
      let coube = false;
      for (let k = 0; k < 2 && !coube; k++) {
        const [x, y] = xy(a, R_LBL + k * 9); proj2(x, y, w2d);
        const x0 = cl(w2d[0]! + (hx - 1) * d.w / 2, 10, Math.max(10, W - 10 - d.w)), y0 = w2d[1]! - (1 + Math.cos(a)) * d.h / 2;
        if (y0 < 6 || y0 + d.h > H - 6 || !livre(x0, y0, x0 + d.w, y0 + d.h)) continue;
        coube = true; trans(d, 'translate(' + x0.toFixed(1) + 'px,' + y0.toFixed(1) + 'px)');
      }
      if (!coube) op(d, 0);
    }
    // grupos: em 2D os da frente aberta; em 3D os grandes, os de perto e os acesos
    for (const g of grupos.slice().sort((a, b) => b.itens.length - a.itens.length)) {
      const d = rotGrp[g.gi]!;
      if (g.ent < 0 && !g.itens.length) { op(d, 0); continue; }
      const nome = nomeGrupo(o, g);
      if (ver2 > 0 && g.f === setor && abre > 0.6) { // na base inteira o nome do grupo vai na dica, não no anel
        const a = angGrupo(g), [x, y] = xy(a, R_LBL - 1.5); proj2(x, y, w2d);
        const w = larguraTxt(nome, 13.5), esq = Math.sin(a) < 0, x0 = esq ? w2d[0]! - w : w2d[0]!;
        d.el.classList.toggle('aberto', grupoAberto === g.gi);
        if (!comNota[g.f] && x0 > 4 && x0 + w < W - 4 && w2d[1]! > 14 && w2d[1]! < H - 14 && livre(x0, w2d[1]! - 10, x0 + w, w2d[1]! + 10)) { trans(d, 'translate(' + w2d[0]!.toFixed(1) + 'px,' + w2d[1]!.toFixed(1) + 'px) translate(' + (esq ? '-100%' : '0') + ',-50%)'); op(d, ver2 * (g.f === setor ? cl((abre - 0.6) / 0.4, 0, 1) : 1) * (foco === -1 || alvoG[g.gi]! > 0.5 ? 1 : 0.4)); }
        else op(d, 0);
      } else if (ver3 > 0) {
        tela(g.x, g.y1 + 2.5, g.z, sc); const perto = sc[2]! > 0 && sc[2]! < D3 * 0.7;
        const w = larguraTxt(nome, 13);
        const mostra = sc[2]! > 0 && !g.noGalho && (foco !== -1 ? alvoG[g.gi]! > 0.5 : perto || g.itens.length >= 24) && sc[0]! > w / 2 + 8 && sc[0]! < W - w / 2 - 8;
        d.el.classList.toggle('aberto', grupoAberto === g.gi);
        if (mostra && livre(sc[0]! - w / 2, sc[1]! - 22, sc[0]! + w / 2, sc[1]! - 4)) { trans(d, 'translate(' + sc[0]!.toFixed(1) + 'px,' + (sc[1]! - 4).toFixed(1) + 'px) translate(-50%,-100%)'); op(d, ver3); }
        else op(d, 0);
      } else op(d, 0);
    }
    // 3D: a régua do tempo, alinhada à altura de cada marca na tela
    marcas.forEach((mk, k) => { tela(0, yDe(mk.d), 0, sc); const s = 'translate(0,' + sc[1]!.toFixed(0) + 'px) translate(0,-50%)'; if (marcasTr[k] !== s) { marcasTr[k] = s; marcasEl[k]!.style.transform = s; } });
    opEl(regua, ver3 * (painelAberto && painelLado === 0 ? 0 : 1)); opEl(numeros, ver3 * (painelAberto && painelLado === 1 || legendaAberta ? 0 : 1));
  }

  // ---- quadro ----
  const fpsBuf = new Float32Array(120); let fpsN = 0, fpsI = 0, fpsVal = 0, fpsTexto = 0, ultimoT = performance.now(), quadros = 0, raf = 0;
  function redimensionar(): void {
    const w = raiz.clientWidth, h = raiz.clientHeight; if (!w || !h) return;
    W = w; H = h; renderer.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); escala();
    const d0 = D2, d03 = D3; enquadrar();
    if (u === uAlvo && !voo.ativo && setor < 0 && grupoAberto < 0) {
      const off = camera.position.clone().sub(controls.target), alvo = modo ? D3 : D2, antes = modo ? d03 : d0;
      if (Math.abs(off.length() - antes) < antes * 0.02) camera.position.copy(controls.target).addScaledVector(off.normalize(), alvo);
    }
    atualizaModo(); medir(); avisar();
  }
  const obs = new ResizeObserver(redimensionar); obs.observe(raiz); dispose.push(() => obs.disconnect());
  redimensionar(); medir();
  void document.fonts.ready.then(() => { if (morta) return; medir(); for (const d of rotFr) d.cls = ''; });
  atualizaModo(); avisar();

  function quadro(agora: number): void {
    if (morta) return;
    const dtMs = Math.min(agora - ultimoT, 100); ultimoT = agora; const dt = dtMs / 1000;
    if (quadros > 0) { fpsBuf[fpsI] = dtMs; fpsI = (fpsI + 1) % 120; if (fpsN < 120) fpsN++; let s = 0; for (let i = 0; i < fpsN; i++) s += fpsBuf[i]!; fpsVal = 1000 / (s / fpsN); }
    quadros++;
    if (u !== uAlvo) {
      const antes = u;
      u = uAlvo > u ? Math.min(uAlvo, u + dt / MORPH_S) : Math.max(uAlvo, u - dt / MORPH_S);
      camMorph();
      if (u === uAlvo) { controls.enabled = true; controls.update(); }
      if (antes !== u && u === uAlvo) avisar();
    }
    const v = aplicarU();
    if (abre < 1) { abre = Math.min(1, abre + dt / ABRE_S); aplicarAbre(abre); }
    if (voo.ativo) passoVoo(dt, false);
    atualizaGiro();
    if (u === uAlvo) controls.update(dt);
    camera.updateMatrixWorld(); vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (u === uAlvo && dentro && !arrastando && !voo.ativo) {
      const h = rotSob && rotSob.op !== '0' ? rotSob.x : uAlvo === 0 ? (abre >= 1 ? acerto2D() : -1) : acerto3D();
      if (h !== hover) { hover = h; recalcular(); mostrarDica(hover); canvas.style.cursor = hover !== -1 ? 'pointer' : ''; }
    } else if (hover !== -1 && !dentro) { hover = -1; recalcular(); mostrarDica(-1); canvas.style.cursor = ''; }
    transicoes(dt);
    sobreposicoes(v);
    uni.uTime.value = agora / 1000;
    renderer.render(scene, camera);
    if (agora - fpsTexto > 500) { fpsTexto = agora; raiz.dataset['fps'] = String(Math.round(fpsVal)); }
    raf = requestAnimationFrame(quadro);
  }
  raf = requestAnimationFrame(t => { ultimoT = t; raf = requestAnimationFrame(quadro); });

  return {
    destruir(): void {
      morta = true; cancelAnimationFrame(raf);
      for (const d of dispose.reverse()) d();
      controls.dispose();
      for (const g of geoms) g.dispose();
      for (const m of mats) m.dispose();
      renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
    trocarModo, visaoGeral, voltar, fecharNota, abrirFrente, abrirGrupo, abrirNota, medir,
    alternarGiro(): void { girar = !girar && !reduz; interagindo = false; avisar(); },
    legenda(aberta: boolean): void { legendaAberta = aberta; medir(); }
  };
}

// A cor de uma frente em CSS, para o painel (a mesma da cena, sem o brilho).
export const corFrenteCss = (claro: boolean, hue: number): string => `oklch(${claro ? 0.5 : 0.8} 0.11 ${hue})`;

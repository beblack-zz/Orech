/**
 * Wadokei nad průvodem — počty a kresba. Běží na serveru (Pruvod.astro
 * kreslí ciferník podle dne buildu) i v prohlížeči (scripts/parta3/
 * wadokei.ts ho překreslí podle dneška), proto tu nic nesahá na okno.
 *
 * Čas je ořešský: východ a západ slunce se počítá pro Ořech a hodiny
 * ukazují pražský čas, ať je člověk kdekoli.
 *
 * Ciferník je jako u skutečných wadokei: ručička stojí nahoře a otáčí se
 * celý ciferník. Dvanáct destiček warikoma (znak zvířete a počet úderů)
 * stojí tam, kde právě ten den začínají japonské hodiny — šest denních od
 * svítání a šest nočních od soumraku, takže se po ciferníku posouvají
 * s ročním obdobím. 0° je nahoře, úhly jdou po směru hodinových ručiček,
 * celý kruh je 24 hodin.
 */
import { TOKI } from "../../data/parta3";
import { nahoda } from "../parta2/tvary";

export const DEN = 1440;
const RAD = Math.PI / 180;
/** Ořech u Prahy */
export const ORECH = { lat: 50.02, lon: 14.3 };

const casPrahy = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const dily = (d: Date) => Object.fromEntries(casPrahy.formatToParts(d).map((p) => [p.type, Number(p.value)])) as Record<string, number>;

/** Minuty od pražské půlnoci (i se sekundami, ať ciferník neskáče) */
export const minutyPrahy = (d: Date) => {
  const p = dily(d);
  return p.hour * 60 + p.minute + p.second / 60;
};

/**
 * Východ a západ slunce v Ořechu (minuty od pražské půlnoci). Zjednodušený
 * výpočet podle NOAA — na pár minut přesně, víc hodiny o tisíci letech
 * nepotřebují. Počítá se s horním okrajem slunce a lomem světla (−0,833°).
 */
export function slunce(den: Date, { lat, lon } = ORECH) {
  const p = dily(den);
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const n = Math.round((Date.UTC(p.year, p.month - 1, p.day, 12) - J2000) / 864e5);
  const J = n - lon / 360;
  const M = (357.5291 + 0.98560028 * J) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const L = (M + C + 180 + 102.9372) % 360;
  const tranzit = J + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * L * RAD);
  const dekl = Math.asin(Math.sin(L * RAD) * Math.sin(23.44 * RAD));
  const cosW = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(dekl)) / (Math.cos(lat * RAD) * Math.cos(dekl));
  const W = Math.acos(Math.max(-1, Math.min(1, cosW))) / RAD;
  const naMinuty = (j: number) => minutyPrahy(new Date(J2000 + j * 864e5));
  return { vychod: naMinuty(tranzit - W / 360), zapad: naMinuty(tranzit + W / 360) };
}

/** Kladný zbytek po dělení — čas kolem dokola */
export const kolem = (m: number) => ((m % DEN) + DEN) % DEN;

/** Kdy ten den začíná každá z dvanácti hodin (v pořadí TOKI: od svítání) */
export function znacky(vychod: number, zapad: number) {
  const den = (zapad - vychod) / 6;
  const noc = (DEN - zapad + vychod) / 6;
  return TOKI.map((_, k) => (k < 6 ? kolem(vychod + k * den) : kolem(zapad + (k - 6) * noc)));
}

/** Která hodina právě běží (index do TOKI) */
export function hodinaV(m: number, z: number[]) {
  const t = kolem(m);
  let nej = 0;
  let od = Infinity;
  z.forEach((zk, k) => {
    const d = kolem(t - zk);
    if (d < od) {
      od = d;
      nej = k;
    }
  });
  return nej;
}

/** Prostředek hodiny k — tam stojí na ciferníku kami, který v ní jde */
export const stred = (k: number, z: number[]) => kolem(z[k] + kolem(z[(k + 1) % z.length] - z[k]) / 2);

export const UHEL = (m: number) => (m / DEN) * 360;
const bod = (uhel: number, r: number) => [r * Math.sin(uhel * RAD), -r * Math.cos(uhel * RAD)] as const;
const f = (n: number) => n.toFixed(1);
/** Výseč mezikruží od úhlu a do b (po směru), poloměry r1 < r2 */
function vysec(a: number, b: number, r1: number, r2: number) {
  const roz = kolem((b - a) * 4) / 4;
  const velky = roz > 180 ? 1 : 0;
  const [x1, y1] = bod(a, r2), [x2, y2] = bod(a + roz, r2), [x3, y3] = bod(a + roz, r1), [x4, y4] = bod(a, r1);
  return `M${f(x1)} ${f(y1)} A${r2} ${r2} 0 ${velky} 1 ${f(x2)} ${f(y2)} L${f(x3)} ${f(y3)} A${r1} ${r1} 0 ${velky} 0 ${f(x4)} ${f(y4)} Z`;
}

export const CISLICE: Record<number, string> = { 4: "四", 5: "五", 6: "六", 7: "七", 8: "八", 9: "九" };
export const UDERY: Record<number, string> = { 4: "čtyři údery", 5: "pět úderů", 6: "šest úderů", 7: "sedm úderů", 8: "osm úderů", 9: "devět úderů" };

/**
 * Poloměry ciferníku v jednotkách kresby (viewBox −200 … 200). Zvenku:
 * lakovaný rám, pás dne a noci s destičkami, prstenec s malými kami,
 * prstenec s čísly hodin a uprostřed kulaté okno marumado, kterým je vidět,
 * kdo právě jde (okno je HTML nad kresbou, tady jen jeho rám).
 */
export const R = { lak: 197, licni: 179, pas: 143, desticka: 161, kami: [130, 124] as const, cisla: 112, okno: 104 };

/**
 * Otočná část ciferníku: mosazná deska, pás dne a noci (noc s hvězdami,
 * soumrak a svítání do oranžova a růžova), dílky po čtvrthodinách, drobná
 * arabská čísla hodin a dvanáct destiček warikoma. Destičky jsou otočené
 * po kruhu jako na skutečném ciferníku — dole stojí hlavou dolů.
 */
export function cifernik(vychod: number, zapad: number) {
  const z = znacky(vychod, zapad);
  const aV = UHEL(vychod), aZ = UHEL(zapad);
  const soumrak = 10; // stupňů — asi tři čtvrtě hodiny
  const r = nahoda(7);
  const hvezdy: string[] = [];
  const nocRoz = kolem((aV - aZ) * 4) / 4;
  for (let i = 0; i < 60; i++) {
    const a = aZ + soumrak + r() * Math.max(0, nocRoz - 2 * soumrak);
    const [x, y] = bod(a, R.pas + 5 + r() * (R.licni - R.pas - 10));
    hvezdy.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.4 + r() * 0.9)}" opacity="${f(0.35 + r() * 0.65)}"/>`);
  }
  const dilky: string[] = [];
  for (let q = 0; q < 96; q++) {
    const a = q * 3.75;
    const delka = q % 4 === 0 ? 8 : q % 2 === 0 ? 5 : 3;
    const [x1, y1] = bod(a, R.licni);
    const [x2, y2] = bod(a, R.licni - delka);
    dilky.push(`<path d="M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}" stroke-width="${q % 4 === 0 ? 1.4 : 0.7}"/>`);
  }
  const cisla = Array.from({ length: 24 }, (_, h) => {
    const a = h * 15;
    const [x, y] = bod(a, R.cisla);
    return `<text x="${f(x)}" y="${f(y)}" transform="rotate(${a} ${f(x)} ${f(y)})" class="wd-cislo">${h}</text>`;
  }).join("");
  /* drobné korálky po obvodu prstence s kami, jako tepaná mosaz */
  const koralky = Array.from({ length: 72 }, (_, i) => {
    const [x, y] = bod(i * 5, R.pas - 3.5);
    return `<circle cx="${f(x)}" cy="${f(y)}" r="0.9"/>`;
  }).join("");
  const desticky = TOKI.map((t, k) => {
    const a = UHEL(z[k]);
    const [x, y] = bod(a, R.desticka);
    return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)})" class="wd-desticka${t.kami ? " wd-desticka-noc" : ""}" data-toki="${k}">
      <rect x="-12" y="-16.5" width="24" height="33" rx="3"/>
      <text y="-1.5" class="wd-znak">${t.znak}</text>
      <text y="12" class="wd-pocet">${CISLICE[t.uderu]}</text>
    </g>`;
  }).join("");
  return `<circle r="${R.licni}" fill="url(#wd-mosaz)"/>
    <path d="${vysec(aV, aZ, R.pas, R.licni)}" fill="#F7E8BE"/>
    <path d="${vysec(aZ, aV, R.pas, R.licni)}" fill="url(#wd-noc)"/>
    <path d="${vysec(aZ - soumrak, aZ + soumrak, R.pas, R.licni)}" fill="url(#wd-soumrak)"/>
    <path d="${vysec(aV - soumrak, aV + soumrak, R.pas, R.licni)}" fill="url(#wd-svitani)"/>
    <g fill="#FFF3C8">${hvezdy.join("")}</g>
    <g stroke="#7A5418" opacity="0.75">${dilky.join("")}</g>
    <circle r="${R.pas}" fill="none" stroke="#7A5418" stroke-width="1.4"/>
    <circle r="${R.licni}" fill="none" stroke="#7A5418" stroke-width="1.4"/>
    <g fill="#8A6020" opacity="0.7">${koralky}</g>
    <circle r="${R.cisla + 7}" fill="none" stroke="#9C7224" stroke-width="0.6" opacity="0.6"/>
    <g fill="#6E4C16">${cisla}</g>
    ${desticky}`;
}

/** Přechody ciferníku — jednou do stránky */
export const DEFS = `<radialGradient id="wd-mosaz" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#F6DC92"/><stop offset="0.55" stop-color="#DDB054"/><stop offset="1" stop-color="#A97A26"/></radialGradient>
  <radialGradient id="wd-noc" r="0.9"><stop offset="0.6" stop-color="#2E2A6E"/><stop offset="1" stop-color="#1B1748"/></radialGradient>
  <radialGradient id="wd-soumrak" r="1"><stop offset="0" stop-color="#F09A5A" stop-opacity="0.9"/><stop offset="1" stop-color="#E06A4A" stop-opacity="0.7"/></radialGradient>
  <radialGradient id="wd-svitani" r="1"><stop offset="0" stop-color="#F4B6C4" stop-opacity="0.9"/><stop offset="1" stop-color="#E890A8" stop-opacity="0.7"/></radialGradient>
  <linearGradient id="wd-lak" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4A2630"/><stop offset="0.5" stop-color="#2A1620"/><stop offset="1" stop-color="#3C1E28"/></linearGradient>
  <radialGradient id="wd-knofl" cx="38%" cy="32%"><stop offset="0" stop-color="#FFF0B8"/><stop offset="0.6" stop-color="#D6A23A"/><stop offset="1" stop-color="#8A6020"/></radialGradient>`;

/**
 * Wadokei nad průvodem (components/parta3/Pruvod.astro, kresba a počty
 * v components/parta3/wadokei.ts). Hodiny jdou podle ořešského času
 * a určují, kdo z průvodu zrovna jde: v každé noční hodině jeden kami,
 * přes den nikdo. Když začne nová hodina, zvon odbije její počet úderů.
 *
 *   tažení ciferníku     otáčí časem (ciferník se drží jako kolečko)
 *   šipky                po čtvrthodině, PageUp/PageDown po hodinách,
 *                        Home zpátky na teď
 *   klepnutí na kami     ciferník dojede doprostřed jeho hodiny
 *   Přetočit noc         od soumraku do rána za necelou půlminutu,
 *                        i s odbíjením; s omezeným pohybem po hodinách
 *   Zpátky na teď        dojede na skutečný čas a hodiny zase jdou
 *
 * Kdo jde, je vidět kulatým oknem uprostřed ciferníku. Obloha v okně má
 * barvu té hodiny: přes den světlá, k soumraku do oranžova, v noci tmavě
 * modrá s hvězdami, k svítání do růžova. Vpravo je karta toho, kdo jde.
 * Do okna se netáhne — klepnutí patří postavičce, ta něco předvede.
 */
import { TOKI } from "../../data/parta3";
import { parta } from "../../data/parta";
import type { PostavaId } from "../../data/parta";
import { slunce, znacky, hodinaV, stred, cifernik, UHEL, DEN, kolem, minutyPrahy, UDERY, R } from "../../components/parta3/wadokei";
import * as zvuk from "../parta2/zvuk";
import { klid, omez, hladce, mixBarva } from "../parta2/stav";
import { pruvod } from "../../data/parta3";

const hhmm = (m: number) => {
  const t = kolem(m);
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
};
const jmeno = (id: PostavaId) => parta.find((p) => p.id === id)?.name ?? id;
/** Rozdíl úhlů nebo časů do rozsahu ±půl kruhu */
const doPulky = (d: number, kruh: number) => ((((d + kruh / 2) % kruh) + kruh) % kruh) - kruh / 2;

/**
 * Úder malého chrámového zvonu: pár neharmonických alikvotů, které
 * dlouho doznívají, a k nim krátké ťuknutí trámku. Jde do výstupu her,
 * takže ho ztiší vypnutý zvuk i přepínač her v nastavení.
 */
function uder(sila = 1) {
  const a = zvuk.audio();
  if (!a) return;
  const { ctx, vystup } = a;
  const t = ctx.currentTime + 0.01;
  const ven = ctx.createGain();
  ven.gain.value = 0.16 * sila;
  ven.connect(vystup);
  const zaklad = 176;
  for (const [nasobek, hlas, doba] of [[1, 1, 3.6], [2.32, 0.55, 2.2], [3.94, 0.3, 1.4], [5.85, 0.16, 0.8], [0.5, 0.35, 4.2]]) {
    for (const rozladeni of [-0.0025, 0.0025]) {
      const o = ctx.createOscillator();
      o.frequency.value = zaklad * nasobek * (1 + rozladeni);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(hlas / 2, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + doba);
      o.connect(g).connect(ven);
      o.start(t);
      o.stop(t + doba + 0.05);
    }
  }
  window.setTimeout(() => ven.disconnect(), 4500);
}

export function initWadokei() {
  const koren = document.querySelector<HTMLElement>("[data-wadokei]");
  const cif = koren?.querySelector<HTMLElement>(".wd-cifernik");
  const tocivo = koren?.querySelector<SVGGElement>(".wd-tocivo");
  if (!koren || !cif || !tocivo) return;
  const ikony = [...koren.querySelectorAll<HTMLElement>("[data-ikona]")];
  const zvon = koren.querySelector<SVGElement>(".wd-zvon");
  const el = (s: string) => koren.querySelector<HTMLElement>(`[data-wd-${s}]`);
  const elZnak = el("znak"), elHodina = el("hodina"), elJmeno = el("jmeno"), elCo = el("co"), elCas = el("cas");
  const tlNoc = [...document.querySelectorAll<HTMLButtonElement>('[data-wd="noc"]')];
  const tlTed = koren.querySelector<HTMLButtonElement>('[data-wd="ted"]');
  const okno = koren.querySelector<HTMLElement>(".wd-okno");
  const nebe = koren.querySelector<HTMLElement>("[data-okno-nebe]");
  const hvezdy = koren.querySelector<HTMLElement>("[data-okno-hvezdy]");
  const tma = koren.querySelector<HTMLElement>("[data-okno-tma]");
  const den = koren.querySelector<HTMLElement>("[data-okno-den]");
  const karta = {
    stitek: koren.querySelector<HTMLElement>("[data-karta-stitek]"),
    jmeno: koren.querySelector<HTMLElement>("[data-karta-jmeno]"),
    nese: koren.querySelector<HTMLElement>("[data-karta-nese]"),
    pokyn: koren.querySelector<HTMLElement>("[data-karta-pokyn]"),
  };
  const clenove = [...koren.querySelectorAll<HTMLElement>(".wd-postava[data-clen]")];

  /* ——— Dnešní hodiny: destičky tam, kde dnes začínají ——— */
  let dnes = new Date().toDateString();
  let { vychod, zapad } = slunce(new Date());
  let z = znacky(vychod, zapad);
  const rozmisti = () => {
    tocivo.innerHTML = cifernik(vychod, zapad);
    for (const i of ikony) {
      const k = Number(i.dataset.k);
      i.style.setProperty("--a", `${UHEL(stred(k, z)).toFixed(2)}deg`);
      i.style.setProperty("--r", ((R.kami[k % 2] / 400) * 100).toFixed(2));
    }
  };
  rozmisti();

  /* ——— Odbíjení ——— */
  let udery: number[] = [];
  const odbij = (pocet: number) => {
    udery.forEach((u) => window.clearTimeout(u));
    udery = Array.from({ length: pocet }, (_, i) =>
      window.setTimeout(() => {
        uder(i === 0 ? 1 : 0.8);
        if (zvon) {
          zvon.classList.remove("bije");
          void zvon.getBoundingClientRect();
          zvon.classList.add("bije");
        }
      }, i * 430),
    );
  };

  /* ——— Kdo jde ——— */
  let kdo: PostavaId | null = (clenove.find((c) => c.classList.contains("odkryty"))?.dataset.clen as PostavaId) ?? null;
  const popisKarty = (id: PostavaId | null) => {
    if (karta.stitek) karta.stitek.textContent = id ? "Teď jde" : "Teď nejde nikdo";
    if (karta.jmeno) karta.jmeno.textContent = id ? jmeno(id) : "Parta je dole v dílně";
    if (karta.nese) karta.nese.textContent = id ? (pruvod.find((p) => p.id === id)?.nese ?? "") : `Přes den hlídá hlínu, vodu a oheň. Nahoru vyráží se soumrakem, dnes v ${hhmm(zapad)}.`;
    if (karta.pokyn) {
      karta.pokyn.hidden = !id;
      if (id) karta.pokyn.textContent = `Klepni na ${parta.find((p) => p.id === id)?.muz ? "něj" : "ni"} v okně, něco předvede.`;
    }
  };
  const ukaz = (id: PostavaId | null, animovat: boolean) => {
    if (id === kdo) return;
    for (const c of clenove) {
      const ano = c.dataset.clen === id;
      const byl = c.classList.contains("odkryty");
      if (byl && !ano && animovat) {
        c.classList.add("odchazi");
        window.setTimeout(() => c.classList.remove("odchazi"), 800);
      }
      c.classList.toggle("odkryty", ano);
    }
    for (const i of ikony) i.classList.toggle("ted", i.dataset.ikona === id);
    if (den) den.hidden = !!id;
    popisKarty(id);
    kdo = id;
  };

  /* ——— Čas ——— */
  let cas = minutyPrahy(new Date());
  let hodina = -1;
  let minuta = -1;
  let zive = true;
  /* barvy oblohy v okně: nahoře a dole; mezi nimi se míchá podle toho, jak daleko je soumrak, noc a svítání */
  const OBLOHA = {
    den: ["#A9CBE6", "#F3E7CB"],
    noc: ["#100E33", "#2C2868"],
    soumrak: ["#4E4189", "#F0955A"],
    svitani: ["#6F78BE", "#F2B2C2"],
  };
  const barvaNebe = () => {
    const t = kolem(cas);
    const delkaNoci = DEN - zapad + vychod;
    const doNoci = kolem(t - zapad);
    const vNoci = doNoci < delkaNoci ? Math.min(doNoci, delkaNoci - doNoci) : 0;
    const noc = hladce(omez(vNoci / 70));
    const soumrak = Math.max(0, 1 - Math.abs(doPulky(t - zapad, DEN)) / 60);
    const svitani = Math.max(0, 1 - Math.abs(doPulky(t - vychod, DEN)) / 60);
    const barva = (i: number) => {
      let c = mixBarva(OBLOHA.den[i], OBLOHA.noc[i], noc);
      c = mixBarva(c, OBLOHA.soumrak[i], hladce(soumrak));
      return mixBarva(c, OBLOHA.svitani[i], hladce(svitani));
    };
    if (nebe) nebe.style.background = `linear-gradient(${barva(0)}, ${barva(1)} 78%)`;
    if (hvezdy) hvezdy.style.opacity = noc.toFixed(3);
    if (tma) tma.style.opacity = (0.62 * noc + 0.2 * Math.max(soumrak, svitani)).toFixed(3);
  };
  const nastav = (m: number, zvonit: boolean) => {
    cas = m;
    const rot = -UHEL(cas);
    tocivo.setAttribute("transform", `rotate(${rot.toFixed(2)})`);
    cif.style.setProperty("--otoceni", `${rot.toFixed(2)}deg`);
    const k = hodinaV(cas, z);
    const t = TOKI[k];
    if (k !== hodina) {
      const prvni = hodina === -1;
      hodina = k;
      if (elZnak) elZnak.textContent = t.znak;
      if (elHodina) elHodina.textContent = t.hodina[0].toUpperCase() + t.hodina.slice(1);
      if (elJmeno) elJmeno.textContent = `${t.jmeno}, ${UDERY[t.uderu]}`;
      if (elCo) elCo.textContent = t.co;
      ukaz(t.kami ?? null, !prvni);
      if (!prvni && zvonit) odbij(t.uderu);
    }
    const mm = Math.floor(kolem(cas));
    if (mm !== minuta) {
      minuta = mm;
      if (elCas) elCas.textContent = hhmm(cas);
      cif.setAttribute("aria-valuenow", String(mm));
      cif.setAttribute("aria-valuetext", `${hhmm(cas)}, ${t.hodina}${t.kami ? `, jde ${jmeno(t.kami)}` : ", průvod nejde"}`);
    }
    barvaNebe();
  };

  /* ——— Animace ciferníku ——— */
  let snimek = 0;
  let prehrava = false;
  let kroky: number[] = [];
  const zastav = () => {
    cancelAnimationFrame(snimek);
    kroky.forEach((s) => window.clearTimeout(s));
    kroky = [];
    if (prehrava) {
      prehrava = false;
      tlNoc.forEach((b) => (b.textContent = "Přetočit noc"));
    }
  };
  const jed = (cil: number, ms: number, zvonit: boolean, prubeh: (p: number) => number = hladce, hotovo?: () => void) => {
    cancelAnimationFrame(snimek);
    const od = cas;
    if (klid || ms <= 0) {
      nastav(cil, zvonit);
      hotovo?.();
      return;
    }
    const t0 = performance.now();
    const krok = (ted: number) => {
      const p = omez((ted - t0) / ms);
      nastav(od + (cil - od) * prubeh(p), zvonit);
      if (p < 1) snimek = requestAnimationFrame(krok);
      else hotovo?.();
    };
    snimek = requestAnimationFrame(krok);
  };
  /** Ručně: hodiny přestanou jít samy a ukáže se Zpátky na teď */
  const rucne = () => {
    zive = false;
    if (tlTed) tlTed.hidden = false;
  };
  const naTed = () => {
    zastav();
    const ted = minutyPrahy(new Date());
    jed(cas + doPulky(ted - kolem(cas), DEN), 1100, false, hladce, () => {
      zive = true;
      if (tlTed) tlTed.hidden = true;
    });
  };
  tlTed?.addEventListener("click", naTed);

  /* Přetočit noc: dojet na soumrak a pak celou noc až do konce hodiny zajíce */
  const pretoc = () => {
    if (prehrava) return zastav();
    zastav();
    rucne();
    prehrava = true;
    tlNoc.forEach((b) => (b.textContent = "Zastavit"));
    const start = cas + kolem(zapad - 6 - kolem(cas));
    const konec = start + 6 + kolem(z[1] - zapad) - 8;
    const noc = () => {
      if (klid) {
        /* bez pohybu: po hodinách, každá chvíli postojí */
        const stredy = [6, 7, 8, 9, 10, 11, 0].map((k) => start + 6 + kolem(stred(k, z) - zapad));
        stredy.forEach((m, i) => kroky.push(window.setTimeout(() => nastav(m, true), i * 3200)));
        kroky.push(window.setTimeout(zastav, stredy.length * 3200));
        return;
      }
      jed(konec, 30000, true, (p) => p, zastav);
    };
    /* na soumrak se dojede rychle a bez odbíjení, ať zvon začne až kure-mucu */
    jed(start, Math.min(1600, 300 + Math.abs(start - cas) * 2), false, hladce, noc);
  };
  tlNoc.forEach((b) => b.addEventListener("click", pretoc));

  /* ——— Tažení ciferníku ——— */
  const uhelBodu = (e: PointerEvent) => {
    const r = cif.getBoundingClientRect();
    return Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) / (Math.PI / 180);
  };
  let tah: { uhel: number; x: number; y: number; posun: number; id: number } | null = null;
  cif.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    /* v okně se netáhne: tam se klepe na postavičku */
    if (okno && okno.contains(e.target as Node)) return;
    zastav();
    tah = { uhel: uhelBodu(e), x: e.clientX, y: e.clientY, posun: 0, id: e.pointerId };
    try {
      cif.setPointerCapture(e.pointerId);
    } catch {
      /* ukazatel už není (třeba hned zrušený dotyk) — táhne se i bez zachycení */
    }
    cif.classList.add("tahne");
  });
  cif.addEventListener("pointermove", (e) => {
    if (!tah || e.pointerId !== tah.id) return;
    tah.posun = Math.max(tah.posun, Math.hypot(e.clientX - tah.x, e.clientY - tah.y));
    if (tah.posun < 4) return;
    rucne();
    const u = uhelBodu(e);
    const d = doPulky(u - tah.uhel, 360);
    tah.uhel = u;
    /* ciferník jde za prstem: otočit ho po směru = vrátit čas */
    nastav(cas - (d / 360) * DEN, true);
  });
  const pust = (e: PointerEvent) => {
    if (!tah || e.pointerId !== tah.id) return;
    const klepnuti = tah.posun < 4;
    tah = null;
    cif.classList.remove("tahne");
    if (!klepnuti) return;
    /* klepnutí na malého kami: ciferník dojede doprostřed jeho hodiny */
    const i = (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest<HTMLElement>("[data-ikona]");
    if (!i) return;
    rucne();
    const cil = stred(Number(i.dataset.k), z);
    jed(cas + doPulky(cil - kolem(cas), DEN), 1200, true);
  };
  cif.addEventListener("pointerup", pust);
  cif.addEventListener("pointercancel", (e) => {
    if (tah && e.pointerId === tah.id) {
      tah = null;
      cif.classList.remove("tahne");
    }
  });

  /* ——— Klávesnice ——— */
  cif.addEventListener("keydown", (e) => {
    const t = kolem(cas);
    let cil: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") cil = cas + 15;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") cil = cas - 15;
    else if (e.key === "PageUp") {
      const dal = Math.min(...z.map((zk) => kolem(zk - t) || DEN));
      cil = cas + dal + 0.5;
    } else if (e.key === "PageDown") {
      const zpet = Math.min(...z.map((zk) => kolem(t - zk) || DEN));
      cil = cas - zpet - 0.5;
    } else if (e.key === "Home") {
      e.preventDefault();
      return naTed();
    }
    if (cil === null) return;
    e.preventDefault();
    zastav();
    rucne();
    nastav(cil, true);
  });

  /* ——— Hodiny jdou samy ——— */
  nastav(cas, false);
  window.setInterval(() => {
    if (!zive || prehrava) return;
    const d = new Date();
    if (d.toDateString() !== dnes) {
      dnes = d.toDateString();
      ({ vychod, zapad } = slunce(d));
      z = znacky(vychod, zapad);
      rozmisti();
      popisKarty(kdo);
    }
    nastav(cas + doPulky(minutyPrahy(d) - kolem(cas), DEN), true);
  }, 15000);
}

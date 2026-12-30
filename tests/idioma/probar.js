// Pruebas de /lang.js (sin dependencias): node tests/idioma/probar.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const SRC = fs.readFileSync(path.join(__dirname, "..", "..", "lang.js"), "utf8");
function corre({ url, guardado, navegador }) {
  const u = new URL(url), store = {}, red = [];
  if (guardado) store.tuialista_lang = guardado;
  const ctx = {
    location: { search: u.search, pathname: u.pathname, hash: u.hash, replace: x => red.push(x) },
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { languages: navegador || [], language: (navegador || [""])[0] },
    document: { documentElement: {}, title: "original" }, URLSearchParams,
  };
  ctx.window = ctx;
  vm.runInNewContext(SRC, ctx);
  return { lang: store.tuialista_lang, title: ctx.document.title, redirige: red[0], html: ctx.document.documentElement.lang };
}
let fallas = 0;
function caso(nombre, got, want) {
  const ok = Object.keys(want).every(k => got[k] === want[k]);
  console.log((ok ? "ok   " : "FALLA") + " " + nombre + (ok ? "" : " → " + JSON.stringify(got)));
  if (!ok) fallas++;
}
caso("?lang= manda sobre lo guardado", corre({ url: "https://tuialista.com/catalogo/?lang=de", guardado: "es" }), { lang: "de", html: "de", title: "Agentenkatalog — TuIAlista" });
caso("lo guardado manda sobre el navegador", corre({ url: "https://tuialista.com/descargar/", guardado: "fr", navegador: ["de-DE"] }), { lang: "fr" });
caso("primera visita: idioma del navegador", corre({ url: "https://tuialista.com/activar/", navegador: ["pt-BR", "en"] }), { lang: "pt", title: "Como ativar seu agente — TuIAlista" });
caso("navegador en un idioma que no vendemos: inglés", corre({ url: "https://tuialista.com/", navegador: ["ja-JP"] }), { lang: "en" });
caso("segundo idioma del navegador si el primero no se vende", corre({ url: "https://tuialista.com/", navegador: ["ja", "it-IT"] }), { lang: "it" });
caso("guía en español → su traducción", corre({ url: "https://tuialista.com/guia/excel/", guardado: "it" }), { redirige: "/guia/excel/it/" });
caso("guía en español se queda para es", corre({ url: "https://tuialista.com/guia/excel/", guardado: "es" }), { redirige: undefined });
caso("las recetas no se redirigen", corre({ url: "https://tuialista.com/guia/excel/recetas/", guardado: "de" }), { redirige: undefined });
caso("página sin título traducido no se toca", corre({ url: "https://tuialista.com/herramientas/quien-te-debe/", guardado: "de" }), { title: "original" });
// Cada guía a la que se redirige existe en el repo.
const raiz = path.join(__dirname, "..", "..");
const m = SRC.match(/var GUIAS = \[([^\]]+)\]/);
const guias = m[1].match(/"([^"]+)"/g).map(s => s.slice(1, -1));
const faltan = [];
for (const g of guias) for (const l of ["en", "pt", "fr", "de", "it"])
  if (!fs.existsSync(path.join(raiz, "guia", g, l, "index.html"))) faltan.push(g + "/" + l);
caso("las 16 guías existen en los 5 idiomas", { faltan: faltan.join(",") }, { faltan: "" });
console.log(fallas ? `\n${fallas} falla(s)` : "\nTodas las pruebas pasaron");
process.exit(fallas ? 1 : 0);

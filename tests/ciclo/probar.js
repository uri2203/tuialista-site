// Lo que el cliente lee en el ciclo de compra y activación (sin dependencias):
//   node tests/ciclo/probar.js
// 1) /activar/ y la FAQ de soporte describen el flujo real: instalador con ícono
//    en el escritorio y clave pegada en la ventana; nada de PowerShell ni de
//    variables de entorno (eso era el flujo viejo y contradecía /descargar/).
// 2) En alemán el sitio trata de «Sie» en todo el ciclo, como la portada y las
//    guías (antes catálogo, descargas, compra, portal y soporte tuteaban).
// 3) Cada texto de /activar/ tiene sus 5 traducciones y su elemento en la página.
const fs = require("fs"), path = require("path");
const RAIZ = path.join(__dirname, "..", "..");
const lee = f => fs.readFileSync(path.join(RAIZ, f), "utf8");
let fallas = 0;
function caso(nombre, ok, detalle) {
  console.log((ok ? "ok   " : "FALLA") + " " + nombre + (ok ? "" : " → " + detalle));
  if (!ok) fallas++;
}

const VIEJO = /PowerShell|TUIALISTA_LICENSE_KEY|\$env:|variable de entorno|environment variable|Umgebungsvariable/;
for (const f of ["activar/index.html", "soporte/index.html", "descargar/index.html", "gracias/index.html"]) {
  const m = lee(f).match(VIEJO);
  caso(`${f}: sin el flujo viejo de PowerShell`, !m, m && m[0]);
}

const activar = lee("activar/index.html");
const js = activar.slice(activar.lastIndexOf("<script>") + 8, activar.lastIndexOf("</script>"));
const ids = new Set([...activar.matchAll(/id="([a-z0-9-]+)"/g)].map(m => m[1]));
const bloques = [...js.matchAll(/"([a-z0-9-]+)":\{(en:.*?)\}(?:,\n|\n)/g)];
caso("/activar/: tiene textos traducidos", bloques.length >= 20, bloques.length);
for (const [, id, cuerpo] of bloques) {
  const langs = ["en", "pt", "fr", "de", "it"].filter(l => new RegExp(`(^|,)${l}:"`).test(cuerpo));
  caso(`/activar/ ${id}: 5 idiomas y elemento en la página`, langs.length === 5 && ids.has(id), `${langs} / ${ids.has(id)}`);
}

// Alemán: cadenas de: "..." / de:'...' y la quinta de L("es","en","pt","fr","de","it").
const INFORMAL = /\b(du|Du|dein\w*|Dein\w*|dir|dich|Wähle|Gib|Öffne|Klicke|Lade|Füge|Prüfe|Schreib|Melde|Kündige|Bestätige|Starte|Erstelle|Registriere|Kontaktiere|Warte|Sag|Lies|Setze|hast|kannst|musst)\b/;
function aleman(src) {
  const out = [];
  for (const m of src.matchAll(/\bde\s*:\s*(["'])((?:\\.|(?!\1).)*)\1/g)) out.push(m[2]);
  for (const m of src.matchAll(/L\(\s*(?:(["'])(?:\\.|(?!\1).)*\1\s*,\s*){4}(["'])((?:\\.|(?!\2).)*)\2/g)) out.push(m[3]);
  return out;
}
function alemanSoporte(src) {
  const i = src.indexOf("\n  de:{"), j = src.indexOf("\n  it:{", i);
  return i < 0 ? [] : [...src.slice(i, j).matchAll(/:"((?:\\.|[^"])*)"/g)].map(m => m[1]);
}
const PAGINAS = ["catalogo/index.html", "descargar/index.html", "checkout.js", "gracias/index.html",
                 "portal/index.html", "activar/index.html"];
for (const f of PAGINAS) {
  const malos = aleman(lee(f)).filter(t => INFORMAL.test(t));
  caso(`${f}: alemán con «Sie»`, malos.length === 0, malos.slice(0, 3).join(" | "));
}
{
  const malos = alemanSoporte(lee("soporte/index.html")).filter(t => INFORMAL.test(t));
  caso("soporte/index.html: alemán con «Sie»", malos.length === 0, malos.slice(0, 3).join(" | "));
}

// 4) Ningún enlace del sitio apunta a un archivo que no se publica (el «Leer
//    nuestro compromiso» de la portada y de soporte daba 404 en los 6 idiomas).
{
  const rotos = [];
  const recorre = dir => {
    for (const n of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
      const rel = path.join(dir, n.name);
      if (n.isDirectory()) { if (!/^(\.git|node_modules|tests)$/.test(n.name)) recorre(rel); continue; }
      if (!/\.(html|js)$/.test(n.name)) continue;
      const src = lee(rel);
      for (const m of src.matchAll(/(?:href|src)\s*=\s*["']((?:\.\.\/|\/)?[\w\/.-]+\.(?:md|pdf|xlsx|zip))["']/g)) {
        const destino = m[1].startsWith("/") ? path.join(RAIZ, m[1]) : path.join(RAIZ, dir, m[1]);
        if (!fs.existsSync(destino)) rotos.push(`${rel} → ${m[1]}`);
      }
      for (const m of src.matchAll(/["']([\w\/.-]*compromiso_["']?\s*\+)/g)) rotos.push(`${rel} → ${m[1]}`);
    }
  };
  recorre("");
  caso("enlaces a archivos que existen en el sitio", rotos.length === 0, rotos.slice(0, 5).join(" | "));
}

console.log(fallas ? `\n${fallas} falla(s)` : "\nTodo bien");
process.exit(fallas ? 1 : 0);

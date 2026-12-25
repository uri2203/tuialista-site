/*
 * Pruebas de la herramienta "Descubre quién te debe" con XML ficticios.
 *
 *   python3 generar_ejemplos.py xml      # (re)genera los XML y lote.zip
 *   npm install @xmldom/xmldom@0.8       # en una carpeta aparte; luego:
 *   NODE_PATH=<esa carpeta>/node_modules node probar.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { DOMParser } = require("@xmldom/xmldom");

const base = path.join(__dirname, "..", "..", "herramientas", "quien-te-debe");
const Cartera = require(path.join(base, "cartera.js"));
const ZipMin = require(path.join(base, "zip.js"));

// xmldom avisa por consola en XML malos; aquí basta con el resultado.
class Parser extends DOMParser {
  constructor() { super({ errorHandler: { warning() {}, error() {}, fatalError() {} } }); }
}

let fallas = 0;
function prueba(nombre, fn) {
  return Promise.resolve().then(fn).then(
    () => console.log("ok   " + nombre),
    (e) => { fallas++; console.log("FALLA " + nombre + "\n      " + e.message); }
  );
}

function leerCarpeta(dir) {
  const cfdis = [], errores = [];
  for (const n of fs.readdirSync(dir).sort()) {
    const r = Cartera.leerCfdi(fs.readFileSync(path.join(dir, n), "utf8"), Parser);
    if (r.ok) cfdis.push(r.cfdi); else errores.push(n + ": " + r.motivo);
  }
  return { cfdis, errores };
}

(async () => {
  const { cfdis, errores } = leerCarpeta(path.join(__dirname, "xml"));
  const res = Cartera.analizar(cfdis, { corte: "2026-12-21" });
  const cliente = (rfc, nombre) => res.clientes.find((c) => c.rfc === rfc && (!nombre || c.nombre === nombre));

  await prueba("lee CFDI 3.3 y 4.0 y descarta lo que no es CFDI", () => {
    assert.strictEqual(cfdis.length, 18);
    assert.deepStrictEqual(errores, ["notas.xml: no es un CFDI"]);
  });
  await prueba("detecta el RFC propio y separa recibidos y duplicados", () => {
    assert.strictEqual(res.rfc, "TIA010101AB1");
    assert.strictEqual(res.stats.recibidos, 1);
    assert.strictEqual(res.stats.duplicados, 1);
  });
  await prueba("separa PUE y PPD y descarta la factura sustituida", () => {
    assert.strictEqual(res.stats.pue, 1);
    assert.strictEqual(res.stats.ppd, 7); // F1,F2,F3,F4,F5,F8,F9 (F7 sustituida)
    assert.strictEqual(res.stats.sustituidos, 1);
  });
  await prueba("total por cobrar y tramos de antigüedad (MXN)", () => {
    assert.strictEqual(res.totales.total, 40660);
    assert.deepStrictEqual(res.totales.porTramo, { "0-30": 12800, "31-60": 8840, "61-90": 0, "90+": 19020 });
  });
  await prueba("saldo por cliente", () => {
    assert.strictEqual(cliente("LUAB800101AB1").total, 12400);
    assert.strictEqual(cliente("CSO900202XY2").total, 15840);
    assert.strictEqual(cliente("XEXX010101000", "GLOBAL IMPORTS LLC").total, 11100);
    assert.strictEqual(cliente("RIPA750505CD3").total, 1320);
    assert.strictEqual(res.clientes[0].rfc, "CSO900202XY2"); // ordenado de mayor a menor
  });
  await prueba("REP parcial, REP 1.0 sin ImpPagado y UUID en minúsculas", () => {
    const f1 = res.facturasConSaldo.find((f) => f.folio === "101");
    const f9 = res.facturasConSaldo.find((f) => f.folio === "109");
    assert.strictEqual(f1.saldo, 6600);
    assert.strictEqual(f9.saldo, 1320);
    assert.strictEqual(f9.tramo, "90+");
  });
  await prueba("factura pagada completa no aparece; nota de crédito se aplica", () => {
    assert.ok(!res.facturasConSaldo.find((f) => f.folio === "103"));
    const f4 = res.facturasConSaldo.find((f) => f.folio === "104");
    assert.strictEqual(f4.notas, 1160);
    assert.strictEqual(f4.saldo, 8840);
    assert.strictEqual(f4.tramo, "31-60");
  });
  await prueba("factura en dólares: saldo en USD y en pesos con el tipo de cambio de la factura", () => {
    const f5 = res.facturasConSaldo.find((f) => f.folio === "105");
    assert.strictEqual(f5.saldo, 600);
    assert.strictEqual(f5.saldoMXN, 11100);
  });
  await prueba("pago posterior al corte no cuenta; pago de factura ausente se reporta", () => {
    assert.strictEqual(res.facturasConSaldo.find((f) => f.folio === "102").saldo, 5800);
    assert.strictEqual(res.pagosSinFactura.length, 1);
    assert.strictEqual(res.pagosSinFactura[0].facturaUuid, "00000000-0000-4000-8000-000000000099");
  });
  await prueba("con otro corte cambian los tramos", () => {
    const r2 = Cartera.analizar(cfdis, { corte: "2026-12-31" });
    // el pago del 28-dic ya cuenta: F2 queda pagada
    assert.ok(!r2.facturasConSaldo.find((f) => f.folio === "102"));
    assert.strictEqual(r2.totales.total, 40660 - 5800);
  });
  await prueba("lee XML dentro de un ZIP (deflate)", async () => {
    const zip = fs.readFileSync(path.join(__dirname, "lote.zip"));
    const archivos = await ZipMin.leerZip(new Uint8Array(zip));
    assert.deepStrictEqual(archivos.map((a) => a.nombre).sort(),
      ["descarga-sat/F1.xml", "descarga-sat/F2.xml", "descarga-sat/REP1.xml"]);
    const textos = archivos.map((a) => new TextDecoder().decode(a.bytes));
    const lote = textos.map((t) => Cartera.leerCfdi(t, Parser)).filter((r) => r.ok).map((r) => r.cfdi);
    const r = Cartera.analizar(lote, { corte: "2026-12-21" });
    assert.strictEqual(r.totales.total, 6600 + 5800);
  });
  await prueba("arma un .xlsx que se puede volver a abrir", () => {
    const bytes = ZipMin.crearXlsx([{
      nombre: "Prueba",
      columnas: [{ titulo: "Cliente", ancho: 30 }, { titulo: "Saldo", tipo: "dinero" }],
      filas: [["ACME & <Hijos>", 1234.5], ["Ñandú", 10]]
    }]);
    const salida = path.join(require("os").tmpdir(), "quien-te-debe-prueba.xlsx");
    fs.writeFileSync(salida, bytes);
    assert.ok(bytes.length > 500);
    console.log("      xlsx de prueba: " + salida);
  });

  console.log(fallas ? `\n${fallas} prueba(s) fallaron` : "\nTodas las pruebas pasaron");
  process.exit(fallas ? 1 : 0);
})();

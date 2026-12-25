/*
 * Descubre quién te debe — lógica de cartera desde XML de CFDI.
 *
 * Todo corre en el navegador del usuario: este archivo no hace ninguna
 * petición de red. Recibe el texto de los XML y devuelve la cartera.
 *
 * Lee CFDI 3.3 y 4.0 (y complementos de pago 1.0 y 2.0):
 *   - Facturas de ingreso emitidas, separadas en PUE y PPD.
 *   - Complementos de pago (REP) cruzados por UUID contra las facturas PPD.
 *   - Notas de crédito (egreso relacionado 01, 03 o 07) aplicadas a su factura.
 *   - CFDI sustituidos (relación 04): el CFDI viejo se descarta.
 * No puede saber si un CFDI se canceló ante el SAT: el XML no lo dice.
 *
 * Funciona igual en Node (pruebas) pasando un DOMParser.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Cartera = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var TRAMOS = ["0-30", "31-60", "61-90", "90+"];
  var RFC_GENERICOS = { XAXX010101000: true, XEXX010101000: true };
  var REL_REDUCEN = { "01": "nota de crédito", "03": "devolución", "07": "aplicación de anticipo" };

  // ---------------------------------------------------------------- XML
  function local(n) {
    var name = n.localName || n.nodeName || "";
    var i = name.indexOf(":");
    return i >= 0 ? name.slice(i + 1) : name;
  }
  function kids(el, name) {
    var out = [];
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && local(c) === name) out.push(c);
    }
    return out;
  }
  function kid(el, name) { return kids(el, name)[0] || null; }
  function deep(el, name) {
    var all = el.getElementsByTagName("*");
    for (var i = 0; i < all.length; i++) if (local(all[i]) === name) return all[i];
    return null;
  }
  function deepAll(el, name) {
    var out = [], all = el.getElementsByTagName("*");
    for (var i = 0; i < all.length; i++) if (local(all[i]) === name) out.push(all[i]);
    return out;
  }
  function attr(el, name) {
    if (!el) return "";
    var v = el.getAttribute(name);
    return v == null ? "" : String(v).trim();
  }
  function num(v) {
    if (v === "" || v == null) return NaN;
    var n = parseFloat(String(v).replace(/,/g, ""));
    return isFinite(n) ? n : NaN;
  }
  function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function day(s) {
    // "2026-10-05T12:30:00" -> "2026-10-05"
    var m = /^(\d{4}-\d{2}-\d{2})/.exec(s || "");
    return m ? m[1] : "";
  }
  function dayNum(d) {
    // días desde 1970 en UTC, para restar fechas sin líos de zona horaria
    var p = d.split("-");
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
  }

  /**
   * Lee un XML de CFDI. Devuelve {ok:true, cfdi} o {ok:false, motivo}.
   * DOMParserImpl: window.DOMParser en el navegador; xmldom en Node.
   */
  function leerCfdi(texto, DOMParserImpl) {
    if (typeof texto !== "string" || !texto) return { ok: false, motivo: "archivo vacío" };
    texto = texto.replace(/^\uFEFF/, "").replace(/^\s+/, "");
    var doc;
    try {
      doc = new DOMParserImpl().parseFromString(texto, "application/xml");
    } catch (e) {
      return { ok: false, motivo: "XML ilegible" };
    }
    if (!doc || !doc.documentElement) return { ok: false, motivo: "XML ilegible" };
    if (doc.getElementsByTagName("parsererror").length) return { ok: false, motivo: "XML ilegible" };
    var c = doc.documentElement;
    if (local(c) !== "Comprobante") return { ok: false, motivo: "no es un CFDI" };

    var version = attr(c, "Version");
    if (!version) {
      return { ok: false, motivo: attr(c, "version") ? "CFDI " + attr(c, "version") + " (solo se leen 3.3 y 4.0)" : "no es un CFDI" };
    }
    if (version !== "3.3" && version !== "4.0") return { ok: false, motivo: "CFDI " + version + " (solo se leen 3.3 y 4.0)" };

    var tfd = deep(c, "TimbreFiscalDigital");
    var emisor = kid(c, "Emisor"), receptor = kid(c, "Receptor");
    var moneda = (attr(c, "Moneda") || "MXN").toUpperCase();
    var tc = num(attr(c, "TipoCambio"));
    if (moneda === "MXN") tc = 1;

    var cfdi = {
      uuid: attr(tfd, "UUID").toUpperCase(),
      version: version,
      tipo: attr(c, "TipoDeComprobante").toUpperCase(),
      serie: attr(c, "Serie"),
      folio: attr(c, "Folio"),
      fecha: day(attr(c, "Fecha")),
      total: num(attr(c, "Total")),
      moneda: moneda,
      tipoCambio: tc,
      metodoPago: attr(c, "MetodoPago").toUpperCase(),
      emisorRfc: attr(emisor, "Rfc").toUpperCase(),
      emisorNombre: attr(emisor, "Nombre"),
      receptorRfc: attr(receptor, "Rfc").toUpperCase(),
      receptorNombre: attr(receptor, "Nombre"),
      relaciones: [],
      pagos: []
    };

    // CFDI 3.3: un nodo CfdiRelacionados; CFDI 4.0: puede haber varios.
    kids(c, "CfdiRelacionados").forEach(function (rel) {
      var uuids = kids(rel, "CfdiRelacionado").map(function (x) { return attr(x, "UUID").toUpperCase(); }).filter(Boolean);
      if (uuids.length) cfdi.relaciones.push({ tipo: attr(rel, "TipoRelacion"), uuids: uuids });
    });

    // Complemento de pago 1.0 (pago10) o 2.0 (pago20).
    if (cfdi.tipo === "P") {
      var comp = kid(c, "Complemento") || c;
      deepAll(comp, "Pagos").forEach(function (pagosNode) {
        kids(pagosNode, "Pago").forEach(function (p) {
          var pago = {
            fecha: day(attr(p, "FechaPago")),
            moneda: (attr(p, "MonedaP") || "MXN").toUpperCase(),
            tipoCambio: num(attr(p, "TipoCambioP")),
            monto: num(attr(p, "Monto")),
            docs: []
          };
          if (pago.moneda === "MXN") pago.tipoCambio = 1;
          var drs = kids(p, "DoctoRelacionado");
          drs.forEach(function (d) {
            var imp = num(attr(d, "ImpPagado"));
            var monedaDR = (attr(d, "MonedaDR") || pago.moneda).toUpperCase();
            // Pagos 1.0 permitía omitir ImpPagado cuando hay un solo documento
            // en la misma moneda: entonces vale el Monto del pago.
            if (isNaN(imp) && drs.length === 1 && monedaDR === pago.moneda) imp = pago.monto;
            pago.docs.push({
              uuid: attr(d, "IdDocumento").toUpperCase(),
              moneda: monedaDR,
              impPagado: imp,
              saldoAnterior: num(attr(d, "ImpSaldoAnt")),
              saldoInsoluto: num(attr(d, "ImpSaldoInsoluto")),
              parcialidad: parseInt(attr(d, "NumParcialidad"), 10) || 0
            });
          });
          cfdi.pagos.push(pago);
        });
      });
    }
    return { ok: true, cfdi: cfdi };
  }

  function tramo(dias) {
    if (dias <= 30) return "0-30";
    if (dias <= 60) return "31-60";
    if (dias <= 90) return "61-90";
    return "90+";
  }

  function hoyISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1), dd = String(d.getDate());
    return d.getFullYear() + "-" + (m.length < 2 ? "0" + m : m) + "-" + (dd.length < 2 ? "0" + dd : dd);
  }

  /**
   * Arma la cartera.
   * cfdis: lista de objetos que devuelve leerCfdi(...).cfdi
   * opciones: { rfc: RFC propio (opcional, se detecta), corte: "AAAA-MM-DD" }
   */
  function analizar(cfdis, opciones) {
    opciones = opciones || {};
    var corte = opciones.corte || hoyISO();
    var nCorte = dayNum(corte);
    var avisos = [];
    function aviso(tipo, mensaje, uuid) { avisos.push({ tipo: tipo, mensaje: mensaje, uuid: uuid || "" }); }

    var stats = {
      leidos: cfdis.length, duplicados: 0, sinTimbre: 0, recibidos: 0,
      ingresos: 0, pue: 0, ppd: 0, sinMetodo: 0, pagos: 0, egresos: 0,
      sustituidos: 0, posterioresAlCorte: 0, otros: 0
    };

    // 1) Quitar duplicados por UUID.
    var porUuid = {}, unicos = [];
    cfdis.forEach(function (x) {
      if (!x.uuid) { stats.sinTimbre++; return; }
      if (porUuid[x.uuid]) { stats.duplicados++; return; }
      porUuid[x.uuid] = x;
      unicos.push(x);
    });

    // 2) RFC propio: el que más facturas de ingreso emitió (o el que se elija).
    var conteo = {};
    unicos.forEach(function (x) {
      if (!x.emisorRfc) return;
      var k = x.emisorRfc;
      if (!conteo[k]) conteo[k] = { rfc: k, nombre: x.emisorNombre, ingresos: 0, cfdis: 0 };
      conteo[k].cfdis++;
      if (x.tipo === "I") conteo[k].ingresos++;
    });
    var emisores = Object.keys(conteo).map(function (k) { return conteo[k]; })
      .sort(function (a, b) { return (b.ingresos - a.ingresos) || (b.cfdis - a.cfdis); });
    var rfc = (opciones.rfc || (emisores[0] && emisores[0].rfc) || "").toUpperCase();
    var nombrePropio = conteo[rfc] ? conteo[rfc].nombre : "";

    var emitidos = unicos.filter(function (x) {
      if (x.emisorRfc === rfc) return true;
      stats.recibidos++;
      return false;
    });

    // 3) CFDI sustituidos (relación 04): el viejo ya no cuenta.
    var sustituido = {};
    emitidos.forEach(function (x) {
      x.relaciones.forEach(function (r) {
        if (r.tipo === "04") r.uuids.forEach(function (u) { sustituido[u] = x.uuid; });
      });
    });

    // 4) Facturas de ingreso.
    var facturas = {}, listaFacturas = [];
    emitidos.forEach(function (x) {
      if (x.tipo !== "I") return;
      if (sustituido[x.uuid]) { stats.sustituidos++; return; }
      if (dayNum(x.fecha || corte) > nCorte) { stats.posterioresAlCorte++; return; }
      stats.ingresos++;
      var metodo = x.metodoPago;
      if (metodo === "PUE") stats.pue++;
      else if (metodo === "PPD") stats.ppd++;
      else {
        stats.sinMetodo++;
        aviso("sin-metodo", "Factura sin método de pago; se tomó como pagada al emitirse (PUE).", x.uuid);
        metodo = "PUE";
      }
      if (isNaN(x.total)) { aviso("sin-total", "Factura sin total legible; no se incluyó.", x.uuid); return; }
      var f = {
        uuid: x.uuid, serie: x.serie, folio: x.folio, fecha: x.fecha,
        clienteRfc: x.receptorRfc, clienteNombre: x.receptorNombre,
        moneda: x.moneda, tipoCambio: x.tipoCambio, metodo: metodo,
        total: x.total, pagado: 0, notas: 0, saldo: 0,
        pagos: [], saldoSegunRep: NaN, parcialidadMax: 0
      };
      facturas[x.uuid] = f;
      listaFacturas.push(f);
    });

    // 5) Complementos de pago, cruzados por UUID.
    var pagosSinFactura = [], pagosAplicados = [];
    emitidos.forEach(function (x) {
      if (x.tipo !== "P") return;
      if (sustituido[x.uuid]) { stats.sustituidos++; return; }
      stats.pagos++;
      x.pagos.forEach(function (p) {
        var fechaPago = p.fecha || x.fecha;
        if (fechaPago && dayNum(fechaPago) > nCorte) return; // pago posterior al corte
        p.docs.forEach(function (d) {
          var f = facturas[d.uuid];
          var registro = {
            repUuid: x.uuid, facturaUuid: d.uuid, fecha: fechaPago,
            clienteRfc: x.receptorRfc, clienteNombre: x.receptorNombre,
            moneda: d.moneda, importe: d.impPagado, parcialidad: d.parcialidad
          };
          if (!f) { pagosSinFactura.push(registro); return; }
          if (isNaN(d.impPagado)) {
            aviso("pago-ilegible", "Un complemento de pago no trae el importe pagado de esta factura.", d.uuid);
            return;
          }
          var importe = d.impPagado;
          if (d.moneda !== f.moneda) {
            // Raro: convertir con los tipos de cambio que traen los XML.
            var tcDoc = d.moneda === "MXN" ? 1 : NaN;
            if (d.moneda === p.moneda) tcDoc = p.tipoCambio;
            importe = (importe * tcDoc) / f.tipoCambio;
            if (isNaN(importe)) { aviso("pago-moneda", "Pago en otra moneda sin tipo de cambio; no se aplicó.", d.uuid); return; }
          }
          if (f.metodo === "PUE") {
            aviso("pue-con-pago", "Factura PUE con complemento de pago; se tomó como pagada al emitirse.", f.uuid);
            return;
          }
          f.pagado += importe;
          f.pagos.push(registro);
          pagosAplicados.push(registro);
          if (d.parcialidad >= f.parcialidadMax && !isNaN(d.saldoInsoluto)) {
            f.parcialidadMax = d.parcialidad;
            f.saldoSegunRep = d.saldoInsoluto;
          }
        });
      });
    });

    // 6) Notas de crédito, devoluciones y aplicación de anticipos.
    var notasSinAplicar = [];
    var egresos = emitidos.filter(function (x) { return x.tipo === "E"; });
    // primero se calculan saldos después de pagos
    listaFacturas.forEach(function (f) { f.saldo = f.metodo === "PUE" ? 0 : f.total - f.pagado; });
    egresos.forEach(function (x) {
      if (sustituido[x.uuid]) { stats.sustituidos++; return; }
      if (dayNum(x.fecha || corte) > nCorte) { stats.posterioresAlCorte++; return; }
      stats.egresos++;
      var restante = x.total;
      var aplicada = false;
      x.relaciones.forEach(function (r) {
        if (!REL_REDUCEN[r.tipo]) return;
        r.uuids.forEach(function (u) {
          var f = facturas[u];
          if (!f || restante <= 0.005) return;
          aplicada = true;
          if (f.metodo === "PUE") return; // ya estaba pagada
          var tcNota = x.moneda === f.moneda ? 1 : (x.tipoCambio / f.tipoCambio);
          var enMonedaFactura = restante * tcNota;
          var aplicar = Math.min(enMonedaFactura, Math.max(f.saldo, 0));
          if (isNaN(aplicar) || aplicar <= 0) return;
          f.notas += aplicar;
          f.saldo -= aplicar;
          restante -= aplicar / tcNota;
        });
      });
      if (!aplicada) {
        notasSinAplicar.push({
          uuid: x.uuid, fecha: x.fecha, clienteRfc: x.receptorRfc, clienteNombre: x.receptorNombre,
          moneda: x.moneda, total: x.total,
          motivo: x.relaciones.length ? "su factura no está en los XML que subiste" : "no dice a qué factura se aplica"
        });
      } else if (restante > 0.01 && x.relaciones.some(function (r) {
        return REL_REDUCEN[r.tipo] && r.uuids.some(function (u) { return facturas[u] && facturas[u].metodo === "PPD"; });
      })) {
        aviso("nota-excede", "Una nota de crédito es mayor que el saldo de su factura; el sobrante no se aplicó.", x.uuid);
      }
    });

    emitidos.forEach(function (x) { if (x.tipo === "T" || x.tipo === "N") stats.otros++; });

    // 7) Saldos y antigüedad.
    var conSaldo = [];
    var totales = { porTramo: {}, total: 0, facturas: 0, sinConvertir: [] };
    TRAMOS.forEach(function (t) { totales.porTramo[t] = 0; });
    var clientes = {};

    listaFacturas.forEach(function (f) {
      if (f.metodo !== "PPD") return;
      f.saldo = r2(f.saldo);
      f.pagado = r2(f.pagado);
      f.notas = r2(f.notas);
      if (f.saldo < -0.01) {
        aviso("sobrepago", "Los pagos superan el total de la factura (saldo a favor del cliente de " + (-f.saldo).toFixed(2) + " " + f.moneda + ").", f.uuid);
        f.saldo = 0;
      }
      if (!isNaN(f.saldoSegunRep) && Math.abs(f.saldoSegunRep - f.saldo) > 1 && f.notas === 0) {
        aviso("rep-difiere", "El último complemento de pago dice que quedan " + f.saldoSegunRep.toFixed(2) + " " + f.moneda + " y aquí salen " + f.saldo.toFixed(2) + ". Puede faltar un complemento en la carpeta.", f.uuid);
      }
      if (f.saldo <= 0.01) { f.saldo = 0; return; }

      f.dias = nCorte - dayNum(f.fecha);
      f.tramo = tramo(f.dias);
      f.saldoMXN = f.moneda === "MXN" ? f.saldo : r2(f.saldo * f.tipoCambio);
      if (isNaN(f.saldoMXN)) {
        totales.sinConvertir.push(f);
        aviso("sin-tipo-cambio", "Factura en " + f.moneda + " sin tipo de cambio; no se sumó a los totales en pesos.", f.uuid);
      }
      conSaldo.push(f);
      if (isNaN(f.saldoMXN)) return;

      totales.porTramo[f.tramo] += f.saldoMXN;
      totales.total += f.saldoMXN;
      totales.facturas++;

      var generico = RFC_GENERICOS[f.clienteRfc];
      var clave = generico ? f.clienteRfc + "|" + (f.clienteNombre || "").toUpperCase() : f.clienteRfc;
      var cl = clientes[clave];
      if (!cl) {
        cl = clientes[clave] = {
          rfc: f.clienteRfc, nombre: f.clienteNombre, generico: !!generico,
          porTramo: {}, total: 0, facturas: 0, masAntigua: f.fecha, diasMax: 0
        };
        TRAMOS.forEach(function (t) { cl.porTramo[t] = 0; });
      }
      cl.porTramo[f.tramo] += f.saldoMXN;
      cl.total += f.saldoMXN;
      cl.facturas++;
      if (f.fecha < cl.masAntigua) cl.masAntigua = f.fecha;
      if (f.dias > cl.diasMax) cl.diasMax = f.dias;
      if (!cl.nombre && f.clienteNombre) cl.nombre = f.clienteNombre;
    });

    var listaClientes = Object.keys(clientes).map(function (k) {
      var c = clientes[k];
      c.total = r2(c.total);
      TRAMOS.forEach(function (t) { c.porTramo[t] = r2(c.porTramo[t]); });
      return c;
    }).sort(function (a, b) { return b.total - a.total; });

    totales.total = r2(totales.total);
    TRAMOS.forEach(function (t) { totales.porTramo[t] = r2(totales.porTramo[t]); });

    conSaldo.sort(function (a, b) { return (b.dias - a.dias) || (b.saldo - a.saldo); });

    if (!rfc) aviso("sin-emisor", "No encontré facturas emitidas en los archivos.");
    if (stats.ppd === 0 && stats.ingresos > 0) {
      aviso("sin-ppd", "Todas las facturas son PUE (pagadas al emitirse), así que no hay saldos pendientes que calcular.");
    }

    return {
      rfc: rfc, nombre: nombrePropio, corte: corte, emisores: emisores,
      stats: stats, totales: totales, clientes: listaClientes,
      facturasConSaldo: conSaldo, pagosAplicados: pagosAplicados,
      pagosSinFactura: pagosSinFactura, notasSinAplicar: notasSinAplicar,
      avisos: avisos, tramos: TRAMOS.slice()
    };
  }

  return { leerCfdi: leerCfdi, analizar: analizar, TRAMOS: TRAMOS, hoyISO: hoyISO };
});

/*
 * Descubre quién te debe — interfaz.
 *
 * Los XML se leen con FileReader/Blob dentro del navegador y se procesan con
 * cartera.js. Ningún dato de los XML se envía por la red. La única petición que
 * esta página puede hacer es guardar el correo y el consentimiento cuando el
 * usuario lo deja para bajar el reporte (CONFIG.leadsEndpoint), y la
 * política CSP de index.html no le permite conectarse a otro lado.
 */
(function () {
  "use strict";

  var CONFIG = {
    // Ruta del núcleo que guarda SOLO {correo, acepta_correos, fuente} (uri2203/tuialista,
    // POST /api/leads). Vacío = no se envía nada. Debe estar en connect-src de la CSP.
    leadsEndpoint: "https://tuialista-xrtd.onrender.com/api/leads",
    fuente: "quien-te-debe",
    textoCasilla: "Quiero recibir consejos de cobranza y novedades de TuIAlista por correo. Me puedo dar de baja cuando quiera.",
    avisoUrl: "/legal/privacidad/",
    claveDesbloqueo: "tuialista_qtd_reporte"
  };

  var $ = function (id) { return document.getElementById(id); };
  var estado = { cfdis: [], errores: [], archivos: 0, res: null };

  // ------------------------------------------------------------ formato
  var fmtMXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
  var fmtNum = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function nombreCliente(c) {
    if (c.generico && c.rfc === "XAXX010101000") return (c.nombre || "Público en general") + " (público en general)";
    if (c.generico) return (c.nombre || "Cliente extranjero") + " (extranjero)";
    return c.nombre || c.rfc;
  }

  // ------------------------------------------------------------ lectura de archivos
  function juntarDeEntrada(entry, out) {
    // Recorre carpetas arrastradas (webkitGetAsEntry).
    return new Promise(function (resolve) {
      if (entry.isFile) {
        entry.file(function (f) { out.push(f); resolve(); }, function () { resolve(); });
      } else if (entry.isDirectory) {
        var lector = entry.createReader();
        var todas = [];
        (function leerLote() {
          lector.readEntries(function (lote) {
            if (!lote.length) {
              Promise.all(todas.map(function (e) { return juntarDeEntrada(e, out); })).then(resolve);
            } else { todas = todas.concat(Array.prototype.slice.call(lote)); leerLote(); }
          }, function () { resolve(); });
        })();
      } else resolve();
    });
  }

  function textoDeArchivo(f) {
    if (f.text) return f.text();
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = rej;
      r.readAsText(f, "utf-8");
    });
  }
  function bytesDeArchivo(f) {
    if (f.arrayBuffer) return f.arrayBuffer();
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = rej;
      r.readAsArrayBuffer(f);
    });
  }

  function procesarArchivos(files) {
    var lista = Array.prototype.filter.call(files, function (f) { return /\.(xml|zip)$/i.test(f.name); });
    if (!lista.length) {
      mostrarProgreso("No encontré archivos .xml ni .zip en lo que elegiste.", true);
      return;
    }
    estado.cfdis = []; estado.errores = []; estado.archivos = 0; estado.res = null;
    $("sel-rfc").innerHTML = "";
    $("resultados").hidden = true;
    var hechos = 0;
    var dec = new TextDecoder("utf-8");

    function agregarTexto(nombre, texto) {
      estado.archivos++;
      var r = Cartera.leerCfdi(texto, DOMParser);
      if (r.ok) estado.cfdis.push(r.cfdi);
      else estado.errores.push({ nombre: nombre, motivo: r.motivo });
    }

    var cadena = Promise.resolve();
    lista.forEach(function (f) {
      cadena = cadena.then(function () {
        var p;
        if (/\.zip$/i.test(f.name)) {
          p = bytesDeArchivo(f).then(function (ab) { return ZipMin.leerZip(new Uint8Array(ab)); })
            .then(function (entradas) {
              entradas.forEach(function (e) { agregarTexto(f.name + " › " + e.nombre, dec.decode(e.bytes)); });
            });
        } else {
          p = textoDeArchivo(f).then(function (t) { agregarTexto(f.name, t); });
        }
        return p.catch(function (err) {
          estado.errores.push({ nombre: f.name, motivo: (err && err.message) || "no se pudo leer" });
        }).then(function () {
          hechos++;
          if (hechos % 25 === 0 || hechos === lista.length) {
            mostrarProgreso("Leyendo… " + hechos + " de " + lista.length + " archivos");
            return new Promise(function (r) { setTimeout(r, 0); }); // deja respirar a la página
          }
        });
      });
    });
    cadena.then(function () {
      if (!estado.cfdis.length) {
        mostrarProgreso("No encontré CFDI 3.3 o 4.0 en esos archivos." +
          (estado.errores.length ? " Ejemplo: " + estado.errores[0].nombre + " (" + estado.errores[0].motivo + ")." : ""), true);
        return;
      }
      mostrarProgreso("");
      recalcular();
    });
  }

  function mostrarProgreso(txt, esError) {
    var el = $("progreso");
    el.textContent = txt;
    el.className = "progreso" + (esError ? " error" : "");
  }

  // ------------------------------------------------------------ cálculo y vista previa
  function recalcular() {
    var rfc = $("sel-rfc").value || undefined;
    var corte = $("corte").value || Cartera.hoyISO();
    estado.res = Cartera.analizar(estado.cfdis, { rfc: rfc, corte: corte });
    pintar(estado.res);
  }

  function pintar(res) {
    $("resultados").hidden = false;

    // Selector de RFC si hay varios emisores con facturas.
    var conIngresos = res.emisores.filter(function (e) { return e.ingresos > 0; });
    var sel = $("sel-rfc");
    if (conIngresos.length > 1) {
      $("caja-rfc").hidden = false;
      if (sel.options.length !== conIngresos.length) {
        sel.innerHTML = conIngresos.map(function (e) {
          return '<option value="' + esc(e.rfc) + '">' + esc(e.rfc + " · " + (e.nombre || "") + " (" + e.ingresos + " facturas)") + "</option>";
        }).join("");
      }
      sel.value = res.rfc;
    } else {
      $("caja-rfc").hidden = true;
    }

    $("r-empresa").textContent = res.nombre ? res.nombre + " · " + res.rfc : res.rfc;
    $("r-corte").textContent = res.corte;
    $("k-total").textContent = fmtMXN.format(res.totales.total);
    $("k-90").textContent = fmtMXN.format(res.totales.porTramo["90+"]);
    $("k-clientes").textContent = String(res.clientes.length);
    $("k-facturas").textContent = String(res.totales.facturas);

    // Barras por tramo
    var max = Math.max.apply(null, res.tramos.map(function (t) { return res.totales.porTramo[t]; }).concat([1]));
    $("tramos").innerHTML = res.tramos.map(function (t) {
      var v = res.totales.porTramo[t];
      var pct = Math.round((v / max) * 100);
      return '<div class="tramo"><span class="t-et">' + esc(t) + ' días</span>' +
        '<span class="t-barra"><i class="t-' + (t === "90+" ? "rojo" : t === "61-90" ? "ambar" : "ok") + '" style="width:' + pct + '%"></i></span>' +
        '<span class="t-val">' + esc(fmtMXN.format(v)) + "</span></div>";
    }).join("");

    // Top 10 clientes
    var top = res.clientes.slice(0, 10);
    $("tabla-clientes").innerHTML = top.length ? top.map(function (c) {
      return "<tr><td><b>" + esc(nombreCliente(c)) + '</b><small>' + esc(c.rfc) + " · " + c.facturas + " factura" + (c.facturas === 1 ? "" : "s") + "</small></td>" +
        res.tramos.map(function (t) {
          var v = c.porTramo[t];
          return '<td class="n' + (t === "90+" && v > 0 ? " rojo" : "") + '">' + (v ? esc(fmtMXN.format(v)) : "—") + "</td>";
        }).join("") +
        '<td class="n"><b>' + esc(fmtMXN.format(c.total)) + "</b></td></tr>";
    }).join("") : '<tr><td colspan="6">Ningún cliente tiene saldo pendiente a esta fecha.</td></tr>';
    var resto = res.clientes.length - top.length;
    $("mas-clientes").textContent = resto > 0
      ? "Y " + resto + " cliente" + (resto === 1 ? "" : "s") + " más en el reporte completo."
      : "";

    // Qué se leyó
    var s = res.stats;
    function pl(n, uno, varios) { return n + " " + (n === 1 ? uno : varios); }
    var leido = [
      pl(estado.archivos, "archivo leído", "archivos leídos") + ", " + pl(s.ingresos, "factura emitida", "facturas emitidas") +
        " a la fecha de corte (" + s.ppd + " PPD y " + s.pue + " PUE)",
      pl(s.pagos, "complemento de pago", "complementos de pago") + " y " + pl(s.egresos, "nota de crédito", "notas de crédito")
    ];
    if (s.recibidos) leido.push(pl(s.recibidos, "CFDI recibido o de otro RFC, que no cuenta", "CFDI recibidos o de otro RFC, que no cuentan"));
    if (s.duplicados) leido.push(pl(s.duplicados, "duplicado que se contó una sola vez", "duplicados que se contaron una sola vez"));
    if (s.sustituidos) leido.push(pl(s.sustituidos, "CFDI sustituido por otro, que no cuenta", "CFDI sustituidos por otro, que no cuentan"));
    if (s.posterioresAlCorte) leido.push(pl(s.posterioresAlCorte, "CFDI con fecha posterior al corte", "CFDI con fecha posterior al corte"));
    if (estado.errores.length) leido.push(pl(estado.errores.length, "archivo que no es CFDI 3.3 o 4.0", "archivos que no son CFDI 3.3 o 4.0"));
    $("leido").innerHTML = leido.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");

    var revisar = res.avisos.length + res.pagosSinFactura.length + res.notasSinAplicar.length;
    $("revisar").textContent = revisar
      ? pl(revisar, "detalle", "detalles") + " para revisar, como pagos de facturas que no subiste o notas sin aplicar. Vienen en la hoja «Revisar» del reporte."
      : "";

    actualizarDescarga();
  }

  // ------------------------------------------------------------ reporte
  function hojasReporte(res) {
    var T = res.tramos;
    var s = res.stats;
    function n(x) { return { v: x, tipo: "numero" }; }
    var resumen = [
      ["Empresa", res.nombre || ""],
      ["RFC", res.rfc],
      ["Fecha de corte", res.corte],
      ["Total por cobrar (MXN)", res.totales.total]
    ].concat(T.map(function (t) { return ["Saldo " + t + " días (MXN)", res.totales.porTramo[t]]; }))
      .concat([
        ["Clientes con saldo", n(res.clientes.length)],
        ["Facturas con saldo", n(res.totales.facturas)],
        ["", ""],
        ["Archivos leídos", n(estado.archivos)],
        ["Facturas emitidas (a la fecha de corte)", n(s.ingresos)],
        ["  PPD (pago en parcialidades o diferido)", n(s.ppd)],
        ["  PUE (pagadas al emitirse)", n(s.pue)],
        ["Complementos de pago", n(s.pagos)],
        ["Notas de crédito", n(s.egresos)],
        ["CFDI sustituidos (no cuentan)", n(s.sustituidos)],
        ["Duplicados", n(s.duplicados)],
        ["CFDI recibidos o de otro RFC (no cuentan)", n(s.recibidos)],
        ["", ""],
        ["Cómo se calculó", "Saldo = total de la factura PPD − pagos de sus complementos (por UUID) − notas de crédito relacionadas."],
        ["", "La antigüedad se cuenta desde la fecha de la factura, porque el XML no trae fecha de vencimiento."],
        ["", "Las facturas PUE se toman como pagadas. Los saldos en otra moneda se pasan a pesos con el tipo de cambio de la factura."],
        ["", "El XML no dice si una factura se canceló ante el SAT: si subiste canceladas, aparecen como saldo."],
        ["", "Hecho en tu navegador con la herramienta gratis de TuIAlista (tuialista.com). Tus XML no se enviaron a ningún servidor."]
      ]);

    var porCliente = res.clientes.map(function (c) {
      return [c.rfc, nombreCliente(c), c.facturas].concat(T.map(function (t) { return c.porTramo[t]; }))
        .concat([c.total, c.masAntigua, c.diasMax]);
    });

    var facturas = res.facturasConSaldo.map(function (f) {
      return [f.clienteRfc, f.clienteNombre, f.serie, f.folio, f.uuid, f.fecha, f.dias, f.tramo, f.moneda,
        f.total, f.pagado, f.notas, f.saldo, f.moneda === "MXN" ? 1 : f.tipoCambio,
        isNaN(f.saldoMXN) ? "" : f.saldoMXN, f.pagos.length];
    });

    var pagos = res.pagosAplicados.map(function (p) {
      return [p.fecha, p.clienteRfc, p.clienteNombre, p.facturaUuid, p.parcialidad, p.moneda, p.importe, p.repUuid];
    });

    var revisar = res.avisos.map(function (a) { return [a.tipo, a.mensaje, a.uuid]; })
      .concat(res.pagosSinFactura.map(function (p) {
        return ["pago-sin-factura", "Complemento de pago (" + p.fecha + ", " + fmtNum.format(p.importe) + " " + p.moneda + ", " + (p.clienteNombre || p.clienteRfc) +
          ") de una factura que no está en los XML que subiste.", p.facturaUuid];
      }))
      .concat(res.notasSinAplicar.map(function (n) {
        return ["nota-sin-aplicar", "Nota de crédito (" + n.fecha + ", " + fmtNum.format(n.total) + " " + n.moneda + ", " + (n.clienteNombre || n.clienteRfc) +
          ") que no se aplicó: " + n.motivo + ".", n.uuid];
      }))
      .concat(estado.errores.map(function (e) { return ["archivo-no-leido", e.nombre + ": " + e.motivo, ""]; }));

    return [
      { nombre: "Resumen", columnas: [{ titulo: "Concepto", ancho: 44 }, { titulo: "Valor", ancho: 100, tipo: "dinero" }], filas: resumen },
      {
        nombre: "Por cliente",
        columnas: [{ titulo: "RFC", ancho: 16 }, { titulo: "Cliente", ancho: 40 }, { titulo: "Facturas", tipo: "numero", ancho: 10 }]
          .concat(T.map(function (t) { return { titulo: t + " días", tipo: "dinero", ancho: 15 }; }))
          .concat([{ titulo: "Total MXN", tipo: "dinero", ancho: 16 }, { titulo: "Factura más antigua", ancho: 18 }, { titulo: "Días de la más antigua", tipo: "numero", ancho: 12 }]),
        filas: porCliente
      },
      {
        nombre: "Facturas con saldo",
        columnas: [
          { titulo: "RFC cliente", ancho: 16 }, { titulo: "Cliente", ancho: 36 }, { titulo: "Serie", ancho: 8 }, { titulo: "Folio", ancho: 10 },
          { titulo: "UUID", ancho: 38 }, { titulo: "Fecha", ancho: 12 }, { titulo: "Días", tipo: "numero", ancho: 8 }, { titulo: "Tramo", ancho: 8 },
          { titulo: "Moneda", ancho: 8 }, { titulo: "Total", tipo: "dinero" }, { titulo: "Pagado (REP)", tipo: "dinero" },
          { titulo: "Notas de crédito", tipo: "dinero" }, { titulo: "Saldo", tipo: "dinero" }, { titulo: "Tipo de cambio", tipo: "dinero", ancho: 10 },
          { titulo: "Saldo MXN", tipo: "dinero" }, { titulo: "Pagos", tipo: "numero", ancho: 8 }
        ],
        filas: facturas
      },
      {
        nombre: "Pagos aplicados",
        columnas: [{ titulo: "Fecha de pago", ancho: 12 }, { titulo: "RFC cliente", ancho: 16 }, { titulo: "Cliente", ancho: 36 },
          { titulo: "UUID factura", ancho: 38 }, { titulo: "Parcialidad", tipo: "numero", ancho: 10 }, { titulo: "Moneda", ancho: 8 },
          { titulo: "Importe", tipo: "dinero" }, { titulo: "UUID complemento", ancho: 38 }],
        filas: pagos
      },
      { nombre: "Revisar", columnas: [{ titulo: "Tipo", ancho: 18 }, { titulo: "Detalle", ancho: 100 }, { titulo: "UUID", ancho: 38 }], filas: revisar }
    ];
  }

  function bajar(nombre, bytes, tipo) {
    var blob = new Blob([bytes], { type: tipo });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function nombreArchivo(ext) {
    var r = estado.res;
    return "cartera-" + (r.rfc || "cfdi") + "-" + r.corte + "." + ext;
  }

  function bajarExcel() {
    bajar(nombreArchivo("xlsx"), ZipMin.crearXlsx(hojasReporte(estado.res)),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  function celdaCsv(v) {
    if (v == null) return "";
    if (typeof v === "number") return String(v);
    var s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // que Excel no lo tome como fórmula
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function bajarCsv() {
    var h = hojasReporte(estado.res)[2];
    var lineas = [h.columnas.map(function (c) { return celdaCsv(c.titulo); }).join(",")]
      .concat(h.filas.map(function (f) { return f.map(celdaCsv).join(","); }));
    bajar(nombreArchivo("csv"), "\uFEFF" + lineas.join("\r\n"), "text/csv;charset=utf-8");
  }

  // ------------------------------------------------------------ correo para descargar
  function desbloqueado() {
    try { return localStorage.getItem(CONFIG.claveDesbloqueo) === "1"; } catch (e) { return false; }
  }
  function actualizarDescarga() {
    var ok = desbloqueado();
    $("form-correo").hidden = ok;
    $("botones-descarga").hidden = !ok;
  }

  function registrarCorreo(datos) {
    if (!CONFIG.leadsEndpoint) return Promise.resolve(false);
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    return fetch(CONFIG.leadsEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(datos),
      signal: ctl ? ctl.signal : undefined,
      credentials: "omit"
    }).then(function (r) { return r.ok; }).catch(function () { return false; })
      .then(function (ok) { clearTimeout(timer); return ok; });
  }

  function alEnviarCorreo(ev) {
    ev.preventDefault();
    var correo = $("correo").value.trim();
    if (!correo || !$("correo").checkValidity()) { $("correo").reportValidity(); return; }
    var btn = $("btn-correo");
    btn.disabled = true;
    btn.textContent = "Un momento…";
    // Solo esto sale de tu navegador: el correo y tu respuesta a la casilla.
    // Nada de los XML ni del reporte.
    registrarCorreo({
      correo: correo,
      acepta_correos: $("optin").checked,
      fuente: CONFIG.fuente,
      website: $("website").value // campo trampa: las personas no lo ven
    }).then(function () {
      try { localStorage.setItem(CONFIG.claveDesbloqueo, "1"); } catch (e) {}
      btn.disabled = false;
      btn.textContent = "Desbloquear descarga";
      actualizarDescarga();
      bajarExcel();
    });
  }

  // ------------------------------------------------------------ arranque
  function iniciar() {
    $("corte").value = Cartera.hoyISO();
    $("txt-casilla").textContent = CONFIG.textoCasilla;

    var zona = $("zona");
    $("btn-carpeta").addEventListener("click", function () { $("in-carpeta").click(); });
    $("btn-archivos").addEventListener("click", function () { $("in-archivos").click(); });
    $("in-carpeta").addEventListener("change", function (e) { procesarArchivos(e.target.files); e.target.value = ""; });
    $("in-archivos").addEventListener("change", function (e) { procesarArchivos(e.target.files); e.target.value = ""; });
    ["dragenter", "dragover"].forEach(function (t) {
      zona.addEventListener(t, function (e) { e.preventDefault(); zona.classList.add("encima"); });
    });
    ["dragleave", "drop"].forEach(function (t) {
      zona.addEventListener(t, function (e) { e.preventDefault(); zona.classList.remove("encima"); });
    });
    zona.addEventListener("drop", function (e) {
      var items = e.dataTransfer.items;
      if (items && items.length && items[0].webkitGetAsEntry) {
        var out = [];
        var entradas = Array.prototype.map.call(items, function (it) { return it.webkitGetAsEntry(); }).filter(Boolean);
        mostrarProgreso("Buscando archivos…");
        Promise.all(entradas.map(function (en) { return juntarDeEntrada(en, out); }))
          .then(function () { procesarArchivos(out); });
      } else {
        procesarArchivos(e.dataTransfer.files);
      }
    });
    $("corte").addEventListener("change", function () { if (estado.cfdis.length) recalcular(); });
    $("sel-rfc").addEventListener("change", function () { if (estado.cfdis.length) recalcular(); });
    $("form-correo").addEventListener("submit", alEnviarCorreo);
    $("btn-excel").addEventListener("click", bajarExcel);
    $("btn-csv").addEventListener("click", bajarCsv);
    $("y").textContent = new Date().getFullYear();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();

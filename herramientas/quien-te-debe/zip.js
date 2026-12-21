/*
 * Utilidades ZIP mínimas, sin librerías externas y sin red:
 *   - leerZip(bytes): saca los archivos .xml de un ZIP (como los que baja el SAT).
 *     Usa DecompressionStream("deflate-raw"), que traen los navegadores actuales.
 *   - crearXlsx(hojas): arma un .xlsx (Excel) en memoria.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ZipMin = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ------------------------------------------------------------ lectura
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  function inflarRaw(datos) {
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(new Error("Tu navegador no puede abrir ZIP. Descomprímelo y sube la carpeta."));
    }
    var ds = new DecompressionStream("deflate-raw");
    var stream = new ReadableStream({
      start: function (c) { c.enqueue(datos); c.close(); }
    }).pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  /**
   * Devuelve una promesa con [{nombre, bytes}] de las entradas cuyo nombre
   * cumple filtro(nombre). Por defecto, solo .xml.
   */
  function leerZip(bytes, filtro) {
    filtro = filtro || function (n) { return /\.xml$/i.test(n); };
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    // Buscar el fin del directorio central (EOCD) desde el final.
    var eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
      if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error("El ZIP está dañado o no es un ZIP."));
    var total = u16(b, eocd + 10);
    var cdOffset = u32(b, eocd + 16);
    if (total === 0xffff || cdOffset === 0xffffffff) {
      return Promise.reject(new Error("Este ZIP es demasiado grande para abrirlo aquí. Descomprímelo y sube la carpeta."));
    }
    var dec = new TextDecoder("utf-8");
    var entradas = [];
    var p = cdOffset;
    for (var n = 0; n < total; n++) {
      if (u32(b, p) !== 0x02014b50) break;
      var flags = u16(b, p + 8);
      var metodo = u16(b, p + 10);
      var tamComp = u32(b, p + 20);
      var lenNombre = u16(b, p + 28), lenExtra = u16(b, p + 30), lenComent = u16(b, p + 32);
      var offLocal = u32(b, p + 42);
      var nombre = dec.decode(b.subarray(p + 46, p + 46 + lenNombre));
      p += 46 + lenNombre + lenExtra + lenComent;
      if (/\/$/.test(nombre) || !filtro(nombre)) continue;
      if (flags & 1) continue; // cifrado
      var lnLocal = u16(b, offLocal + 26), leLocal = u16(b, offLocal + 28);
      var inicio = offLocal + 30 + lnLocal + leLocal;
      entradas.push({ nombre: nombre, metodo: metodo, datos: b.subarray(inicio, inicio + tamComp) });
    }
    return entradas.reduce(function (prom, e) {
      return prom.then(function (out) {
        if (e.metodo === 0) { out.push({ nombre: e.nombre, bytes: e.datos }); return out; }
        if (e.metodo !== 8) return out; // método no soportado
        return inflarRaw(e.datos).then(function (bytes) {
          out.push({ nombre: e.nombre, bytes: bytes });
          return out;
        });
      });
    }, Promise.resolve([]));
  }

  // ------------------------------------------------------------ escritura
  var CRC_TABLA = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    var c = 0xffffffff;
    for (var i = 0; i < b.length; i++) c = CRC_TABLA[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** ZIP sin compresión (método 0). archivos: [{nombre, bytes}] -> Uint8Array */
  function crearZip(archivos) {
    var enc = new TextEncoder();
    var partes = [], central = [], offset = 0;
    archivos.forEach(function (a) {
      var nombre = enc.encode(a.nombre);
      var datos = a.bytes;
      var crc = crc32(datos);
      var h = new Uint8Array(30 + nombre.length);
      var dv = new DataView(h.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true); // nombres en UTF-8
      dv.setUint16(8, 0, true);
      dv.setUint16(10, 0, true); dv.setUint16(12, 0x21, true); // fecha fija 1980-01-01
      dv.setUint32(14, crc, true);
      dv.setUint32(18, datos.length, true);
      dv.setUint32(22, datos.length, true);
      dv.setUint16(26, nombre.length, true);
      dv.setUint16(28, 0, true);
      h.set(nombre, 30);
      partes.push(h, datos);

      var cd = new Uint8Array(46 + nombre.length);
      var dc = new DataView(cd.buffer);
      dc.setUint32(0, 0x02014b50, true);
      dc.setUint16(4, 20, true);
      dc.setUint16(6, 20, true);
      dc.setUint16(8, 0x0800, true);
      dc.setUint16(10, 0, true);
      dc.setUint16(12, 0, true); dc.setUint16(14, 0x21, true);
      dc.setUint32(16, crc, true);
      dc.setUint32(20, datos.length, true);
      dc.setUint32(24, datos.length, true);
      dc.setUint16(28, nombre.length, true);
      dc.setUint32(42, offset, true);
      cd.set(nombre, 46);
      central.push(cd);
      offset += h.length + datos.length;
    });
    var tamCentral = central.reduce(function (s, x) { return s + x.length; }, 0);
    var fin = new Uint8Array(22);
    var df = new DataView(fin.buffer);
    df.setUint32(0, 0x06054b50, true);
    df.setUint16(8, archivos.length, true);
    df.setUint16(10, archivos.length, true);
    df.setUint32(12, tamCentral, true);
    df.setUint32(16, offset, true);
    var todo = partes.concat(central, [fin]);
    var largo = todo.reduce(function (s, x) { return s + x.length; }, 0);
    var out = new Uint8Array(largo), pos = 0;
    todo.forEach(function (x) { out.set(x, pos); pos += x.length; });
    return out;
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
      // caracteres de control no válidos en XML
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  }
  function colLetra(i) {
    var s = "";
    i++;
    while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  /**
   * hojas: [{nombre, columnas:[{titulo, ancho, tipo:"texto"|"dinero"|"numero"}], filas:[[...]]}]
   * Devuelve Uint8Array con el .xlsx.
   */
  function crearXlsx(hojas) {
    var enc = new TextEncoder();
    var archivos = [];
    function add(nombre, texto) { archivos.push({ nombre: nombre, bytes: enc.encode(texto) }); }
    var XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

    add("[Content_Types].xml", XML +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      hojas.map(function (_, i) {
        return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
      }).join("") + "</Types>");
    add("_rels/.rels", XML +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>");
    add("xl/workbook.xml", XML +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      hojas.map(function (h, i) {
        var nombre = String(h.nombre).replace(/[\\\/\?\*\[\]:]/g, " ").slice(0, 31);
        return '<sheet name="' + esc(nombre) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
      }).join("") + "</sheets></workbook>");
    add("xl/_rels/workbook.xml.rels", XML +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      hojas.map(function (_, i) {
        return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
      }).join("") +
      '<Relationship Id="rId' + (hojas.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      "</Relationships>");
    // Estilos: 0 normal, 1 encabezado en negritas, 2 dinero, 3 entero.
    add("xl/styles.xml", XML +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      "</cellXfs>" +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      "</styleSheet>");

    hojas.forEach(function (h, i) {
      var cols = h.columnas;
      var xml = XML + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
      xml += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
      xml += "<cols>" + cols.map(function (c, j) {
        return '<col min="' + (j + 1) + '" max="' + (j + 1) + '" width="' + (c.ancho || 14) + '" customWidth="1"/>';
      }).join("") + "</cols><sheetData>";
      var filas = [cols.map(function (c) { return c.titulo; })].concat(h.filas);
      filas.forEach(function (fila, r) {
        xml += '<row r="' + (r + 1) + '">';
        fila.forEach(function (v, j) {
          var tipo = r === 0 ? "encabezado" : (cols[j] && cols[j].tipo) || "texto";
          // Una celda puede traer su propio tipo: {v: 3, tipo: "numero"}
          if (v && typeof v === "object") { tipo = v.tipo || tipo; v = v.v; }
          if (v === null || v === undefined || v === "") return;
          var ref = colLetra(j) + (r + 1);
          if (typeof v === "number" && isFinite(v) && tipo !== "texto") {
            xml += '<c r="' + ref + '" s="' + (tipo === "dinero" ? 2 : 3) + '"><v>' + v + "</v></c>";
          } else {
            xml += '<c r="' + ref + '" t="inlineStr"' + (r === 0 ? ' s="1"' : "") + "><is><t xml:space=\"preserve\">" + esc(v) + "</t></is></c>";
          }
        });
        xml += "</row>";
      });
      xml += "</sheetData></worksheet>";
      add("xl/worksheets/sheet" + (i + 1) + ".xml", xml);
    });
    return crearZip(archivos);
  }

  return { leerZip: leerZip, crearZip: crearZip, crearXlsx: crearXlsx, crc32: crc32 };
});

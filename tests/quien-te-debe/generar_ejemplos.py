"""Genera XML de CFDI de ejemplo (ficticios) para probar la herramienta."""
import os, sys, zipfile

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
YO = ("TIA010101AB1", "TALLER DE PRUEBA SA DE CV")

NS4 = ('xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
       'xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"')
NS3 = ('xmlns:cfdi="http://www.sat.gob.mx/cfd/3" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
       'xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"')


def tfd(uuid):
    return (f'<tfd:TimbreFiscalDigital Version="1.1" UUID="{uuid}" FechaTimbrado="2026-01-01T00:00:00" '
            f'RfcProvCertif="SAT970701NN3" SelloCFD="x" NoCertificadoSAT="0" SelloSAT="x"/>')


def factura(nombre, uuid, fecha, total, metodo, cliente, version="4.0", moneda="MXN", tc=None,
            tipo="I", emisor=YO, rel=None, folio="1"):
    ns = NS4 if version == "4.0" else NS3
    tca = f' TipoCambio="{tc}"' if tc else ""
    met = f' MetodoPago="{metodo}"' if metodo else ""
    rels = ""
    if rel:
        tiporel, uuids = rel
        inner = "".join(f'<cfdi:CfdiRelacionado UUID="{u}"/>' for u in uuids)
        rels = f'<cfdi:CfdiRelacionados TipoRelacion="{tiporel}">{inner}</cfdi:CfdiRelacionados>'
    xml = (f'<?xml version="1.0" encoding="UTF-8"?>\n'
           f'<cfdi:Comprobante {ns} Version="{version}" Serie="A" Folio="{folio}" Fecha="{fecha}T10:00:00" '
           f'SubTotal="{total}" Moneda="{moneda}"{tca} Total="{total}" TipoDeComprobante="{tipo}"{met} '
           f'LugarExpedicion="01000" Exportacion="01">'
           f'{rels}'
           f'<cfdi:Emisor Rfc="{emisor[0]}" Nombre="{emisor[1]}" RegimenFiscal="601"/>'
           f'<cfdi:Receptor Rfc="{cliente[0]}" Nombre="{cliente[1]}" UsoCFDI="G03"/>'
           f'<cfdi:Conceptos><cfdi:Concepto ClaveProdServ="01010101" Cantidad="1" ClaveUnidad="E48" '
           f'Descripcion="Servicio" ValorUnitario="{total}" Importe="{total}"/></cfdi:Conceptos>'
           f'<cfdi:Complemento>{tfd(uuid)}</cfdi:Complemento></cfdi:Comprobante>')
    open(os.path.join(OUT, nombre), "w", encoding="utf-8").write(xml)
    return xml


def rep20(nombre, uuid, fecha, cliente, pagos):
    """pagos: [(fecha_pago, moneda, tc, monto, [(uuid_doc, moneda_dr, pagado, saldo_ant, parcialidad)])]"""
    bloques = ""
    for fp, mon, tc, monto, docs in pagos:
        tca = f' TipoCambioP="{tc}"' if tc else ' TipoCambioP="1"'
        drs = "".join(
            f'<pago20:DoctoRelacionado IdDocumento="{u}" MonedaDR="{m}" EquivalenciaDR="1" NumParcialidad="{n}" '
            f'ImpSaldoAnt="{sa:.2f}" ImpPagado="{p:.2f}" ImpSaldoInsoluto="{sa - p:.2f}" ObjetoImpDR="01"/>'
            for u, m, p, sa, n in docs)
        bloques += (f'<pago20:Pago FechaPago="{fp}T12:00:00" FormaDePagoP="03" MonedaP="{mon}"{tca} '
                    f'Monto="{monto:.2f}">{drs}</pago20:Pago>')
    xml = (f'<?xml version="1.0" encoding="UTF-8"?>\n'
           f'<cfdi:Comprobante {NS4} xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="4.0" Serie="P" Folio="1" '
           f'Fecha="{fecha}T12:00:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" '
           f'LugarExpedicion="01000" Exportacion="01">'
           f'<cfdi:Emisor Rfc="{YO[0]}" Nombre="{YO[1]}" RegimenFiscal="601"/>'
           f'<cfdi:Receptor Rfc="{cliente[0]}" Nombre="{cliente[1]}" UsoCFDI="CP01"/>'
           f'<cfdi:Conceptos><cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" '
           f'Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/></cfdi:Conceptos>'
           f'<cfdi:Complemento><pago20:Pagos Version="2.0"><pago20:Totales MontoTotalPagos="0"/>{bloques}'
           f'</pago20:Pagos>{tfd(uuid)}</cfdi:Complemento></cfdi:Comprobante>')
    open(os.path.join(OUT, nombre), "w", encoding="utf-8").write(xml)


def rep10(nombre, uuid, fecha, cliente, fp, monto, doc_uuid, saldo_ant, parcialidad, omitir_imp=False):
    imp = "" if omitir_imp else f' ImpPagado="{monto:.2f}"'
    xml = (f'<?xml version="1.0" encoding="UTF-8"?>\n'
           f'<cfdi:Comprobante {NS3} xmlns:pago10="http://www.sat.gob.mx/Pagos" Version="3.3" Serie="P" Folio="9" '
           f'Fecha="{fecha}T12:00:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" LugarExpedicion="01000">'
           f'<cfdi:Emisor Rfc="{YO[0]}" Nombre="{YO[1]}" RegimenFiscal="601"/>'
           f'<cfdi:Receptor Rfc="{cliente[0]}" Nombre="{cliente[1]}" UsoCFDI="P01"/>'
           f'<cfdi:Conceptos><cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" '
           f'Descripcion="Pago" ValorUnitario="0" Importe="0"/></cfdi:Conceptos>'
           f'<cfdi:Complemento><pago10:Pagos Version="1.0"><pago10:Pago FechaPago="{fp}T12:00:00" FormaDePagoP="03" '
           f'MonedaP="MXN" Monto="{monto:.2f}"><pago10:DoctoRelacionado IdDocumento="{doc_uuid.lower()}" MonedaDR="MXN" '
           f'MetodoDePagoDR="PPD" NumParcialidad="{parcialidad}" ImpSaldoAnt="{saldo_ant:.2f}"{imp} '
           f'ImpSaldoInsoluto="{saldo_ant - monto:.2f}"/></pago10:Pago></pago10:Pagos>{tfd(uuid)}'
           f'</cfdi:Complemento></cfdi:Comprobante>')
    open(os.path.join(OUT, nombre), "w", encoding="utf-8").write(xml)


A = ("LUAB800101AB1", "ABARROTES LUNA")
B = ("CSO900202XY2", "CONSTRUCTORA SOL SA DE CV")
C = ("XEXX010101000", "GLOBAL IMPORTS LLC")
D = ("RIPA750505CD3", "PAPELERIA RIO")

def U(n):
    return f"00000000-0000-4000-8000-{n:012d}"

f1 = factura("F1.xml", U(1), "2026-08-01", "11600.00", "PPD", A, folio="101")
open(os.path.join(OUT, "F1-copia.xml"), "w", encoding="utf-8").write(f1)          # duplicado
factura("F2.xml", U(2), "2026-11-25", "5800.00", "PPD", A, folio="102")
factura("F3.xml", U(3), "2026-10-10", "23200.00", "PPD", B, folio="103")
factura("F4.xml", U(4), "2026-10-30", "10000.00", "PPD", B, folio="104")
factura("F5.xml", U(5), "2026-09-15", "1000.00", "PPD", C, moneda="USD", tc="18.50", folio="105")
factura("F6.xml", U(6), "2026-12-01", "3480.00", "PUE", A, folio="106")
factura("F7.xml", U(7), "2026-11-30", "7000.00", "PPD", B, folio="107")
factura("F8.xml", U(8), "2026-12-01", "7000.00", "PPD", B, folio="108", rel=("04", [U(7)]))
factura("F9.xml", U(9), "2026-06-01", "2320.00", "PPD", D, version="3.3", folio="109")
# Nota de crédito a F4 por 1,160
factura("NC1.xml", U(10), "2026-11-05", "1160.00", None, B, tipo="E", rel=("01", [U(4)]), folio="NC1")
# Factura recibida (otro emisor): se ignora
factura("Recibida.xml", U(11), "2026-10-01", "999.00", "PPD", YO, emisor=("PRO850101AA1", "PROVEEDOR"))
# REP 2.0: paga F1 5,000
rep20("REP1.xml", U(20), "2026-09-01", A, [("2026-09-01", "MXN", None, 5000.0, [(U(1), "MXN", 5000.0, 11600.0, 1)])])
# REP 2.0: paga F3 completa y F5 400 USD (dos pagos)
rep20("REP2.xml", U(21), "2026-11-20", B, [
    ("2026-11-20", "MXN", None, 23200.0, [(U(3), "MXN", 23200.0, 23200.0, 1)]),
])
rep20("REP2b.xml", U(22), "2026-11-20", C, [
    ("2026-11-20", "USD", "18.90", 400.0, [(U(5), "USD", 400.0, 1000.0, 1)]),
])
# REP 1.0 (CFDI 3.3) paga 1,000 de F9, sin ImpPagado (permitido en Pagos 1.0)
rep10("REP3.xml", U(23), "2026-07-01", D, "2026-07-01", 1000.0, U(9), 2320.0, 1, omitir_imp=True)
# REP de una factura que no está en la carpeta
rep20("REP4.xml", U(24), "2026-10-01", A, [("2026-10-01", "MXN", None, 750.0, [(U(99), "MXN", 750.0, 750.0, 1)])])
# Pago posterior al corte (2026-12-21): no cuenta
rep20("REP5.xml", U(25), "2026-12-28", A, [("2026-12-28", "MXN", None, 5800.0, [(U(2), "MXN", 5800.0, 5800.0, 1)])])
# Archivo que no es CFDI
open(os.path.join(OUT, "notas.xml"), "w", encoding="utf-8").write('<?xml version="1.0"?><cosas><x/></cosas>')

# ZIP con algunos de los anteriores, para probar la lectura de ZIP (deflate)
with zipfile.ZipFile(os.path.join(OUT, "..", "lote.zip"), "w", zipfile.ZIP_DEFLATED) as z:
    for n in ("F1.xml", "F2.xml", "REP1.xml"):
        z.write(os.path.join(OUT, n), f"descarga-sat/{n}")
    z.writestr("descarga-sat/leeme.txt", "no es xml")
print("ok")

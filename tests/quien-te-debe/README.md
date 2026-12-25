# Pruebas de «Descubre quién te debe»

Los XML de `xml/` y `lote.zip` son **ficticios** (RFC y UUID inventados) y los genera
`generar_ejemplos.py`. Cubren CFDI 3.3 y 4.0, PUE y PPD, complementos de pago 1.0 y 2.0
(pago parcial, pago completo, pago sin `ImpPagado`, pago de una factura ausente y pago
posterior al corte), nota de crédito, factura en USD, sustitución (relación 04),
duplicado, CFDI recibido y un XML que no es CFDI.

```bash
python3 generar_ejemplos.py xml              # regenera los ejemplos
mkdir -p /tmp/qtd && (cd /tmp/qtd && npm install @xmldom/xmldom@0.8)
NODE_PATH=/tmp/qtd/node_modules node probar.js
```

Resultado esperado al corte 2026-12-21: 40,660 MXN por cobrar
(0-30: 12,800 · 31-60: 8,840 · 61-90: 0 · 90+: 19,020).

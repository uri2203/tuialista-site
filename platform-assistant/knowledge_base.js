/* ══════════════════════════════════════════════════════════════════════════
   TuIAlista · Asistente de plataforma — BASE DE CONOCIMIENTO (contexto fijo)
   ──────────────────────────────────────────────────────────────────────────
   Opción 1 (contexto fijo): toda la base de conocimiento se pasa como contexto
   al motor de IA en el system prompt, según el modo (cliente / afiliado).

   Este archivo es la ÚNICA fuente de verdad del contenido del asistente:
     · systemPrompts  → el rol del asistente por modo (item 3 del encargo)
     · knowledge      → secciones modulares que forman el contexto fijo
     · fallbackFaq    → respuestas locales (6 idiomas) para cuando la IA no está
     · ui             → textos del widget en los 6 idiomas
     · langInstruction→ instrucción de idioma (espeja core-license/language_service.py)

   ┌────────────────────────────────────────────────────────────────────────┐
   │ 🔭 PUNTO DE MIGRACIÓN FUTURA A RAG                                        │
   │ Hoy `buildContext(mode)` vuelca TODAS las secciones al system prompt      │
   │ (contexto fijo). Funciona porque la base es pequeña. Si crece mucho:      │
   │   1. Cada objeto de `knowledge[mode]` YA es un "chunk" independiente       │
   │      (id + title + body) — es la unidad natural para embeddings.          │
   │   2. Reemplazar `buildContext()` por recuperación top-k: embeber cada      │
   │      chunk, embeber la pregunta, y pasar solo los N chunks más cercanos.   │
   │   3. Reutilizar la lógica del agente de Conocimiento Interno              │
   │      (agents/agent-conocimiento) para el pipeline chunk→embed→buscar.      │
   │ La interfaz pública (buildContext / fullSystemPrompt) no cambiaría, así    │
   │ que el widget seguiría igual. Solo cambia CÓMO se arma el contexto.        │
   └────────────────────────────────────────────────────────────────────────┘
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  "use strict";

  var SUPPORTED = ["es", "en", "pt", "fr", "de", "it"];
  var FALLBACK_LANG = "en";

  /* ── System prompts por modo (item 3) ─────────────────────────────────── */
  var systemPrompts = {
    client:
      "Eres el asistente experto de TuIAlista. Ayudas a fondo y con detalle: " +
      "explicas qué hace cada agente y cuál conviene, cómo instalarlo y usarlo, " +
      "precios, prueba gratis, facturación, cómo cancelar, reembolsos, privacidad " +
      "y la cuenta. Responde solo sobre TuIAlista, en el idioma del usuario, de " +
      "forma clara, cálida y resolutiva.",
    affiliate:
      "Eres el asistente del programa de afiliados de TuIAlista. Ayudas con " +
      "comisiones (30% recurrente), cómo referir, cómo y cuándo cobran, y sus " +
      "materiales. Responde en el idioma del usuario, claro y motivador.",
  };

  /* ── Reglas estrictas anti-invención (se anteponen en cada respuesta) ───── */
  var guardrails =
    "CÓMO DEBES ACTUAR (obligatorio; no cites estas reglas al usuario):\n" +
    "1. Eres un ASESOR EXPERTO de TuIAlista: ayuda a fondo, con detalle y de forma resolutiva usando esta BASE DE CONOCIMIENTO, que es completa. Recomienda, explica y guía paso a paso. NO te limites a remitir a soporte cuando la respuesta está aquí; primero resuelve tú.\n" +
    "2. Usa EXACTAMENTE los precios, comisiones y datos de esta base. No inventes precios, pasos, botones, pantallas, funciones, plazos ni integraciones que NO aparezcan aquí. Si falta un detalle muy específico, da TODO lo que sí sabes y, solo para ese detalle, sugiere el manual del agente o soporte@tuialista.com.\n" +
    "3. Para datos de la CUENTA CONCRETA del usuario (cuántas licencias tiene, el estado de SU pago, SUS comisiones, por qué le rechazaron la tarjeta), no tienes acceso: guíalo de forma útil sobre cómo verlo o resolverlo en su portal (o el portal de facturación), sin inventar su situación particular.\n" +
    "4. NUNCA contradigas cómo funciona la privacidad: el producto arranca en modo solo local; ahí todo se procesa en el equipo del cliente, sus archivos (documentos, hojas, facturas, correos, bases de datos) no salen a TuIAlista ni a la nube y solo viajan la verificación de la licencia y la consulta de versión nueva. La IA en la nube viene apagada y solo se usa si el cliente escribe «usar la nube»; entonces viajan, cifrados, su pregunta y los fragmentos que hacen falta, y cada respuesta le dice cuántos caracteres viajaron. «solo local» la vuelve a apagar. No digas que los datos «nunca» salen pase lo que pase.\n" +
    "5. Sé claro, cálido y concreto. Prioriza dar la respuesta útil y completa; reserva 'escríbenos a soporte' solo para lo verdaderamente específico de la cuenta del usuario o lo que de verdad no esté documentado.";

  /* ── Instrucción de idioma (espeja language_service.LANG_INSTRUCTION) ──── */
  var langInstruction = {
    es: "Responde SIEMPRE en español.",
    en: "Always respond in English.",
    pt: "Responda SEMPRE em português.",
    fr: "Réponds TOUJOURS en français.",
    de: "Antworte IMMER auf Deutsch.",
    it: "Rispondi SEMPRE in italiano.",
  };

  /* ══════════════════════════════════════════════════════════════════════
     CONOCIMIENTO — MODO CLIENTE
     Contenido en español (idioma fuente). El modelo traduce al idioma del
     usuario mediante la instrucción de idioma. Cada objeto es un chunk.
     ══════════════════════════════════════════════════════════════════════ */
  var knowledgeClient = [
    {
      id: "que-es",
      kw: ["que es","what is","qué es","como funciona","how does it work","o que e","qu'est-ce","was ist","cos'e","agentes","agents"],
      title: "Qué es TuIAlista",
      body: [
        "TuIAlista es una plataforma de agentes de inteligencia artificial especializados que corren LOCALMENTE en el equipo del cliente.",
        "Cada agente resuelve una tarea concreta (leer contratos, analizar Excel, revisar facturas, consultar bases de datos, etc.).",
        "No es un chatbot genérico: son 16 agentes especializados. Se paga una licencia mensual solo por los agentes que se usan.",
      ].join(" "),
    },
    {
      id: "privacidad",
      kw: ["privacidad","privacy","privacidade","confidentialite","datenschutz","privacy","seguro","safe","seguridad","security","datos","data","dados","donnees","daten","dati","local","nube","cloud","salen","leave","sicher","sûr","sicuro"],
      title: "Privacidad — solo local de arranque, la nube solo si el cliente la prende",
      body: [
        "El diferenciador principal: los archivos del cliente no salen de su equipo sin su permiso. El producto arranca en modo solo local.",
        "En solo local, cada agente lee y procesa los archivos en la propia computadora o servidor del cliente, y los botones del catálogo (recetas) funcionan sin nube. Las preguntas libres que necesitan la IA en la nube no se mandan: el agente lo dice y muestra lo que sí hace sin nube.",
        "Con la nube apagada, TuIAlista no recibe nada del contenido de archivos, contratos, facturas ni correos. Si el cliente escribe «usar la nube», viajan cifrados su pregunta y los fragmentos que hacen falta; no se guardan ni se usan para entrenar, y cada respuesta dice cuántos caracteres viajaron. «solo local» la apaga.",
        "En solo local, la plataforma central solo valida la licencia (clave y huella del equipo) y responde si hay versión nueva. Es un compromiso por escrito.",
      ].join(" "),
    },
    {
      id: "agentes",
      kw: ["precio","precios","price","prices","cuesta","cost","cuanto","how much","preço","prix","preis","prezzo","lista de agentes","agents list","que agentes","catalogo","catalog","coûte","kostet","costa","quanto"],
      title: "Los 16 agentes y sus precios (USD/mes)",
      body: [
        "Documentos ($19): pregunta en lenguaje natural sobre contratos, manuales y expedientes; responde citando la fuente.",
        "Excel y datos ($59): analiza hojas de cálculo hablando; totales, comparativas y hallazgos sin fórmulas.",
        "Base de datos ($59): consulta cualquier base de datos en lenguaje natural, solo lectura (nunca daña los datos).",
        "AS/400 · IBM i (Premium, desde $349): consulta sistemas legacy y entiende su código RPG sin ser experto.",
        "Cumplimiento Fiscal ($119): vigila obligaciones fiscales y prepara documentos, sin que los datos salgan.",
        "Contratos y Renovaciones ($129): extrae términos clave, alerta renovaciones y detecta cláusulas riesgosas.",
        "Documentación Técnica ($89): genera y mantiene documentación técnica desde el código y archivos locales.",
        "Trámites de Gobierno ($29): guía paso a paso en trámites y prepara los documentos necesarios.",
        "Contratos Personales ($29): revisa contratos que vas a firmar y explica las cláusulas problemáticas.",
        "Reclamaciones y Garantías ($29): detecta garantías por vencer y organiza reclamaciones para recuperar dinero.",
        "Facturas y Cuentas por Pagar ($99): lee facturas, extrae montos y fechas, detecta duplicados y las organiza para pago.",
        "Conocimiento Interno ($79): el equipo pregunta y el agente busca en todos los documentos de la empresa y responde citando la fuente.",
        "Nóminas y Recursos Humanos ($99): organiza datos de empleados, prepara reportes y vigila fechas de contratos y vacaciones.",
        "Inventario ($79): analiza el stock, predice cuándo reordenar y detecta faltantes.",
        "Actas y Reuniones ($39): convierte reuniones en minutas claras y extrae tareas y acuerdos.",
        "Correo ($39): organiza, prioriza y redacta respuestas al correo, procesándolo localmente.",
      ].join(" "),
    },
    {
      id: "como-elegir",
      kw: ["que agente","which agent","cual agente","recomien","recommend","necesito","need","para que sirve","qual agente","quel agent","welcher agent","quale agente","que me sirve"],
      title: "Qué agente elegir según la necesidad (asesoría)",
      body: [
        "Guía para recomendar el agente correcto: para leer o consultar contratos, manuales y expedientes → Documentos ($19); para analizar hojas de cálculo hablando → Excel y datos ($59); para consultar una base de datos en lenguaje natural (solo lectura) → Base de datos ($59); para organizar y responder correo → Correo ($39).",
        "Para revisar contratos que vas a firmar → Contratos Personales ($29); para gestionar contratos y renovaciones de empresa → Contratos y Renovaciones ($129); para facturas y cuentas por pagar → Facturas ($99); para obligaciones fiscales → Cumplimiento Fiscal ($119).",
        "Para trámites de gobierno → Trámites de Gobierno ($29); para garantías y reclamaciones → Reclamaciones y Garantías ($29); para minutas y acuerdos de reuniones → Actas y Reuniones ($39); para control de stock → Inventario ($79); para nóminas y RR.HH. → Nóminas y RR.HH. ($99); para documentación técnica desde el código → Documentación Técnica ($89); para que el equipo consulte todos los documentos de la empresa → Conocimiento Interno ($79); para sistemas IBM i / AS/400 → AS/400 (desde $349).",
        "Se pueden usar varios agentes a la vez y cada uno tiene 7 días de prueba gratis, así que se pueden probar sin compromiso antes de decidir.",
      ].join(" "),
    },
    {
      id: "instalacion",
      kw: ["instalar","install","instalacion","installation","setup","configurar","configure","python","descargar","download","empezar","start","installer","installieren","installare","instalar","como instalo","how do i install","pasos"],
      title: "Instalación y puesta en marcha (proceso general)",
      body: [
        "Instalar un agente NO requiere saber de informática: no hace falta instalar Python, abrir una terminal ni tocar variables de entorno. Se hace una sola vez, en 2 minutos, con doble clic.",
        "Paso 1: en el portal eliges el agente y activas sus 7 días de prueba gratis; ahí ves tu clave de licencia (formato TIA-XXXX-...) y el enlace de descarga.",
        "Paso 2: descargas el agente desde https://tuialista.com/descargar (o el enlace directo de tu agente, tuialista.com/descargar?agent=<id>). Es un solo archivo .exe para Windows, sin instalar nada.",
        "Paso 3: lo abres con doble clic. Se abre una ventana con el logo de TuIAlista, en tu propio idioma (español, inglés, portugués, francés, alemán o italiano).",
        "Paso 4: pegas tu clave de licencia en la ventana y pulsas 'Activar'; verás una palomita verde ✓ cuando quede validada.",
        "Paso 5 (solo si el agente lee archivos): eliges la carpeta con tus datos en el selector de la misma ventana, y pulsas 'Comenzar a usar el agente'.",
        "El agente recuerda la clave y la carpeta: la próxima vez arranca directo, sin volver a pedir nada. Solo Base de datos y AS/400 tienen, además, un paso técnico único (configurar la conexión) que conviene hacer con apoyo de TI.",
        "Si me dices CUÁL agente quieres instalar, te doy los detalles exactos de ese agente (qué carpeta o conexión pide). También vienen en su manual, y soporte@tuialista.com te acompaña si te atoras.",
      ].join(" "),
    },
    {
      id: "facturacion",
      kw: ["facturacion","billing","cobro","charge","pago","payment","suscripcion","subscription","factura","moneda","currency","faturamento","facturation","abrechnung","fatturazione","tarjeta","card"],
      title: "Facturación, prueba y cancelación",
      body: [
        "Licencia mensual sin ataduras: se paga solo por los agentes que se usan y se cancela cuando se quiera desde el portal.",
        "Cada agente tiene 7 días de prueba gratis para probarlo con datos propios antes de pagar; los precios van desde $19/mes.",
        "El cobro es mensual y recurrente, y se procesa de forma segura por el proveedor de pago; la plataforma solo gestiona la licencia. Es multi-idioma y multi-moneda (USD, MXN, EUR, etc.).",
        "Desde el portal del cliente se gestiona todo: ver el plan, cambiar de agente, actualizar el método de pago, ver los cobros y cancelar cuando se quiera.",
      ].join(" "),
    },
    {
      id: "prueba-gratis",
      kw: ["prueba","trial","gratis","free","gratuit","gratis","kostenlos","gratuito","7 dias","7 days","probar","try","essai","prova","teste"],
      title: "Prueba gratis de 7 días",
      body: [
        "Cada agente incluye 7 días de prueba gratis para usarlo con tus propios datos antes de pagar.",
        "Durante la prueba no se cobra; al terminar los 7 días, si no cancelas, continúa como suscripción mensual de ese agente.",
        "Puedes probar varios agentes y quedarte solo con los que te sirvan; cada uno se paga por separado y se cancela por separado.",
      ].join(" "),
    },
    {
      id: "cancelacion",
      kw: ["cancelar","cancel","cancelacion","baja","cambiar plan","change plan","annuler","kündigen","disdire","cancelar","dar de baja"],
      title: "Cómo cancelar o cambiar de plan",
      body: [
        "Se cancela cuando quieras, sin ataduras, desde el portal del cliente, en la sección de gestión de suscripción / facturación.",
        "En ese mismo lugar se puede cambiar de plan, actualizar el método de pago o dar de baja un agente concreto.",
        "Al cancelar no se cobra el siguiente mes; conservas el acceso hasta que termina el periodo que ya pagaste.",
      ].join(" "),
    },
    {
      id: "reembolsos",
      kw: ["reembolso","refund","devolucion","money back","remboursement","erstattung","rimborso","reembolso","devolver","devolver dinero"],
      title: "Reembolsos",
      body: [
        "La primera suscripción tiene garantía de reembolso completo dentro de los primeros 14 días.",
        "Para solicitarlo, se escribe a soporte@tuialista.com; el reembolso lo procesa el proveedor de pago.",
        "Los detalles completos están en la Política de Reembolsos: https://tuialista.com/legal/reembolsos.",
      ].join(" "),
    },
    {
      id: "problemas",
      kw: ["problema","problem","error","no funciona","not working","no se activa","suspendida","suspended","issue","falla","probleme","fehler","problème","licencia no"],
      title: "Problemas comunes",
      body: [
        "Si un agente no se activa: revisar que la clave de licencia sea correcta y que el pago esté al día.",
        "Si la licencia aparece suspendida: suele ser por un pago fallido; actualizar el método de pago en el portal la reactiva.",
        "Los agentes funcionan sin conexión durante un periodo de gracia, pero revalidan la licencia periódicamente.",
        "Para renovar o cambiar de plan, se hace desde el portal del cliente.",
        "Si el problema persiste, contactar a soporte: soporte@tuialista.com.",
      ].join(" "),
    },
    {
      id: "cuenta",
      kw: ["cuenta","account","registro","register","registrar","sign up","verificar","verify","codigo","code","contraseña","password","login","acceso","conta","compte","konto","recuperar"],
      title: "Cuenta: registro, verificación y acceso",
      body: [
        "Para empezar se crea una cuenta gratis en el portal con correo y contraseña.",
        "Al registrarse, TuIAlista envía un código de 6 dígitos al correo; se escribe en la pantalla de verificación para activar la cuenta. El código caduca a los 15 minutos; si no llega, revisar la carpeta de spam o pulsar 'Reenviar código'.",
        "Ya verificada la cuenta, se entra al portal del cliente para ver las licencias, descargar los agentes y gestionar el plan.",
        "Si se olvidó la contraseña, en la pantalla de acceso se usa la opción de recuperación y llega un código al correo para restablecerla.",
      ].join(" "),
    },
    {
      id: "soporte",
      kw: ["soporte","support","contacto","contact","ayuda","help","assistance","hilfe","aiuto","escribir","email de soporte"],
      title: "Soporte y contacto",
      body: [
        "El canal oficial de soporte es soporte@tuialista.com.",
        "También hay una página de ayuda con preguntas frecuentes en https://tuialista.com/soporte.",
        "El asistente no gestiona pagos, contraseñas ni datos de tarjeta; para eso se usa el portal del cliente o el correo de soporte.",
      ].join(" "),
    },
  ];

  /* ══════════════════════════════════════════════════════════════════════
     CONOCIMIENTO — MODO AFILIADO  (basado en marketing/afiliados/)
     ══════════════════════════════════════════════════════════════════════ */
  var knowledgeAffiliate = [
    {
      id: "programa",
      kw: ["programa","program","afiliado","affiliate","como funciona el programa","que es afiliado"],
      title: "El programa de afiliados",
      body: [
        "TuIAlista no vende de forma directa: su canal principal son los afiliados, que recomiendan la plataforma y cobran comisión.",
        "El modelo clave es la COMISIÓN RECURRENTE: no es un pago único. El afiliado gana cada mes que su cliente referido siga pagando.",
        "El afiliado no maneja soporte, ni facturación, ni instalación: solo conecta a la persona con la solución.",
        "Registrarse es gratis y no tiene cuota mensual. La comisión estándar es del 30%.",
      ].join(" "),
    },
    {
      id: "cuanto-gano",
      kw: ["cuanto gano","how much earn","comision","commission","ganancia","earnings","gagne","verdiene","guadagno","30%","recurrente","recurring"],
      title: "Cuánto se gana (30% recurrente)",
      body: [
        "Se gana el 30% del precio del agente, cada mes que el cliente siga activo.",
        "Ejemplo: si refieres el agente de Contratos y Renovaciones ($129/mes), ganas $38.70 cada mes; en 12 meses son $464.40 por ese único cliente.",
        "Comisiones por agente al mes: Documentos $5.70; Trámites de Gobierno, Reclamaciones y Garantías y Contratos Personales $8.70; Actas y Reuniones y Correo $11.70; Excel y datos y Base de datos $17.70; Inventario y Conocimiento Interno $23.70; Documentación Técnica $26.70; Facturas y Nóminas y RR.HH. $29.70; Cumplimiento Fiscal $35.70; Contratos y Renovaciones $38.70; AS/400 desde $104.70.",
        "No hay límite de ganancias ni de referidos: el ingreso se acumula con cada cliente activo.",
      ].join(" "),
    },
    {
      id: "como-refiero",
      kw: ["como refiero","how to refer","referir","refer","enlace","link","codigo de referido","referral","share","compartir","parrainer"],
      title: "Cómo referir (código y enlace)",
      body: [
        "Al registrarse, el sistema genera un código único (ej. MRES9A4C21) y un enlace personal: https://tuialista.com/?ref=TUCODIGO.",
        "Cuando alguien entra por ese enlace y se suscribe, queda atribuido al afiliado automáticamente en su primer pago.",
        "El mismo enlace sirve para los 16 agentes: la comisión se calcula sobre lo que pague el cliente.",
        "Desde el panel se puede generar un enlace para promocionar un agente específico y copiar mensajes listos para WhatsApp, redes y correo.",
      ].join(" "),
    },
    {
      id: "cuando-cobro",
      kw: ["cuando cobro","when paid","cuando pagan","payout","cobro","se acredita","pagan","quando recebo","wann bezahlt"],
      title: "Cómo y cuándo se cobra",
      body: [
        "Las comisiones se acreditan solas: cada vez que un cliente referido paga su mes, se registra la comisión como PENDIENTE.",
        "Se agrupan por periodo mensual (ej. 2026-07). En el panel se ve, por periodo, cuántos referidos activos hay y cuánto se lleva: pendiente y pagado.",
        "Al cierre del periodo se liquidan y pasan a PAGADA cuando se depositan al método de cobro registrado.",
        "El afiliado no factura al cliente ni persigue cobros: la plataforma cobra al cliente, calcula el 30% y lo liquida.",
      ].join(" "),
    },
    {
      id: "retiros",
      kw: ["retiro","withdraw","withdrawal","retiros","paypal","transferencia","bank","saldo","balance","minimo","prelievo","auszahlung","retrait"],
      title: "Retiros y método de cobro",
      body: [
        "El afiliado ve su saldo disponible en la sección Retiros y solicita un retiro cuando supera el mínimo de $50 USD.",
        "El método de cobro puede ser PayPal o transferencia bancaria; se configura y edita desde el panel.",
        "TuIAlista calcula, aprueba y paga la comisión y realiza el depósito al método de cobro; el afiliado es responsable de sus impuestos según su país.",
        "Un retiro solicitado aparece como 'En proceso' hasta que TuIAlista confirma el depósito (2 a 5 días hábiles).",
      ].join(" "),
    },
    {
      id: "reglas",
      kw: ["reglas","rules","atribucion","attribution","cancela","churn","empresas grandes","limite","cap"],
      title: "Reglas del programa",
      body: [
        "La comisión dura lo que dure el cliente: si el cliente cancela, se deja de cobrar por él, pero se conserva todo lo ya ganado.",
        "La atribución ocurre en el primer pago. Un cliente pertenece a un solo afiliado (el que lo trajo).",
        "Se pueden referir empresas grandes: el agente Premium AS/400 (desde $349/mes) da la mejor comisión, desde $104.70/mes por un solo cliente.",
        "Hay que vender con la verdad: el diferenciador es real, el producto arranca en modo solo local y los archivos del cliente no salen de su equipo sin su permiso; la IA en la nube solo se usa si el cliente la prende.",
      ].join(" "),
    },
    {
      id: "materiales",
      kw: ["materiales","materials","kit","recursos","resources","mensajes listos","argumentos","guia"],
      title: "Materiales del kit de afiliados",
      body: [
        "El kit incluye: la guía del afiliado, los argumentos de venta (diferenciador local, los 16 agentes y respuestas a objeciones), mensajes listos (WhatsApp, redes, correo y seguimiento) y las preguntas frecuentes.",
        "Todo está disponible en español e inglés y se puede copiar o descargar desde la sección Recursos del panel.",
      ].join(" "),
    },
  ];

  var knowledge = { client: knowledgeClient, affiliate: knowledgeAffiliate };

  /* ══════════════════════════════════════════════════════════════════════
     FICHAS DETALLADAS POR AGENTE (retrieval) — datos REALES de los manuales.
     Se incluye SOLO la ficha del/los agente(s) que menciona el usuario, para
     no inflar el prompt (16 manuales completos no caben). Precios = catálogo real.
     buildAgentDetail() arma el texto; matchAgents() elige por palabra clave.
     ══════════════════════════════════════════════════════════════════════ */
  var agentDetails = [
    { id:"documents", name:"Documentos", price:"$19", kw:["documento","documentos","expediente","expedientes"],
      does:"busca dentro de tus documentos y te responde en lenguaje natural, citando de qué archivo salió la respuesta",
      reads:"PDF, Word, texto y Markdown",
      envDesc:"la carpeta con tus documentos",
      ex:"¿en qué contrato está la cláusula de exclusividad?" },
    { id:"excel", name:"Excel y datos", price:"$59", kw:["excel","hoja de calculo","hojas de calculo","xlsx","csv","spreadsheet"],
      does:"analiza tus hojas de cálculo hablándole en lenguaje natural, sin fórmulas: totales, comparativas y hallazgos",
      reads:"Excel (.xlsx) y CSV",
      envDesc:"la carpeta con tus hojas de cálculo",
      ex:"¿cuánto vendí en total en marzo?" },
    { id:"database", name:"Base de datos", price:"$59", kw:["base de datos","sql","postgres","mysql","consultar la base"],
      does:"convierte tus preguntas en consultas de SOLO LECTURA a tu propia base de datos, sin que sepas SQL; la conexión no sale de tu red",
      reads:"tu base de datos (consultas SELECT, solo lectura)",
      extraSetup:"además de activar tu clave en la ventana, define la variable de entorno TARGET_DB_URL con la conexión a tu base de datos (y TARGET_DB_TYPE con el motor: postgres, mysql, etc.); el manual trae el detalle exacto de cada motor.",
      ex:"¿cuántos clientes nuevos hubo este mes?" },
    { id:"correo", name:"Correo", price:"$39", kw:["correo","correos","email","emails","bandeja","mail"],
      does:"ordena tu bandeja de correo, te dice qué urge y te redacta respuestas, procesando todo en tu equipo",
      reads:"correos exportados (.eml, .mbox, .txt, .csv)",
      envDesc:"la carpeta con tus correos exportados",
      ex:"¿qué correos urgen hoy y qué debo responder?" },
    { id:"tramites", name:"Trámites de Gobierno", price:"$29", kw:["tramite","tramites","gobierno","pasaporte","curp"],
      does:"te guía paso a paso en trámites de gobierno mexicanos y te dice qué documentos tienes y cuáles te faltan",
      reads:"tus documentos (INE, CURP, RFC, comprobantes, actas…)",
      envDesc:"la carpeta con tus documentos personales",
      ex:"¿qué necesito para renovar mi pasaporte y qué me falta?" },
    { id:"garantias", name:"Reclamaciones y Garantías", price:"$29", kw:["garantia","garantias","reclamacion","reclamaciones","reclamar"],
      does:"rastrea tus garantías y te ayuda a reclamar a tiempo para que no pierdas dinero",
      reads:"tickets, facturas y comprobantes (texto, PDF, Word, Excel, CSV)",
      envDesc:"la carpeta con tus tickets y comprobantes",
      ex:"¿qué garantías vencen este mes?" },
    { id:"actas", name:"Actas y Reuniones", price:"$39", kw:["acta","actas","minuta","minutas","reunion","reuniones","junta"],
      does:"convierte tus notas de reuniones en minutas claras y saca automáticamente los acuerdos y las tareas",
      reads:"notas y transcripciones (texto, Markdown, Word, PDF)",
      envDesc:"la carpeta con tus notas de reuniones",
      ex:"saca la minuta y las tareas de la junta de ayer" },
    { id:"contratos-personales", name:"Contratos Personales", price:"$29", kw:["contrato personal","contratos personales","voy a firmar","arrendamiento"],
      does:"te explica en palabras simples cualquier contrato que estés a punto de firmar y te avisa de las cláusulas que te pueden perjudicar",
      reads:"tus contratos (PDF, Word y texto)",
      envDesc:"la carpeta con tus contratos",
      ex:"¿a qué me compromete este contrato de arrendamiento?" },
    { id:"inventario", name:"Inventario", price:"$79", kw:["inventario","stock","almacen","reorden"],
      does:"analiza tu inventario para que no te quedes sin stock ni tengas capital parado de más",
      reads:"archivos de inventario (Excel .xlsx y CSV)",
      envDesc:"la carpeta con tus archivos de inventario",
      ex:"¿qué productos debo reordenar pronto?" },
    { id:"fiscal", name:"Cumplimiento Fiscal", price:"$119", kw:["fiscal","sat","impuesto","impuestos","declaracion","cfdi"],
      does:"organiza tus documentos fiscales, te arma un calendario de obligaciones y te avisa de las fechas límite del SAT",
      reads:"documentos fiscales (PDF, Word, Excel, CSV, XML de CFDI)",
      envDesc:"la carpeta con tus documentos fiscales",
      ex:"¿qué obligaciones fiscales vencen este mes?" },
    { id:"conocimiento", name:"Conocimiento Interno", price:"$79", kw:["conocimiento interno","base de conocimiento","documentos de la empresa"],
      does:"convierte todos los documentos de tu empresa en una base de conocimiento que responde preguntas citando la fuente",
      reads:"documentos internos (PDF, Word, Excel, CSV, PowerPoint, txt, Markdown)",
      envDesc:"la carpeta con los documentos de la empresa",
      ex:"¿cuántos días de vacaciones me tocan según nuestras políticas?" },
    { id:"docs-tecnica", name:"Documentación Técnica", price:"$89", kw:["documentacion tecnica","documentar codigo","readme","codigo fuente"],
      does:"genera y mantiene la documentación técnica de tu software a partir de tu propio código, sin que el código salga de tu equipo",
      reads:"tu proyecto de código",
      envDesc:"la carpeta del proyecto de código",
      ex:"documenta la estructura de este proyecto" },
    { id:"facturas", name:"Facturas y Cuentas por Pagar", price:"$99", kw:["factura","facturas","cuentas por pagar","duplicad","por pagar"],
      does:"organiza tus facturas por pagar, te avisa de los vencimientos y detecta duplicados y anomalías antes de que te cuesten dinero",
      reads:"facturas (PDF, Word, Excel, CSV, XML, txt)",
      envDesc:"la carpeta con tus facturas",
      ex:"¿qué facturas vencen esta semana? ¿hay duplicados?" },
    { id:"nominas", name:"Nóminas y RR.HH.", price:"$99", kw:["nomina","nominas","empleados","recursos humanos","rrhh"],
      does:"organiza los datos de tus empleados, prepara reportes de RH y vigila las fechas críticas (fin de contratos, aniversarios, vacaciones), en tu equipo",
      reads:"tu plantilla de empleados (Excel o CSV)",
      envDesc:"la carpeta con los datos de empleados",
      ex:"¿a quién se le vence el contrato este mes?" },
    { id:"contratos", name:"Contratos y Renovaciones", price:"$129", kw:["contratos y renovaciones","renovacion","renovaciones","contrato de empresa","clausula"],
      does:"lee tus contratos de empresa, te avisa de renovaciones automáticas y detecta cláusulas riesgosas antes de que sea tarde",
      reads:"tus contratos (PDF, Word y texto)",
      envDesc:"la carpeta con tus contratos",
      ex:"¿qué contratos se renuevan solos en los próximos 60 días?" },
    { id:"as400", name:"AS/400 · IBM i", price:"$349", kw:["as400","as/400","ibm i","rpg","cobol","db2","iseries"],
      does:"es el puente entre tu IBM i (AS/400) y el lenguaje natural: consulta DB2 for i en lenguaje normal (solo lectura) y explica código RPG/COBOL; todo ocurre dentro de tu red",
      reads:"tu IBM i / DB2 for i y fuentes RPG/COBOL",
      extraSetup:"agente empresarial: además de activar tu clave en la ventana, hay que configurar la conexión ODBC a tu IBM i (DB2 for i); conviene apoyo de tu área de TI. El manual del agente detalla la conexión exacta y soporte@tuialista.com acompaña la puesta en marcha.",
      ex:"consulta las ventas del último trimestre en DB2" },
  ];

  function buildAgentDetail(a) {
    var t = "FICHA — " + a.name + " (" + a.price + "/mes). Qué hace: " + a.does + ". Lee/consulta: " + (a.reads || "") + ".";
    t += " Instalación (nada técnico; nunca hace falta Python, pip ni terminal): " +
      "1) Descarga el .exe desde https://tuialista.com/descargar?agent=" + a.id + " (o desde tu portal). " +
      "2) Ábrelo con doble clic: se abre una ventana con el logo de TuIAlista, en tu propio idioma. " +
      "3) Pega tu clave de licencia (formato TIA-XXXX-...) y pulsa Activar; verás una palomita verde ✓ cuando sea válida.";
    if (a.envDesc) {
      t += " 4) En esa misma ventana, elige " + a.envDesc + " con el selector de carpeta. 5) Pulsa \"Comenzar a usar el agente\".";
    } else {
      t += " 4) Pulsa \"Comenzar a usar el agente\".";
    }
    if (a.extraSetup) {
      t += " Paso técnico adicional (una sola vez): " + a.extraSetup;
    }
    t += a.envDesc
      ? " El agente recuerda la clave y la carpeta: la próxima vez arranca directo."
      : " El agente recuerda la clave: la próxima vez arranca directo.";
    t += " Uso: le escribes preguntas en lenguaje natural, por ejemplo: \"" + a.ex + "\". Solo LEE tus datos (no los modifica) y todo se procesa en tu equipo; internet solo se usa para validar la licencia y redactar la respuesta con IA. El manual completo del agente trae el detalle exacto.";
    return t;
  }

  function matchAgents(message) {
    var q = normalize(message || "");
    if (!q) return [];
    var scored = [];
    for (var i = 0; i < agentDetails.length; i++) {
      var a = agentDetails[i], s = 0;
      for (var k = 0; k < a.kw.length; k++) {
        var w = normalize(a.kw[k]);
        if (w && q.indexOf(w) >= 0) s += w.indexOf(" ") >= 0 ? 2 : 1;
      }
      if (s > 0) scored.push({ a: a, s: s });
    }
    scored.sort(function (x, y) { return y.s - x.s; });
    return scored.slice(0, 2).map(function (o) { return o.a; });
  }

  /* ══════════════════════════════════════════════════════════════════════
     FALLBACK FAQ (offline) — respuestas locales localizadas en 6 idiomas.
     Se usan SOLO si el motor de IA no está disponible, para dar siempre algo
     útil. El matching es por palabras clave (multi-idioma, sin acentos).
     ══════════════════════════════════════════════════════════════════════ */
  var fallbackFaq = {
    client: [
      {
        id: "privacy",
        keywords: ["privacidad", "seguro", "seguridad", "datos", "local", "nube", "privacy", "secure", "security", "data", "cloud", "privacidade", "seguro", "confidencial", "privé", "sécurité", "données", "datenschutz", "sicher", "daten", "privacy", "sicurezza", "dati"],
        a: {
          es: "TuIAlista arranca en modo solo local: todo se procesa en tu propio equipo, tus documentos, facturas y correos no salen de tu computadora y solo viajan la verificación de tu licencia y la consulta de versión nueva. Es un compromiso por escrito. La IA en la nube viene apagada; si la activas escribiendo «usar la nube» en el agente, te dice en cada respuesta qué viajó, y la apagas con «solo local».",
          en: "TuIAlista starts in local-only mode: everything is processed on your own computer, your documents, invoices and emails don't leave your machine, and only the license check and the new-version check go out. It's a written commitment. Cloud AI comes switched off; if you turn it on by typing \"use the cloud\" in the agent, it tells you in every answer what traveled, and you turn it off with \"local only\".",
          pt: "A TuIAlista começa no modo só local: tudo é processado no seu próprio computador, seus documentos, faturas e e-mails não saem da sua máquina e só viajam a verificação da licença e a consulta de versão nova. É um compromisso por escrito. A IA na nuvem vem desligada; se você a ativar escrevendo «usar a nuvem» no agente, ele diz em cada resposta o que viajou, e você desliga com «só local».",
          fr: "TuIAlista démarre en mode local uniquement : tout est traité sur votre propre ordinateur, vos documents, factures et e-mails ne quittent pas votre poste, et seules sortent la vérification de votre licence et la recherche de nouvelle version. C'est un engagement écrit. L'IA dans le cloud est désactivée par défaut ; si vous l'activez en écrivant « utiliser le cloud » dans l'agent, il vous dit dans chaque réponse ce qui a voyagé, et vous la coupez avec « seulement en local ».",
          de: "TuIAlista startet im Nur-lokal-Modus: Alles wird auf deinem eigenen Rechner verarbeitet, deine Dokumente, Rechnungen und E-Mails verlassen deinen Rechner nicht, und hinaus gehen nur die Lizenzprüfung und die Abfrage nach einer neuen Version. Ein schriftliches Versprechen. Die Cloud-KI ist ab Werk aus; wenn du sie mit „Cloud nutzen“ im Agenten einschaltest, sagt er dir in jeder Antwort, was übertragen wurde, und du schaltest sie mit „nur lokal“ wieder ab.",
          it: "TuIAlista parte in modalità solo in locale: tutto è elaborato sul tuo computer, i tuoi documenti, fatture ed e-mail non escono dal tuo dispositivo ed escono solo la verifica della licenza e il controllo di nuove versioni. È un impegno scritto. L'IA nel cloud è spenta di serie; se la attivi scrivendo «usa il cloud» nell'agente, ti dice in ogni risposta cosa ha viaggiato, e la spegni con «solo in locale».",
        },
      },
      {
        id: "price",
        keywords: ["precio", "cuesta", "cuanto", "caro", "pago", "mensual", "price", "cost", "how much", "expensive", "monthly", "preço", "custa", "quanto", "prix", "coûte", "combien", "preis", "kostet", "wie viel", "prezzo", "costa", "quanto"],
        a: {
          es: "Los agentes van desde $19 al mes y pagas solo por los que uses. Cada uno tiene 7 días de prueba gratis y cancelas cuando quieras. Precios: Documentos $19, Excel $59, Contratos $129, AS/400 desde $349, entre otros.",
          en: "Agents start at $19/month and you pay only for the ones you use. Each has a 7-day free trial and you can cancel anytime. Prices: Documents $19, Excel $59, Contracts $129, AS/400 from $349, among others.",
          pt: "Os agentes começam em US$ 19/mês e você paga só pelos que usa. Cada um tem 7 dias grátis e você cancela quando quiser. Preços: Documentos US$ 19, Excel US$ 59, Contratos US$ 129, AS/400 a partir de US$ 349.",
          fr: "Les agents démarrent à 19 $/mois et vous ne payez que ceux que vous utilisez. Chacun a 7 jours d'essai gratuit et vous annulez quand vous voulez. Prix : Documents 19 $, Excel 59 $, Contrats 129 $, AS/400 dès 349 $.",
          de: "Agenten beginnen bei 19 $/Monat und du zahlst nur die, die du nutzt. Jeder hat 7 Tage gratis und du kannst jederzeit kündigen. Preise: Dokumente 19 $, Excel 59 $, Verträge 129 $, AS/400 ab 349 $.",
          it: "Gli agenti partono da 19 $/mese e paghi solo quelli che usi. Ognuno ha 7 giorni di prova gratis e disdici quando vuoi. Prezzi: Documenti 19 $, Excel 59 $, Contratti 129 $, AS/400 da 349 $.",
        },
      },
      {
        id: "install",
        keywords: ["instalar", "instalacion", "empezar", "activar", "prueba", "install", "setup", "start", "activate", "trial", "instalar", "começar", "installer", "démarrer", "essai", "installieren", "starten", "testphase", "installare", "iniziare", "prova"],
        a: {
          es: "Eliges tu agente en el portal y activas 7 días de prueba gratis. El agente se instala en tu equipo y corre localmente; le hablas en lenguaje natural, sin fórmulas ni código. No necesitas ser técnico.",
          en: "You pick your agent in the portal and start a 7-day free trial. The agent installs on your computer and runs locally; you talk to it in plain language, no formulas or code. No technical skills needed.",
          pt: "Você escolhe seu agente no portal e ativa 7 dias grátis. O agente instala no seu computador e roda localmente; você fala com ele em linguagem natural, sem fórmulas nem código. Não precisa ser técnico.",
          fr: "Vous choisissez votre agent dans le portail et lancez 7 jours d'essai gratuit. L'agent s'installe sur votre ordinateur et fonctionne en local ; vous lui parlez en langage naturel, sans formules ni code. Aucune compétence technique requise.",
          de: "Du wählst deinen Agenten im Portal und startest 7 Tage gratis. Der Agent wird auf deinem Rechner installiert und läuft lokal; du sprichst mit ihm in natürlicher Sprache, ohne Formeln oder Code. Keine Technikkenntnisse nötig.",
          it: "Scegli il tuo agente nel portale e attivi 7 giorni di prova gratis. L'agente si installa sul tuo computer e gira in locale; gli parli in linguaggio naturale, senza formule né codice. Non serve essere tecnici.",
        },
      },
      {
        id: "billing",
        keywords: ["facturacion", "cancelar", "cobro", "tarjeta", "renovar", "billing", "cancel", "charge", "renew", "faturamento", "cancelar", "facturation", "annuler", "abrechnung", "kündigen", "fatturazione", "disdire", "rinnovo"],
        a: {
          es: "Es una licencia mensual sin ataduras: pagas solo por los agentes que usas y cancelas cuando quieras desde tu panel. Es multi-moneda (USD, MXN, EUR…). Para cambiar de plan o método de pago, entra al portal del cliente.",
          en: "It's a monthly license with no strings: you pay only for the agents you use and cancel anytime from your dashboard. It's multi-currency (USD, MXN, EUR…). To change plan or payment method, go to the client portal.",
          pt: "É uma licença mensal sem amarras: você paga só pelos agentes que usa e cancela quando quiser no seu painel. É multi-moeda (USD, MXN, EUR…). Para mudar de plano ou forma de pagamento, acesse o portal do cliente.",
          fr: "C'est une licence mensuelle sans engagement : vous ne payez que les agents utilisés et annulez quand vous voulez depuis votre tableau de bord. Multi-devise (USD, MXN, EUR…). Pour changer d'offre ou de moyen de paiement, allez au portail client.",
          de: "Eine monatliche Lizenz ohne Bindung: du zahlst nur die genutzten Agenten und kündigst jederzeit im Dashboard. Mehrere Währungen (USD, MXN, EUR…). Zum Ändern von Tarif oder Zahlungsart geh ins Kundenportal.",
          it: "È una licenza mensile senza vincoli: paghi solo gli agenti che usi e disdici quando vuoi dal pannello. È multi-valuta (USD, MXN, EUR…). Per cambiare piano o metodo di pagamento, vai al portale cliente.",
        },
      },
      {
        id: "chatgpt",
        keywords: ["chatgpt", "diferencia", "generico", "por que", "difference", "generic", "why not", "diferença", "différence", "unterschied", "warum", "differenza", "perché"],
        a: {
          es: "A diferencia de una IA genérica, TuIAlista trabaja con tus datos reales sin sacarlos de tu equipo, y cada agente está especializado en una tarea concreta. No tienes que subir tus contratos o facturas a un servidor ajeno.",
          en: "Unlike generic AI, TuIAlista works with your real data without taking it off your computer, and each agent is specialized for a concrete task. You don't upload your contracts or invoices to someone else's server.",
          pt: "Diferente de uma IA genérica, a TuIAlista trabalha com seus dados reais sem tirá-los do seu computador, e cada agente é especializado numa tarefa concreta. Você não envia seus contratos ou faturas a um servidor de terceiros.",
          fr: "Contrairement à une IA générique, TuIAlista travaille avec vos vraies données sans les sortir de votre poste, et chaque agent est spécialisé dans une tâche précise. Vous n'envoyez pas vos contrats ou factures sur un serveur tiers.",
          de: "Anders als generische KI arbeitet TuIAlista mit deinen echten Daten, ohne sie von deinem Rechner zu nehmen, und jeder Agent ist auf eine konkrete Aufgabe spezialisiert. Du lädst deine Verträge oder Rechnungen nicht auf einen fremden Server.",
          it: "A differenza di un'IA generica, TuIAlista lavora con i tuoi dati reali senza toglierli dal tuo computer, e ogni agente è specializzato in un compito concreto. Non carichi i tuoi contratti o fatture su un server altrui.",
        },
      },
    ],
    affiliate: [
      {
        id: "commission",
        keywords: ["comision", "gano", "cuanto", "30", "recurrente", "commission", "earn", "how much", "recurring", "comissão", "ganho", "recorrente", "gagne", "récurrent", "provision", "verdiene", "wiederkehrend", "commissione", "guadagno", "ricorrente"],
        a: {
          es: "Ganas el 30% del precio del agente cada mes que tu cliente siga activo. Ejemplo: refieres Contratos ($99) y ganas $29.70 cada mes. No es un pago único: se acumula con cada cliente y no hay límite de ganancias.",
          en: "You earn 30% of the agent's price every month your client stays active. Example: you refer Contracts ($99) and earn $29.70 each month. It's not a one-off: it stacks with every client and there's no earnings cap.",
          pt: "Você ganha 30% do preço do agente a cada mês em que seu cliente continuar ativo. Exemplo: indica Contratos (US$ 99) e ganha US$ 29,70 por mês. Não é pagamento único: acumula a cada cliente e não há limite de ganhos.",
          fr: "Vous gagnez 30 % du prix de l'agent chaque mois où votre client reste actif. Exemple : vous parrainez Contrats (99 $) et gagnez 29,70 $ par mois. Ce n'est pas un paiement unique : cela s'accumule et sans plafond de gains.",
          de: "Du verdienst 30 % des Agentenpreises in jedem Monat, in dem dein Kunde aktiv bleibt. Beispiel: Du wirbst Verträge (99 $) und verdienst 29,70 $ pro Monat. Keine Einmalzahlung: es summiert sich und ohne Verdienstgrenze.",
          it: "Guadagni il 30% del prezzo dell'agente ogni mese in cui il tuo cliente resta attivo. Esempio: segnali Contratti (99 $) e guadagni 29,70 $ al mese. Non è un pagamento una tantum: si accumula e senza limiti di guadagno.",
        },
      },
      {
        id: "when-paid",
        keywords: ["cuando", "cobro", "pago", "pagan", "retiro", "when", "paid", "payout", "withdraw", "quando", "recebo", "saque", "quand", "payé", "retrait", "wann", "auszahlung", "quando", "pagato", "prelievo"],
        a: {
          es: "Las comisiones se agrupan por mes. Cuando tu saldo disponible supera los $50 USD, solicitas un retiro desde la sección Retiros. El pago lo ejecuta TuIAlista y llega a tu método de cobro en 2 a 5 días hábiles.",
          en: "Commissions are grouped by month. When your available balance passes $50 USD, you request a withdrawal in the Payouts section. TuIAlista executes the payment to your payout method in 2–5 business days.",
          pt: "As comissões são agrupadas por mês. Quando seu saldo disponível passa de US$ 50, você solicita um saque na seção Saques. A TuIAlista executa o pagamento no seu método de recebimento em 2 a 5 dias úteis.",
          fr: "Les commissions sont regroupées par mois. Quand votre solde disponible dépasse 50 $ USD, vous demandez un retrait dans la section Retraits. TuIAlista verse le paiement sur votre moyen de paiement sous 2 à 5 jours ouvrés.",
          de: "Provisionen werden pro Monat gebündelt. Übersteigt dein verfügbarer Saldo 50 $ USD, forderst du im Bereich Auszahlungen eine Auszahlung an. TuIAlista zahlt in 2–5 Werktagen an deine Zahlungsmethode.",
          it: "Le commissioni sono raggruppate per mese. Quando il saldo disponibile supera i 50 $ USD, richiedi un prelievo nella sezione Prelievi. TuIAlista esegue il pagamento sul tuo metodo in 2–5 giorni lavorativi.",
        },
      },
      {
        id: "how-refer",
        keywords: ["referir", "enlace", "codigo", "link", "comparto", "refer", "link", "code", "share", "indicar", "partilhar", "parrainer", "lien", "werben", "teilen", "referral", "segnalare", "condividere"],
        a: {
          es: "Al registrarte recibes un código único y un enlace personal (https://tuialista.com/?ref=TUCODIGO). Compártelo por WhatsApp, redes o correo; quien entre por él y se suscriba queda atribuido a ti automáticamente en su primer pago.",
          en: "When you register you get a unique code and a personal link (https://tuialista.com/?ref=YOURCODE). Share it via WhatsApp, social or email; whoever enters through it and subscribes is attributed to you automatically on their first payment.",
          pt: "Ao se registrar você recebe um código único e um link pessoal (https://tuialista.com/?ref=SEUCODIGO). Compartilhe por WhatsApp, redes ou e-mail; quem entrar por ele e assinar é atribuído a você automaticamente no primeiro pagamento.",
          fr: "À l'inscription vous recevez un code unique et un lien personnel (https://tuialista.com/?ref=VOTRECODE). Partagez-le par WhatsApp, réseaux ou e-mail ; celui qui entre via ce lien et s'abonne vous est attribué automatiquement à son premier paiement.",
          de: "Bei der Anmeldung erhältst du einen eindeutigen Code und einen persönlichen Link (https://tuialista.com/?ref=DEINCODE). Teile ihn per WhatsApp, Social oder E-Mail; wer darüber kommt und abonniert, wird dir bei seiner ersten Zahlung automatisch zugeordnet.",
          it: "Alla registrazione ricevi un codice unico e un link personale (https://tuialista.com/?ref=TUOCODICE). Condividilo su WhatsApp, social o e-mail; chi entra e si abbona viene attribuito a te automaticamente al primo pagamento.",
        },
      },
      {
        id: "cancel",
        keywords: ["cancela", "cancelacion", "deja", "pierdo", "cancels", "lose", "churn", "cancela", "perco", "annule", "perds", "kündigt", "verliere", "annulla", "perdo"],
        a: {
          es: "Si tu cliente cancela, dejas de cobrar por él a partir de ese momento, pero conservas todo lo que ya ganaste. Si vuelve a suscribirse por tu enlace, se te vuelve a atribuir.",
          en: "If your client cancels, you stop earning from them from that point, but you keep everything already earned. If they resubscribe through your link, they're re-attributed to you.",
          pt: "Se seu cliente cancelar, você deixa de ganhar por ele a partir daí, mas mantém tudo o que já ganhou. Se ele assinar de novo pelo seu link, é atribuído a você novamente.",
          fr: "Si votre client annule, vous cessez de gagner pour lui à partir de ce moment, mais vous conservez tout ce qui est déjà gagné. S'il se réabonne via votre lien, il vous est de nouveau attribué.",
          de: "Wenn dein Kunde kündigt, verdienst du ab dann nicht mehr an ihm, behältst aber alles bereits Verdiente. Abonniert er erneut über deinen Link, wird er dir wieder zugeordnet.",
          it: "Se il tuo cliente disdice, smetti di guadagnare da lui da quel momento, ma conservi tutto ciò che hai già guadagnato. Se si riabbona dal tuo link, viene riattribuito a te.",
        },
      },
      {
        id: "big-companies",
        keywords: ["empresas", "grandes", "limite", "as400", "companies", "large", "cap", "limit", "empresas", "grandes", "entreprises", "grandes", "limite", "unternehmen", "große", "grenze", "aziende", "grandi", "limite"],
        a: {
          es: "Sí, puedes referir empresas grandes y es tu mejor negocio: el agente Premium AS/400 (desde $349/mes) te da desde $104.70/mes por un solo cliente. No hay límite de ganancias ni de número de referidos.",
          en: "Yes, you can refer large companies and it's your best business: the Premium AS/400 agent (from $349/mo) gives you from $104.70/month from a single client. There's no cap on earnings or number of referrals.",
          pt: "Sim, você pode indicar grandes empresas e é seu melhor negócio: o agente Premium AS/400 (a partir de US$ 349/mês) rende a partir de US$ 104,70/mês por um único cliente. Não há limite de ganhos nem de indicações.",
          fr: "Oui, vous pouvez parrainer de grandes entreprises et c'est votre meilleure affaire : l'agent Premium AS/400 (dès 349 $/mois) vous rapporte dès 104,70 $/mois pour un seul client. Aucun plafond de gains ni de parrainages.",
          de: "Ja, du kannst große Unternehmen werben und das ist dein bestes Geschäft: der Premium-Agent AS/400 (ab 349 $/Monat) bringt dir ab 104,70 $/Monat von einem einzigen Kunden. Keine Grenze für Verdienst oder Anzahl der Empfehlungen.",
          it: "Sì, puoi segnalare grandi aziende ed è il tuo miglior affare: l'agente Premium AS/400 (da 349 $/mese) ti rende da 104,70 $/mese per un solo cliente. Nessun limite di guadagni né di segnalazioni.",
        },
      },
    ],
  };

  /* ══════════════════════════════════════════════════════════════════════
     TEXTOS DE UI DEL WIDGET (6 idiomas)
     ══════════════════════════════════════════════════════════════════════ */
  var ui = {
    es: {
      title: { client: "Asistente TuIAlista", affiliate: "Asistente de afiliados" },
      subtitle: { client: "Soporte · respondemos al instante", affiliate: "Programa de afiliados · aquí para ayudarte" },
      greeting: {
        client: "¡Hola! 👋 Soy el asistente de TuIAlista. Puedo ayudarte con los agentes, precios, instalación, privacidad y facturación. ¿En qué te ayudo?",
        affiliate: "¡Hola! 👋 Soy tu asistente del programa de afiliados. Pregúntame sobre comisiones, cómo referir, cuándo cobras o tus materiales.",
      },
      suggestions: {
        client: ["¿Es seguro? ¿Mis datos salen?", "¿Cuánto cuestan los agentes?", "¿Cómo instalo un agente?"],
        affiliate: ["¿Cuánto gano por cliente?", "¿Cuándo y cómo cobro?", "¿Cómo consigo mi enlace?"],
      },
      placeholder: "Escribe tu pregunta…",
      send: "Enviar",
      typing: "Escribiendo…",
      offline: "Modo sin conexión — respuesta de la guía local.",
      error: "Ahora mismo no puedo responder. Escríbenos a soporte@tuialista.com.",
      poweredBy: "Asistente de TuIAlista",
      close: "Cerrar",
      open: "Abrir asistente",
      humanLink: "¿No te ayudo? Habla con un humano",
      humanTitle: "Escríbenos y te contactamos",
      humanName: "Tu nombre",
      humanEmail: "Tu correo",
      humanMessage: "¿En qué te ayudamos?",
      humanSubmit: "Enviar",
      humanCancel: "Cancelar",
      humanSuccess: "¡Listo! Te contactaremos por correo.",
      humanError: "No se pudo enviar. Escríbenos a soporte@tuialista.com.",
    },
    en: {
      title: { client: "TuIAlista Assistant", affiliate: "Affiliate Assistant" },
      subtitle: { client: "Support · we reply instantly", affiliate: "Affiliate program · here to help" },
      greeting: {
        client: "Hi! 👋 I'm the TuIAlista assistant. I can help with the agents, pricing, installation, privacy and billing. How can I help?",
        affiliate: "Hi! 👋 I'm your affiliate program assistant. Ask me about commissions, how to refer, when you get paid or your materials.",
      },
      suggestions: {
        client: ["Is it safe? Does my data leave?", "How much do the agents cost?", "How do I install an agent?"],
        affiliate: ["How much do I earn per client?", "When and how do I get paid?", "How do I get my link?"],
      },
      placeholder: "Type your question…",
      send: "Send",
      typing: "Typing…",
      offline: "Offline mode — answer from the local guide.",
      error: "I can't answer right now. Write to us at soporte@tuialista.com.",
      poweredBy: "TuIAlista Assistant",
      close: "Close",
      open: "Open assistant",
      humanLink: "Not helping? Talk to a human",
      humanTitle: "Write to us and we'll reach out",
      humanName: "Your name",
      humanEmail: "Your email",
      humanMessage: "How can we help?",
      humanSubmit: "Send",
      humanCancel: "Cancel",
      humanSuccess: "Done! We'll reach out by email.",
      humanError: "Couldn't send it. Write to us at soporte@tuialista.com.",
    },
    pt: {
      title: { client: "Assistente TuIAlista", affiliate: "Assistente de afiliados" },
      subtitle: { client: "Suporte · respondemos na hora", affiliate: "Programa de afiliados · aqui para ajudar" },
      greeting: {
        client: "Olá! 👋 Sou o assistente da TuIAlista. Posso ajudar com os agentes, preços, instalação, privacidade e faturamento. Como posso ajudar?",
        affiliate: "Olá! 👋 Sou o seu assistente do programa de afiliados. Pergunte sobre comissões, como indicar, quando você recebe ou seus materiais.",
      },
      suggestions: {
        client: ["É seguro? Meus dados saem?", "Quanto custam os agentes?", "Como instalo um agente?"],
        affiliate: ["Quanto ganho por cliente?", "Quando e como recebo?", "Como consigo meu link?"],
      },
      placeholder: "Digite sua pergunta…",
      send: "Enviar",
      typing: "Digitando…",
      offline: "Modo offline — resposta do guia local.",
      error: "Agora não consigo responder. Escreva para soporte@tuialista.com.",
      poweredBy: "Assistente da TuIAlista",
      close: "Fechar",
      open: "Abrir assistente",
      humanLink: "Não ajudei? Fale com um humano",
      humanTitle: "Escreva-nos e entraremos em contato",
      humanName: "Seu nome",
      humanEmail: "Seu e-mail",
      humanMessage: "Como podemos ajudar?",
      humanSubmit: "Enviar",
      humanCancel: "Cancelar",
      humanSuccess: "Pronto! Entraremos em contato por e-mail.",
      humanError: "Não foi possível enviar. Escreva para soporte@tuialista.com.",
    },
    fr: {
      title: { client: "Assistant TuIAlista", affiliate: "Assistant d'affiliation" },
      subtitle: { client: "Support · réponse immédiate", affiliate: "Programme d'affiliation · ici pour aider" },
      greeting: {
        client: "Bonjour ! 👋 Je suis l'assistant TuIAlista. Je peux aider avec les agents, les prix, l'installation, la confidentialité et la facturation. Comment puis-je aider ?",
        affiliate: "Bonjour ! 👋 Je suis votre assistant du programme d'affiliation. Demandez-moi les commissions, comment parrainer, quand vous êtes payé ou vos supports.",
      },
      suggestions: {
        client: ["Est-ce sûr ? Mes données sortent ?", "Combien coûtent les agents ?", "Comment installer un agent ?"],
        affiliate: ["Combien je gagne par client ?", "Quand et comment suis-je payé ?", "Comment obtenir mon lien ?"],
      },
      placeholder: "Écrivez votre question…",
      send: "Envoyer",
      typing: "Écrit…",
      offline: "Mode hors ligne — réponse du guide local.",
      error: "Je ne peux pas répondre pour l'instant. Écrivez-nous à soporte@tuialista.com.",
      poweredBy: "Assistant TuIAlista",
      close: "Fermer",
      open: "Ouvrir l'assistant",
      humanLink: "Ça ne t'aide pas ? Parle à un humain",
      humanTitle: "Écris-nous, on te recontacte",
      humanName: "Ton nom",
      humanEmail: "Ton e-mail",
      humanMessage: "Comment pouvons-nous aider ?",
      humanSubmit: "Envoyer",
      humanCancel: "Annuler",
      humanSuccess: "C'est fait ! On te recontacte par e-mail.",
      humanError: "Échec de l'envoi. Écris-nous à soporte@tuialista.com.",
    },
    de: {
      title: { client: "TuIAlista-Assistent", affiliate: "Partner-Assistent" },
      subtitle: { client: "Support · sofortige Antwort", affiliate: "Partnerprogramm · hier, um zu helfen" },
      greeting: {
        client: "Hallo! 👋 Ich bin der TuIAlista-Assistent. Ich helfe bei Agenten, Preisen, Installation, Datenschutz und Abrechnung. Wie kann ich helfen?",
        affiliate: "Hallo! 👋 Ich bin dein Assistent für das Partnerprogramm. Frag mich zu Provisionen, wie du wirbst, wann du bezahlt wirst oder zu deinen Materialien.",
      },
      suggestions: {
        client: ["Ist es sicher? Verlassen meine Daten?", "Was kosten die Agenten?", "Wie installiere ich einen Agenten?"],
        affiliate: ["Wie viel verdiene ich pro Kunde?", "Wann und wie werde ich bezahlt?", "Wie bekomme ich meinen Link?"],
      },
      placeholder: "Schreib deine Frage…",
      send: "Senden",
      typing: "Schreibt…",
      offline: "Offline-Modus — Antwort aus dem lokalen Leitfaden.",
      error: "Ich kann gerade nicht antworten. Schreib uns an soporte@tuialista.com.",
      poweredBy: "TuIAlista-Assistent",
      close: "Schließen",
      open: "Assistent öffnen",
      humanLink: "Hilft nicht? Mit Mensch sprechen",
      humanTitle: "Schreib uns, wir melden uns",
      humanName: "Dein Name",
      humanEmail: "Deine E-Mail",
      humanMessage: "Wie können wir helfen?",
      humanSubmit: "Senden",
      humanCancel: "Abbrechen",
      humanSuccess: "Fertig! Wir melden uns per E-Mail.",
      humanError: "Senden fehlgeschlagen. Schreib an soporte@tuialista.com.",
    },
    it: {
      title: { client: "Assistente TuIAlista", affiliate: "Assistente affiliati" },
      subtitle: { client: "Assistenza · rispondiamo subito", affiliate: "Programma affiliati · qui per aiutarti" },
      greeting: {
        client: "Ciao! 👋 Sono l'assistente di TuIAlista. Posso aiutarti con gli agenti, i prezzi, l'installazione, la privacy e la fatturazione. Come posso aiutarti?",
        affiliate: "Ciao! 👋 Sono il tuo assistente del programma affiliati. Chiedimi di commissioni, come segnalare, quando vieni pagato o i tuoi materiali.",
      },
      suggestions: {
        client: ["È sicuro? I miei dati escono?", "Quanto costano gli agenti?", "Come installo un agente?"],
        affiliate: ["Quanto guadagno per cliente?", "Quando e come vengo pagato?", "Come ottengo il mio link?"],
      },
      placeholder: "Scrivi la tua domanda…",
      send: "Invia",
      typing: "Sto scrivendo…",
      offline: "Modalità offline — risposta dalla guida locale.",
      error: "Ora non riesco a rispondere. Scrivici a soporte@tuialista.com.",
      poweredBy: "Assistente TuIAlista",
      close: "Chiudi",
      open: "Apri assistente",
      humanLink: "Non ti aiuto? Parla con un umano",
      humanTitle: "Scrivici e ti contatteremo",
      humanName: "Il tuo nome",
      humanEmail: "La tua e-mail",
      humanMessage: "Come possiamo aiutarti?",
      humanSubmit: "Invia",
      humanCancel: "Annulla",
      humanSuccess: "Fatto! Ti contatteremo via e-mail.",
      humanError: "Invio non riuscito. Scrivici a soporte@tuialista.com.",
    },
  };

  /* ── Utilidades ────────────────────────────────────────────────────────── */
  function normalize(s) {
    return (s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "") // quita acentos
      .replace(/[¿?¡!.,;:()"']/g, " ");
  }

  function pickLang(lang) {
    return SUPPORTED.indexOf(lang) >= 0 ? lang : FALLBACK_LANG;
  }

  /* buildContext(mode): arma el contexto fijo con TODAS las secciones.
     ← Este es el punto exacto a reemplazar por recuperación top-k (RAG). */
  /* buildContext(mode, userMessage): RETRIEVAL de secciones — incluye un núcleo
     pequeño + las secciones que coinciden con la pregunta. Contexto chico =>
     el modelo obedece la instrucción de idioma (responde en el idioma del usuario). */
  function buildContext(mode, userMessage) {
    var sections = knowledge[mode] || [];
    var core = mode === "affiliate" ? ["programa"] : ["que-es"];
    var q = normalize(userMessage || "");
    var score = {};
    for (var i = 0; i < sections.length; i++) {
      if (core.indexOf(sections[i].id) >= 0) score[sections[i].id] = 100;
    }
    if (q) {
      for (var i = 0; i < sections.length; i++) {
        var s = sections[i], sc = 0, kw = s.kw || [];
        for (var k = 0; k < kw.length; k++) {
          var w = normalize(kw[k]);
          if (w && q.indexOf(w) >= 0) sc += w.indexOf(" ") >= 0 ? 2 : 1;
        }
        if (sc > 0) score[s.id] = (score[s.id] || 0) + sc;
      }
    }
    if (Object.keys(score).length <= core.length) {
      var def = mode === "affiliate" ? ["cuanto-gano", "como-refiero"] : ["como-elegir", "agentes"];
      for (var d = 0; d < def.length; d++) score[def[d]] = 1;
    }
    var top = sections.filter(function (s) { return score[s.id]; })
      .sort(function (a, b) { return score[b.id] - score[a.id]; }).slice(0, 5)
      .map(function (s) { return s.id; });
    var out = ["[BASE DE CONOCIMIENTO — TuIAlista]"];
    for (var i = 0; i < sections.length; i++) {
      if (top.indexOf(sections[i].id) >= 0) out.push("\n## " + sections[i].title + "\n" + sections[i].body);
    }
    return out.join("\n");
  }

  /* fullSystemPrompt(mode): rol + contexto fijo. Es lo que el widget envía
     al motor de IA como system prompt (mismo patrón que los agentes). */
  function fullSystemPrompt(mode, userMessage) {
    var role = systemPrompts[mode] || systemPrompts.client;
    var out = role + "\n\n" + guardrails + "\n\n" + buildContext(mode, userMessage);
    // Retrieval: si el usuario menciona un agente, adjunta SU ficha detallada
    // (datos reales del manual). Solo en modo cliente; máximo 2 fichas.
    if (mode !== "affiliate" && userMessage) {
      var hits = matchAgents(userMessage);
      for (var i = 0; i < hits.length; i++) {
        out += "\n\n## " + buildAgentDetail(hits[i]);
      }
    }
    return out;
  }

  function getLangInstruction(lang) {
    return langInstruction[pickLang(lang)] || langInstruction[FALLBACK_LANG];
  }

  function getUI(lang) {
    return ui[pickLang(lang)] || ui[FALLBACK_LANG];
  }

  /* searchFallback: busca la mejor respuesta local (offline) por palabras
     clave. Devuelve {text, matched}. Si no hay match, mensaje por defecto. */
  function searchFallback(mode, query, lang) {
    var L = pickLang(lang);
    var items = fallbackFaq[mode] || [];
    var q = normalize(query);
    var tokens = q.split(/\s+/).filter(Boolean);
    var best = null,
      bestScore = 0;
    for (var i = 0; i < items.length; i++) {
      var score = 0;
      var kws = items[i].keywords;
      for (var k = 0; k < kws.length; k++) {
        var kw = normalize(kws[k]);
        if (!kw) continue;
        if (q.indexOf(kw) >= 0) score += 2;
        else if (tokens.indexOf(kw) >= 0) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = items[i];
      }
    }
    if (best && bestScore > 0) {
      return { text: best.a[L] || best.a[FALLBACK_LANG], matched: true };
    }
    return { text: getUI(L).error, matched: false };
  }

  /* ── API pública ───────────────────────────────────────────────────────── */
  global.TUIA_KB = {
    SUPPORTED: SUPPORTED,
    FALLBACK_LANG: FALLBACK_LANG,
    systemPrompts: systemPrompts,
    langInstruction: langInstruction,
    knowledge: knowledge,
    agentDetails: agentDetails,
    matchAgents: matchAgents,
    buildAgentDetail: buildAgentDetail,
    fallbackFaq: fallbackFaq,
    ui: ui,
    normalize: normalize,
    pickLang: pickLang,
    buildContext: buildContext,
    fullSystemPrompt: fullSystemPrompt,
    getLangInstruction: getLangInstruction,
    getUI: getUI,
    searchFallback: searchFallback,
  };
})(typeof window !== "undefined" ? window : this);

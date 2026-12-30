/* TuIAlista — idioma del sitio, resuelto UNA vez y antes que todo lo demás.
 *
 * POR QUE EXISTE (prueba en los 6 idiomas, 27 dic 2026)
 * Cada página leía `localStorage.tuialista_lang` y, si no había nada, caía a
 * español. Quien entraba por primera vez directo a /catalogo/, /descargar/,
 * /activar/ o /gracias/ (desde un anuncio, el correo de la licencia o un
 * buscador) veía todo en español aunque su navegador estuviera en alemán.
 * Además el título de la pestaña se quedaba en español en todos los idiomas y
 * las guías /guia/<agente>/ abrían en español aunque existiera su traducción.
 *
 * Orden: ?lang=xx en la URL → lo que el cliente ya eligió → idioma del
 * navegador → inglés (igual que i18n.js para un idioma que no vendemos).
 * Se guarda en localStorage, así el código de cada página sigue igual.
 */
(function () {
  var S = ["es", "en", "pt", "fr", "de", "it"];
  function ok(l) { l = String(l || "").slice(0, 2).toLowerCase(); return S.indexOf(l) >= 0 ? l : null; }
  var l = null;
  try { l = ok(new URLSearchParams(location.search).get("lang")); } catch (e) {}
  if (!l) { try { l = ok(localStorage.getItem("tuialista_lang")); } catch (e) {} }
  if (!l) {
    var ns = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
    for (var i = 0; i < ns.length && !l; i++) l = ok(ns[i]);
  }
  if (!l) l = "en";
  try { localStorage.setItem("tuialista_lang", l); } catch (e) {}
  window.TUIA_LANG = l;
  document.documentElement.lang = l;

  var p = location.pathname.replace(/index\.html$/, "");

  // Guías: /guia/<agente>/ (español) → /guia/<agente>/<idioma>/ si existe.
  var GUIAS = ["actas", "as400", "conocimiento", "contratos", "contratos-personales", "correo", "database",
    "docs-tecnica", "documents", "excel", "facturas", "fiscal", "garantias", "inventario", "nominas", "tramites"];
  var g = p.match(/^\/guia\/([a-z0-9-]+)\/$/);
  if (g && l !== "es" && GUIAS.indexOf(g[1]) >= 0) {
    location.replace("/guia/" + g[1] + "/" + l + "/" + location.hash);
    return;
  }

  // Título de la pestaña (y de los resultados de búsqueda) en el idioma del cliente.
  var T = {
    "/": ["TuIAlista — Agentes de IA que trabajan dentro de tu negocio", "TuIAlista — AI agents that work inside your business",
      "TuIAlista — Agentes de IA que trabalham dentro do seu negócio", "TuIAlista — Des agents IA qui travaillent au cœur de votre entreprise",
      "TuIAlista — KI-Agenten, die in Ihrem Unternehmen arbeiten", "TuIAlista — Agenti IA che lavorano dentro la tua azienda"],
    "/catalogo/": ["Catálogo de agentes — TuIAlista", "Agent catalog — TuIAlista", "Catálogo de agentes — TuIAlista",
      "Catalogue des agents — TuIAlista", "Agentenkatalog — TuIAlista", "Catalogo degli agenti — TuIAlista"],
    "/descargar/": ["Descargar agentes — TuIAlista", "Download agents — TuIAlista", "Baixar agentes — TuIAlista",
      "Télécharger les agents — TuIAlista", "Agenten herunterladen — TuIAlista", "Scarica gli agenti — TuIAlista"],
    "/activar/": ["Cómo activar tu agente — TuIAlista", "How to activate your agent — TuIAlista", "Como ativar seu agente — TuIAlista",
      "Comment activer votre agent — TuIAlista", "So aktivieren Sie Ihren Agenten — TuIAlista", "Come attivare il tuo agente — TuIAlista"],
    "/gracias/": ["¡Gracias por tu compra! — TuIAlista", "Thank you for your purchase! — TuIAlista", "Obrigado pela sua compra! — TuIAlista",
      "Merci pour votre achat ! — TuIAlista", "Vielen Dank für Ihren Kauf! — TuIAlista", "Grazie per il tuo acquisto! — TuIAlista"],
    "/portal/": ["TuIAlista — Mi panel", "TuIAlista — My dashboard", "TuIAlista — Meu painel",
      "TuIAlista — Mon espace", "TuIAlista — Mein Bereich", "TuIAlista — Il mio pannello"],
    "/afiliados/": ["TuIAlista — Panel del Afiliado", "TuIAlista — Affiliate dashboard", "TuIAlista — Painel do afiliado",
      "TuIAlista — Espace affilié", "TuIAlista — Partnerbereich", "TuIAlista — Pannello affiliato"],
    "/legal/terminos/": ["Términos de Servicio — TuIAlista", "Terms of Service — TuIAlista", "Termos de Serviço — TuIAlista",
      "Conditions d'utilisation — TuIAlista", "Nutzungsbedingungen — TuIAlista", "Termini di servizio — TuIAlista"],
    "/legal/privacidad/": ["Política de Privacidad — TuIAlista", "Privacy Policy — TuIAlista", "Política de Privacidade — TuIAlista",
      "Politique de confidentialité — TuIAlista", "Datenschutzerklärung — TuIAlista", "Informativa sulla privacy — TuIAlista"],
    "/legal/reembolsos/": ["Política de Reembolsos — TuIAlista", "Refund Policy — TuIAlista", "Política de Reembolso — TuIAlista",
      "Politique de remboursement — TuIAlista", "Rückerstattungsrichtlinie — TuIAlista", "Politica di rimborso — TuIAlista"],
    "/legal/cookies/": ["Política de Cookies — TuIAlista", "Cookie Policy — TuIAlista", "Política de Cookies — TuIAlista",
      "Politique relative aux cookies — TuIAlista", "Cookie-Richtlinie — TuIAlista", "Cookie Policy — TuIAlista"],
    "/legal/deslinde-ia/": ["Deslinde de Responsabilidad sobre IA — TuIAlista", "AI Disclaimer — TuIAlista", "Isenção de Responsabilidade sobre IA — TuIAlista",
      "Avertissement relatif à l'IA — TuIAlista", "KI-Haftungsausschluss — TuIAlista", "Esclusione di responsabilità sull'IA — TuIAlista"],
    "/legal/uso-aceptable/": ["Política de Uso Aceptable — TuIAlista", "Acceptable Use Policy — TuIAlista", "Política de Uso Aceitável — TuIAlista",
      "Politique d'utilisation acceptable — TuIAlista", "Richtlinie zur akzeptablen Nutzung — TuIAlista", "Politica di utilizzo accettabile — TuIAlista"],
    "/legal/compromiso-local/": ["Compromiso de Procesamiento Local — TuIAlista", "Local Processing Commitment — TuIAlista", "Compromisso de Processamento Local — TuIAlista",
      "Engagement de traitement local — TuIAlista", "Zusage zur lokalen Verarbeitung — TuIAlista", "Impegno di elaborazione locale — TuIAlista"],
    "/legal/aviso-simplificado/": ["Aviso de Privacidad Simplificado — TuIAlista", "Short Privacy Notice — TuIAlista", "Aviso de Privacidade Simplificado — TuIAlista",
      "Avis de confidentialité simplifié — TuIAlista", "Kurze Datenschutzhinweise — TuIAlista", "Informativa privacy semplificata — TuIAlista"],
    "/legal/afiliados/": ["Términos del Programa de Afiliados — TuIAlista", "Affiliate Program Terms — TuIAlista", "Termos do Programa de Afiliados — TuIAlista",
      "Conditions du programme d'affiliation — TuIAlista", "Bedingungen des Partnerprogramms — TuIAlista", "Termini del programma di affiliazione — TuIAlista"],
    "/404.html": ["Página no encontrada — TuIAlista", "Page not found — TuIAlista", "Página não encontrada — TuIAlista",
      "Page introuvable — TuIAlista", "Seite nicht gefunden — TuIAlista", "Pagina non trovata — TuIAlista"]
  };
  var t = T[p];
  if (t) document.title = t[S.indexOf(l)] || t[0];

  // Nombre del agente en el idioma del cliente (para páginas que reciben el
  // nombre en español del catálogo del servidor). Usa i18n.js si está cargado.
  window.tuiaAgentText = function (id, campo, siNo) {
    try {
      /* global I18N */
      var d = (typeof I18N !== "undefined") ? (I18N[l] || I18N.en) : null;
      var v = d && d["agent." + id + "." + campo];
      return v || siNo;
    } catch (e) { return siNo; }
  };
})();

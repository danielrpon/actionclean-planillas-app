/* Solicitud de empleo. La abre el botón de Clara o el enlace que crea Recursos Humanos.
   El enlace va después de #: no llega a los registros del sitio. El servidor vuelve a validar todo. */
"use strict";
(() => {
  const API = "https://yunevkubrndtccgocwfg.supabase.co/functions/v1/seleccion";
  const $ = (id) => document.getElementById(id);
  const token = location.hash.slice(1), LLAVE = "ac-solicitud";
  let paso = 0, archivo = null, alReintentar = null, enviando = false, terminado = false;
  const r = { disponibilidad: [], lugares: [], maquinas: [], certificados: [], trabajos: [{}, {}] };

  function h(tag, attrs = {}, ...hijos) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of hijos.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
    return el;
  }

  /* ───────── Preguntas ───────── */
  const T = (k, t, o = {}) => ({ k, t, tipo: "texto", mal: "Escribe este dato.", ...o });
  const U = (k, t, ops, o = {}) => ({ k, t, tipo: "una", ops, mal: "Elige una opción.", ...o });
  const V = (k, t, ops, o = {}) => ({ k, t, tipo: "varias", ops, opcional: true, ayuda: "Puedes marcar varias. Si ninguna aplica, déjalo vacío.", mal: "Elige al menos una opción.", ...o });
  const C = (k, t, o = {}) => ({ k, t, tipo: "si", mal: "Marca esta casilla para continuar.", ...o });
  const LUGARES = [["oficinas", "Oficinas"], ["clinicas", "Clínicas u hospitales"], ["edificios", "Edificios o unidades residenciales"], ["casas", "Casas de familia"], ["obra", "Terminación de obra"], ["cocina", "Cocina o restaurante"], ["jardines", "Jardines"], ["piscinas", "Piscinas"]];
  const PASOS = [
    { titulo: "Solicitud de empleo", sub: "Toma unos 5 minutos. No tiene ningún costo.", campos: [
      { tipo: "privacidad" },
      C("autoriza", "Autorizo a Action Clean S.A.S. a usar mis datos para evaluar mi solicitud, verificar mis referencias y contactarme en este proceso de selección."),
      C("aut_consultas", "Autorizo a Action Clean S.A.S. a consultar con mi documento mis antecedentes en las páginas de la Policía Nacional, la Procuraduría y la Contraloría, solo para este proceso de selección. Un registro no me descarta automáticamente y puedo explicar mi caso.", { opcional: true }),
      C("aut_cliente", "También autorizo compartir mi nombre, documento y experiencia con el cliente donde trabajaría, si él debe aprobarme.", { opcional: true }),
      C("aut_futuras", "También autorizo guardar mi solicitud para otras vacantes.", { opcional: true })] },
    { titulo: "Tus datos", campos: [
      T("nombres", "Nombres", { auto: "given-name", max: 80 }), T("apellidos", "Apellidos", { auto: "family-name", max: 80 }),
      { k: "tipo_doc", t: "Tipo de documento", tipo: "lista", ops: [["CC", "Cédula de ciudadanía"], ["CE", "Cédula de extranjería"], ["PPT", "Permiso por protección temporal"], ["PA", "Pasaporte"]], mal: "Elige el tipo de documento." },
      T("documento", "Número de documento", { max: 20, teclado: () => r.tipo_doc === "PA" ? "text" : "numeric", mal: "Revisa el número de documento." }),
      T("celular", "Celular con WhatsApp", { auto: "tel-national", teclado: () => "tel", max: 20, mal: "Escribe un celular de 10 números que empiece por 3." }),
      T("correo", "Correo electrónico", { auto: "email", teclado: () => "email", opcional: true, max: 120, mal: "Revisa el correo, por ejemplo nombre@gmail.com." }),
      T("municipio", "Municipio donde vives", { max: 60 }), T("barrio", "Barrio o vereda", { max: 80 }),
      C("mayor_edad", "Tengo 18 años o más.")] },
    { titulo: "El trabajo que buscas", campos: [
      U("cargo", "¿En qué te gustaría trabajar?", [["aseo", "Aseo general"], ["aseo_hospitalario", "Aseo hospitalario"], ["cafeteria", "Cafetería o cocina"], ["jardineria", "Jardinería"], ["piscinas", "Piscinas"], ["alturas", "Trabajo en alturas"], ["mantenimiento", "Mantenimiento"]]),
      V("disponibilidad", "¿Qué horarios te sirven?", [["completo", "Tiempo completo"], ["medio", "Medio tiempo"], ["fines_semana", "Fines de semana"], ["noches", "Noches"], ["por_dias", "Turnos por días"]], { opcional: false, ayuda: "Puedes marcar varios." }),
      U("desde", "¿Desde cuándo puedes empezar?", [["inmediata", "De inmediato"], ["quince_dias", "En unos 15 días"], ["un_mes", "En un mes o más"]]),
      U("transporte", "¿Cómo te movilizas?", [["publico", "Transporte público"], ["moto", "Moto"], ["carro", "Carro"], ["bicicleta", "Bicicleta"], ["a_pie", "A pie"]])] },
    { titulo: "Tu experiencia", campos: [
      U("experiencia", "¿Cuánta experiencia tienes en aseo o en el trabajo que elegiste?", [["ninguna", "Todavía no tengo"], ["menos_1", "Menos de 1 año"], ["1_a_3", "Entre 1 y 3 años"], ["mas_3", "Más de 3 años"]]),
      V("lugares", "¿Dónde has trabajado?", LUGARES, { si: () => r.experiencia !== "ninguna" }),
      V("maquinas", "¿Qué máquinas sabes manejar?", [["aspiradora", "Aspiradora"], ["lavatapetes", "Lavatapetes"], ["hidrolavadora", "Hidrolavadora"], ["brilladora", "Brilladora"], ["guadanadora", "Guadañadora"]]),
      V("certificados", "¿Qué certificados tienes?", [["aseo_hospitalario", "Aseo hospitalario o especializado"], ["alimentos", "Manipulación de alimentos"], ["residuos", "Manejo de residuos"], ["alturas", "Trabajo en alturas"], ["piscinas", "Mantenimiento de piscinas"], ["jardineria", "Jardinería"]]),
      { tipo: "trabajo", i: 0, t: "Tu último trabajo", si: () => r.experiencia !== "ninguna" }, { tipo: "trabajo", i: 1, t: "El trabajo anterior", si: () => r.experiencia !== "ninguna" }] },
    { titulo: "Para terminar", campos: [
      U("trabajo_antes", "¿Ya trabajaste en Action Clean?", [["si", "Sí"], ["no", "No"]]),
      U("como_supo", "¿Cómo supiste de nosotros?", [["conocido", "Por alguien que conozco"], ["whatsapp", "Por WhatsApp"], ["web", "Por la página web"], ["redes", "Por redes sociales"], ["otro", "Por otro medio"]]),
      { k: "hoja_vida", t: "Hoja de vida", tipo: "archivo", opcional: true, ayuda: "PDF o foto, hasta 5 MB. Si no la tienes a la mano, puedes enviar la solicitud sin ella.", mal: "El archivo debe ser PDF, JPG o PNG y pesar menos de 5 MB." },
      C("veraz", "La información que escribí es verdadera.")] },
  ];

  /* ───────── Dibujo ───────── */
  let n = 0;
  const etiqueta = (c) => [c.t, c.opcional && c.tipo !== "si" ? " (opcional)" : ""];
  function caja(tipo, nombre, valor, texto, marcada, alCambiar) {
    return h("label", { class: "opcion" }, h("input", { type: tipo, name: nombre, value: valor, checked: marcada, onchange: alCambiar }), h("span", {}, texto));
  }
  function campo(c) {
    const id = "c" + ++n;
    if (c.tipo === "privacidad") return h("div", { class: "privacidad" },
      h("p", {}, "Action Clean S.A.S. (NIT 900.078.033-3) usa estos datos para evaluar tu solicitud y, si continúas, para tu vinculación."),
      h("ul", {}, h("li", {}, "El proceso incluye un cuestionario que se califica con puntajes fijos. Recursos Humanos revisa el resultado antes de cerrar tu proceso."), h("li", {}, "No te pedimos datos de salud, familia ni cuenta bancaria en este formulario."), h("li", {}, "Puedes conocer, corregir o pedir que borremos tus datos escribiendo a contacto@actionclean.co.")));
    const pinta = (...x) => { const el = h(...x); el.dataset.campo = c.k; return el; };
    if (c.tipo === "texto") return pinta("label", { class: "campo" }, etiqueta(c), c.ayuda && h("span", { class: "ayuda" }, c.ayuda),
      h("input", { id, type: "text", inputmode: c.teclado?.(), autocomplete: c.auto || "off", maxlength: c.max, value: r[c.k] || "", oninput: (e) => { r[c.k] = e.target.value; limpiarMal(e.target); } }));
    if (c.tipo === "lista") return pinta("label", { class: "campo" }, etiqueta(c), h("select", { onchange: (e) => { r[c.k] = e.target.value; limpiarMal(e.target); const d = document.querySelector('[data-campo=documento] input'); if (c.k === "tipo_doc" && d) d.inputMode = r.tipo_doc === "PA" ? "text" : "numeric"; } },
      h("option", { value: "" }, "Elige"), c.ops.map(([v, t]) => h("option", { value: v, selected: r[c.k] === v }, t))));
    if (c.tipo === "una" || c.tipo === "varias") {
      const varias = c.tipo === "varias";
      return pinta("fieldset", {}, h("legend", {}, etiqueta(c)), c.ayuda && h("p", { class: "ayuda" }, c.ayuda), h("div", { class: "opciones" }, c.ops.map(([v, t]) =>
        caja(varias ? "checkbox" : "radio", id, v, t, varias ? r[c.k].includes(v) : r[c.k] === v, (e) => {
          if (varias) r[c.k] = e.target.checked ? [...r[c.k], v] : r[c.k].filter((x) => x !== v); else r[c.k] = v;
          limpiarMal(e.target); condiciones();
        }))));
    }
    if (c.tipo === "si") { const el = pinta("div", { class: "opciones" }, caja("checkbox", id, "si", c.t, r[c.k] === true, (e) => { r[c.k] = e.target.checked; limpiarMal(e.target); })); return el; }
    if (c.tipo === "archivo") return pinta("label", { class: "campo" }, etiqueta(c), h("span", { class: "ayuda" }, c.ayuda), h("input", { type: "file", accept: "application/pdf,image/jpeg,image/png", onchange: (e) => { archivo = e.target.files[0] || null; limpiarMal(e.target); } }));
    if (c.tipo === "trabajo") {
      const bloque = h("fieldset", {}, h("legend", {}, c.t, " (opcional)"), [["empresa", "Empresa", 100], ["cargo", "Cargo", 80], ["tiempo", "Cuánto tiempo", 60], ["referencia", "Quién puede dar referencia de ti", 100], ["telefono", "Teléfono de esa persona", 20]].map(([k, t, max]) =>
      h("label", { class: "campo" }, t, h("input", { type: "text", inputmode: k === "telefono" ? "tel" : null, autocomplete: "off", maxlength: max, value: r.trabajos[c.i][k] || "", oninput: (e) => { r.trabajos[c.i][k] = e.target.value; } }))));
      return c.i ? h("details", { class: "otro-trabajo", open: Object.values(r.trabajos[c.i]).some(Boolean) }, h("summary", {}, "Agregar otro trabajo"), bloque) : bloque;
    }
  }
  function condiciones() { for (const c of PASOS[paso].campos) if (c.si && c.el) c.el.hidden = !c.si(); }
  function pintar(enfocar = true) {
    const p = PASOS[paso];
    $("f-paso").textContent = `Paso ${paso + 1} de ${PASOS.length}`; $("f-barra").value = paso + 1;
    $("f-titulo").textContent = p.titulo; $("f-sub").textContent = p.sub || ""; $("f-sub").hidden = !p.sub;
    $("f-campos").replaceChildren(...p.campos.map((c) => (c.el = campo(c)))); condiciones();
    $("f-error").hidden = true; $("f-atras").hidden = paso === 0;
    $("f-seguir").textContent = paso === PASOS.length - 1 ? "Enviar solicitud" : "Continuar";
    if (paso === PASOS.length - 1 && archivo) { const a = document.querySelector("[data-campo=hoja_vida] .ayuda"); a.textContent = `Ya elegiste ${archivo.name}. Puedes cambiarlo.`; }
    mostrar("p-form"); if (enfocar) $("f-titulo").focus({ preventScroll: true });
  }
  function mostrar(id) {
    document.querySelectorAll(".pantalla").forEach((p) => { p.hidden = p.id !== id; p.removeAttribute("data-entrando"); });
    void $(id).offsetWidth; $(id).setAttribute("data-entrando", ""); scrollTo(0, 0);
  }

  /* ───────── Revisión ───────── */
  const celular = (v) => String(v || "").replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, "");
  function bien(c) {
    if (!c.k || (c.si && !c.si())) return true;
    const v = r[c.k], t = typeof v === "string" ? v.trim() : v;
    if (c.k === "documento") return (r.tipo_doc === "PA" ? /^[0-9A-Z]{4,20}$/i : /^\d{5,15}$/).test(String(t || "").replace(/[\s.\-]/g, ""));
    if (c.k === "celular") return /^3\d{9}$/.test(celular(t));
    if (c.k === "correo") return !t || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(t);
    if (c.k === "hoja_vida") return !archivo || (archivo.size <= 5242880 && /\.(pdf|jpe?g|png)$/i.test(archivo.name));
    if (c.opcional) return true;
    if (c.tipo === "varias") return v.length > 0;
    if (c.tipo === "si") return v === true;
    return !!t && (c.tipo !== "texto" || t.length >= 2);
  }
  function limpiarMal(el) { const z = el.closest("[data-mal]"); if (z) { z.removeAttribute("data-mal"); z.querySelector(".mal")?.remove(); el.removeAttribute("aria-describedby"); z.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid")); } }
  function marcarMal(c) {
    if (c.el.hasAttribute("data-mal")) return;
    const id = "m" + ++n; c.el.setAttribute("data-mal", ""); c.el.append(h("span", { class: "mal", id }, c.mal));
    const i = c.el.querySelector("input,select"); i.setAttribute("aria-describedby", id); i.setAttribute("aria-invalid", "true");
  }
  function revisar(p) {
    const malos = PASOS[p].campos.filter((c) => !bien(c));
    if (!malos.length) return true;
    malos.forEach(marcarMal);
    $("f-error").textContent = malos.length === 1 ? "Falta corregir un dato." : `Falta corregir ${malos.length} datos.`; $("f-error").hidden = false;
    const i = malos[0].el.querySelector("input,select"); i.focus({ preventScroll: true }); malos[0].el.scrollIntoView({ block: "center" });
    return false;
  }

  /* ───────── Navegación: el botón Atrás del celular vuelve un paso ───────── */
  // Solo en esta pestaña y se borra al enviar: el celular puede ser prestado.
  const guardar = () => { try { sessionStorage.setItem(LLAVE, JSON.stringify({ token, paso, r })); } catch { /* navegación privada */ } };
  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); if (enviando || !revisar(paso)) return;
    if (paso < PASOS.length - 1) { paso++; guardar(); history.pushState({ paso, d: (history.state?.d || 0) + 1 }, "", location.href); pintar(); } else enviar();
  });
  $("f-atras").addEventListener("click", () => {
    if (history.state?.d > 0) return history.back();
    paso--; guardar(); history.replaceState({ paso, d: 0 }, "", location.href); pintar();
  });
  addEventListener("popstate", (e) => { if (enviando || terminado) return; paso = Math.min(e.state?.paso ?? 0, PASOS.length - 1); guardar(); pintar(); });

  /* ───────── Red ───────── */
  async function pedir(accion, datos = {}) {
    const f = new FormData(); f.append("accion", accion); f.append("token", token);
    for (const [k, v] of Object.entries(datos)) if (v != null) f.append(k, v);
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 60000);
    try { return await (await fetch(API, { method: "POST", body: f, signal: corte.signal, credentials: "omit" })).json(); }
    catch { return { resultado: "sin_red" }; } finally { clearTimeout(reloj); }
  }
  function problema(titulo, texto, reintentar) { $("x-titulo").textContent = titulo; $("x-texto").textContent = texto; alReintentar = reintentar || null; $("x-reintentar").hidden = !reintentar; mostrar("p-problema"); }
  $("x-reintentar").addEventListener("click", () => alReintentar?.());
  function listo(codigo) { terminado = true; try { sessionStorage.removeItem(LLAVE); } catch { /* */ } $("l-codigo").textContent = codigo; mostrar("p-listo"); }
  function fallo(x, reintentar) {
    if (x.resultado === "enlace_usado" && x.codigo) return listo(x.codigo);
    if (x.resultado === "enlace_vencido") return problema("Este enlace ya no sirve", "Venció o pediste uno más nuevo. Pídele otro a Clara por WhatsApp.");
    if (x.resultado === "sin_red") return problema("No hay conexión", "Revisa los datos o el wifi e intenta de nuevo. Lo que escribiste sigue aquí y no se envía dos veces.", reintentar);
    problema("No se pudo enviar", "Algo falló de nuestro lado. Lo que escribiste sigue aquí. Intenta de nuevo.", reintentar);
  }
  async function enviar() {
    if (enviando) return; enviando = true;
    $("e-texto").textContent = "Enviando tu solicitud…"; mostrar("p-espera");
    const sinExp = r.experiencia === "ninguna";
    const x = await pedir("enviar", { datos: JSON.stringify({ ...r, trabajo_antes: r.trabajo_antes === "si", lugares: sinExp ? [] : r.lugares, trabajos: sinExp ? [] : r.trabajos }), hoja_vida: archivo });
    enviando = false;
    if (x.resultado === "ok") return listo(x.codigo);
    if (x.resultado === "revisar" || (x.resultado === "error" && x.campo)) {
      const i = PASOS.findIndex((p) => p.campos.some((c) => c.k === x.campo));
      if (i >= 0) { paso = i; pintar(false); const c = PASOS[i].campos.find((y) => y.k === x.campo); marcarMal(c); $("f-error").textContent = "Falta corregir un dato."; $("f-error").hidden = false; c.el.scrollIntoView({ block: "center" }); return; }
    }
    fallo(x, enviar);
  }
  async function abrir() {
    $("e-texto").textContent = "Abriendo…"; mostrar("p-espera");
    if (!/^[0-9a-f]{48}$/.test(token)) return fallo({ resultado: "enlace_vencido" });
    const x = await pedir("ver");
    if (x.resultado === "sin_red") return problema("No hay conexión", "Revisa los datos o el wifi e intenta de nuevo.", abrir);
    if (x.resultado !== "ok") return x.resultado === "error" ? problema("No se pudo abrir", "Algo falló de nuestro lado. Intenta de nuevo.", abrir) : fallo(x);
    try { const g = JSON.parse(sessionStorage.getItem(LLAVE)); if (g?.token === token) { Object.assign(r, g.r); paso = g.paso; } } catch { /* sin borrador */ }
    if (history.state?.paso !== paso) history.replaceState({ paso, d: 0 }, "", location.href);
    pintar(false);
  }
  $("prueba").hidden = !(location.pathname.includes("/staging") || ["localhost", "127.0.0.1"].includes(location.hostname));
  addEventListener("hashchange", () => location.reload());
  abrir();
})();

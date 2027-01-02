/* Después de la solicitud: cuestionario de situaciones y certificados. Mismo patrón de postular.js:
   enlace personal después de #, el servidor valida todo. Los puntajes no están aquí. */
"use strict";
(() => {
  const API = "https://yunevkubrndtccgocwfg.supabase.co/functions/v1/seleccion";
  const SITUACIONES = [
    ["Necesitas limpiar un baño y encuentras un envase sin etiqueta. Parece el producto de siempre y vas con poco tiempo.", [["a", "Pruebo un poco en una esquina para ver si es"], ["b", "No lo uso, lo dejo aparte y pregunto cuál debo usar"], ["c", "Lo uso, porque parece el de siempre"], ["d", "Uso otro producto que sí tenga etiqueta y aviso al terminar"]]],
    ["Una mancha no sale. Alguien te dice que mezclando blanqueador con otro producto sale más rápido.", [["a", "No los mezclo y sigo con el mismo producto hasta donde salga"], ["b", "Los mezclo en poca cantidad"], ["c", "No los mezclo y pregunto qué producto sirve para esa mancha"], ["d", "Los mezclo con la ventana abierta"]]],
    ["Acabas de trapear un pasillo y empieza a pasar gente.", [["a", "Sigo, porque el piso seca rápido"], ["b", "Les digo en voz alta que tengan cuidado"], ["c", "Espero a que pasen y vuelvo a trapear"], ["d", "Pongo el aviso de piso mojado y les indico por dónde pasar"]]],
    ["Limpiando encuentras dinero en el piso. No hay nadie cerca.", [["a", "No lo guardo conmigo, aviso de inmediato a mi supervisor y dejo registro"], ["b", "Lo guardo y espero a ver si alguien pregunta"], ["c", "Lo dejo donde está y aviso al terminar el turno"], ["d", "Lo dejo donde está y no digo nada"]]],
    ["Vas en camino y sabes que llegarás 20 minutos tarde.", [["a", "Llego y explico si me preguntan"], ["b", "Le pido a otra persona que diga que ya llegué"], ["c", "Aviso cuando ya estoy llegando"], ["d", "Aviso apenas lo sé y digo a qué hora llego"]]],
    ["Sin querer rompes un objeto del cliente. Nadie te vio.", [["a", "Lo cuento al final del turno"], ["b", "Aviso de inmediato a mi supervisor y cuento qué pasó"], ["c", "Lo arreglo como pueda y sigo"], ["d", "No digo nada, a menos que pregunten"]]],
    ["El cliente te reclama con mal tono porque algo quedó sucio.", [["a", "Le respondo con el mismo tono para que me respete"], ["b", "Lo escucho, reviso con él qué falta y lo corrijo o aviso al supervisor"], ["c", "Lo corrijo en silencio para no discutir"], ["d", "Le explico que eso no era tarea mía"]]],
    ["Una persona de tu equipo no está haciendo su parte y te toca trabajar de más.", [["a", "Hago su parte y no digo nada"], ["b", "Hago solo lo mío, aunque el trabajo quede incompleto"], ["c", "Se lo cuento a los demás compañeros"], ["d", "Hablo con esa persona con respeto y, si sigue igual, le aviso al supervisor"]]],
    ["Tu supervisor te explica un procedimiento nuevo y no entendiste un paso.", [["a", "Lo hago como lo he hecho en otros sitios"], ["b", "Empiezo con lo que sí entendí y pregunto al llegar a ese paso"], ["c", "Le pido que me lo repita antes de empezar"], ["d", "Lo hago como me parezca y veo si queda bien"]]],
    ["El cliente te pide algo que no está en tu lista de tareas y que quita tiempo.", [["a", "Le digo con amabilidad que lo consulto con mi supervisor, y lo consulto"], ["b", "Le digo que no me toca"], ["c", "Lo hago de una vez y dejo sin terminar mi lista"], ["d", "Lo hago, si me queda tiempo, y aviso después"]]]
  ];
  const $ = (id) => document.getElementById(id);
  const [token, modo] = location.hash.slice(1).split("-"), LLAVE = "ac-proceso";
  let alReintentar = null, ocupado = false, alEnviar = null, alVolver = null;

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
  function mostrar(id) {
    document.querySelectorAll(".pantalla").forEach((p) => { p.hidden = p.id !== id; p.removeAttribute("data-entrando"); });
    void $(id).offsetWidth; $(id).setAttribute("data-entrando", ""); scrollTo(0, 0);
  }
  function problema(titulo, texto, reintentar) { $("x-titulo").textContent = titulo; $("x-texto").textContent = texto; alReintentar = reintentar || null; $("x-reintentar").hidden = !reintentar; mostrar("p-problema"); }
  function listo(titulo, texto) { try { sessionStorage.removeItem(LLAVE); } catch { /* */ } $("l-titulo").textContent = titulo; $("l-texto").textContent = texto; mostrar("p-listo"); }
  const espera = (t) => { $("e-texto").textContent = t; mostrar("p-espera"); };
  const error = (t) => { $("f-error").textContent = t || ""; $("f-error").hidden = !t; };
  $("x-reintentar").addEventListener("click", () => alReintentar?.());
  $("form").addEventListener("submit", (e) => { e.preventDefault(); if (!ocupado) alEnviar?.(); });
  $("f-atras").addEventListener("click", () => alVolver?.());

  async function pedir(accion, datos = {}) {
    const f = new FormData(); f.append("accion", accion); f.append("token", token);
    for (const [k, v] of Object.entries(datos)) if (v != null) f.append(k, v);
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 60000);
    try { return await (await fetch(API, { method: "POST", body: f, signal: corte.signal, credentials: "omit" })).json(); }
    catch { return { resultado: "sin_red" }; } finally { clearTimeout(reloj); }
  }
  function fallo(x, reintentar) {
    if (x.resultado === "tarea_lista") return listo("Ya recibimos esta parte", "Recursos Humanos la revisa y te escribe.");
    if (x.resultado === "enlace_vencido") return problema("Este enlace ya no sirve", "Venció o hay uno más nuevo. Escríbele «Quiero trabajar» a Clara y te manda otro.");
    if (x.resultado === "sin_red") return problema("No hay conexión", "Revisa los datos o el wifi e intenta de nuevo. Lo que hiciste sigue aquí.", reintentar);
    problema("Algo falló de nuestro lado", "Lo que hiciste sigue aquí. Intenta de nuevo.", reintentar);
  }

  /* ───────── Cuestionario: una situación por pantalla ───────── */
  function cuestionario() {
    let i = -1, r = {};
    try { const g = JSON.parse(sessionStorage.getItem(LLAVE)); if (g?.token === token) { r = g.r; i = Math.min(g.i, 9); } } catch { /* sin borrador */ }
    const orden = SITUACIONES.map(([, ops]) => ops.map((o) => [Math.random(), o]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
    const guardar = () => { try { sessionStorage.setItem(LLAVE, JSON.stringify({ token, i, r })); } catch { /* navegación privada */ } };
    function pintar() {
      error(""); $("avance").hidden = i < 0; $("f-atras").hidden = i < 0;
      if (i < 0) {
        $("f-titulo").textContent = "10 situaciones del trabajo";
        $("f-campos").replaceChildren(h("div", { class: "privacidad" }, h("p", {}, "Elige lo que harías. Toma unos 10 minutos y no necesitas experiencia."), h("p", {}, "El resultado ayuda a Recursos Humanos a conocerte mejor. No es una oferta de trabajo."), h("p", {}, "Si prefieres que alguien te lea las preguntas, puedes responder en nuestra sede: Carrera 69 N.º 46-15, Medellín.")));
        $("f-seguir").textContent = "Empezar";
      } else {
        $("f-paso").textContent = `Situación ${i + 1} de 10`; $("f-barra").value = i + 1;
        $("f-titulo").textContent = "¿Qué harías?";
        $("f-campos").replaceChildren(h("fieldset", {}, h("legend", {}, SITUACIONES[i][0]), h("div", { class: "opciones" }, orden[i].map(([v, t]) =>
          h("label", { class: "opcion" }, h("input", { type: "radio", name: "s", value: v, checked: r["s" + (i + 1)] === v, onchange: () => { r["s" + (i + 1)] = v; guardar(); error(""); } }), h("span", {}, t))))));
        $("f-seguir").textContent = i === 9 ? "Enviar respuestas" : "Continuar";
      }
      mostrar("p-form"); $("f-titulo").focus({ preventScroll: true });
    }
    async function enviar() {
      const falta = SITUACIONES.findIndex((_, n) => !r["s" + (n + 1)]);
      if (falta >= 0) { i = falta; pintar(); return error("Falta responder esta situación."); }
      ocupado = true; espera("Enviando tus respuestas…");
      const x = await pedir("responder", { respuestas: JSON.stringify(r) }); ocupado = false;
      if (x.resultado === "ok") return listo("Recibimos tus respuestas", "Recursos Humanos las revisa y te escribe por WhatsApp con lo que sigue.");
      fallo(x, enviar);
    }
    alVolver = () => { i--; guardar(); pintar(); };
    alEnviar = () => {
      if (i >= 0 && !r["s" + (i + 1)]) { error("Elige una opción para continuar."); return document.querySelector("#f-campos input").focus(); }
      if (i === 9) return enviar();
      i++; guardar(); pintar();
    };
    pintar();
  }

  /* ───────── Certificados ───────── */
  const enlace = (u, t) => h("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, t);
  const DOCS = [
    ["cedula_frente", "Documento de identidad, por delante", () => "Que se vean los cuatro bordes y las letras, sin brillo."],
    ["cedula_reverso", "Documento de identidad, por detrás", () => null],
    ["eps", "Certificado de EPS", () => "Sirve el certificado, la consulta de la ADRES o una planilla de aportes de un trabajo anterior."],
    ["pension", "Certificado del fondo de pensión", () => "Sirve el certificado, la consulta del RUAF o una planilla de aportes de un trabajo anterior."],
    ["alimentos", "Manipulación de alimentos (opcional)", () => "Suma, pero no es obligatorio."],
    ["alturas", "Trabajo en alturas (opcional)", () => "Suma, pero no es obligatorio."],
  ];
  // Guía para quien no sabe de dónde sacar el certificado. Enlaces a páginas oficiales, revisados el 1-ene-2027.
  const PLANILLA = h("li", {}, h("b", {}, "¿Tienes una planilla de un trabajo anterior? "), "Súbele una foto donde se vean tu nombre, tu EPS y tu fondo de pensión. Tapa los datos de otras personas. La misma foto sirve para las dos casillas.");
  const paginas = (l) => h("ul", { class: "paginas" }, l.map(([t, u]) => h("li", {}, enlace(u, t))));
  const GUIA = {
    eps: () => [h("ol", {}, PLANILLA.cloneNode(true),
      h("li", {}, h("b", {}, "¿No sabes cuál es tu EPS? "), "Entra a la ", enlace("https://www.adres.gov.co/consulte-su-eps", "consulta gratis de la ADRES"), ", escribe tu documento y tómale una captura de pantalla al resultado."),
      h("li", {}, h("b", {}, "¿Ya sabes cuál es? "), "Entra a su página, busca \"Certificados\" y descarga el de afiliación. Algunas te piden crear una cuenta.")),
      paginas([["EPS SURA", "https://www.epssura.com"], ["Savia Salud", "https://www.saviasaludeps.com"], ["Nueva EPS", "https://www.nuevaeps.com.co"], ["Salud Total", "https://saludtotal.com.co"], ["Sanitas", "https://www.epssanitas.com"], ["Coosalud", "https://coosalud.com"]])],
    pension: () => [h("ol", {}, PLANILLA.cloneNode(true),
      h("li", {}, h("b", {}, "¿No sabes cuál es tu fondo? "), "Entra a la ", enlace("https://ruaf.sispro.gov.co", "consulta gratis del RUAF"), " y tómale una captura de pantalla al resultado. Ten a la mano la fecha de expedición de tu documento."),
      h("li", {}, h("b", {}, "¿Ya sabes cuál es? "), "Entra a su página, busca \"Certificados\" y descarga el de afiliación.")),
      paginas([["Colpensiones", "https://www.colpensiones.gov.co"], ["Protección", "https://www.proteccion.com"], ["Porvenir", "https://www.porvenir.com.co/certificados-y-extractos"], ["Colfondos", "https://www.colfondos.com.co"], ["Skandia", "https://www.skandia.co"]])],
  };
  // Para quien nunca ha estado afiliado. En orden alfabético y sin recomendar: la elección es libre.
  // EPS autorizadas en Medellín para el régimen contributivo (Ministerio de Salud, 27-feb-2026). Revisar cada año.
  const NO_SE = "No sabe cuál elegir";
  const AFILIAR = { eps: ["EPS SURA", "Nueva EPS", "Salud Total", "Savia Salud"], pension: ["Colfondos", "Colpensiones", "Porvenir", "Protección", "Skandia"] };
  // La guía se puede leer siempre, también cuando ya se enviaron los certificados o el enlace venció.
  function soloGuia(nota) {
    $("g-nota").textContent = nota || "Son dos: el de tu EPS y el de tu fondo de pensión. Sacarlos es gratis.";
    $("g-campos").replaceChildren(...[["eps", "Certificado de EPS"], ["pension", "Certificado del fondo de pensión"]].map(([k, t]) => h("section", { class: "doc" }, h("h2", {}, t), h("div", { class: "guia" }, GUIA[k]()))));
    mostrar("p-guia");
  }
  // Las fotos del celular pesan mucho: se reducen antes de subirlas. Los PDF van tal cual.
  async function reducir(a) {
    if (!/^image\//.test(a.type) || a.size < 1200000) return a;
    try {
      const b = await createImageBitmap(a), k = Math.min(1, 2200 / Math.max(b.width, b.height)), c = document.createElement("canvas");
      c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
      return (await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85))) || a;
    } catch { return a; }
  }
  function certificados(x) {
    const est = { ...x.archivos }, r = { autoriza: Object.keys(est).length > 0, consultas: false, expedicion: "", afiliar_eps: x.afiliar.eps || "", afiliar_pension: x.afiliar.pension || "" };
    const nunca = { eps: !!r.afiliar_eps, pension: !!r.afiliar_pension }, cajas = {};
    const docs = DOCS.filter(([k]) => !(k === "cedula_reverso" && x.tipo_doc === "PA"));
    const casilla = (k, t) => h("div", { class: "opciones" }, h("label", { class: "opcion" }, h("input", { type: "checkbox", id: "k-" + k, checked: r[k], onchange: (e) => { r[k] = e.target.checked; error(""); } }), h("span", {}, t)));
    function elegir(k) {
      const c = "afiliar_" + k, eps = k === "eps", v = r[c], fija = AFILIAR[k].includes(v) || v === NO_SE;
      const cual = h("label", { class: "campo", hidden: !v || fija }, eps ? "¿Cuál EPS?" : "¿Cuál fondo?", h("input", { type: "text", maxlength: 80, value: fija ? "" : v, oninput: (ev) => { r[c] = ev.target.value; error(""); } }));
      const ayuda = h("p", { hidden: v !== NO_SE }, "No hay problema. Recursos Humanos te explica las opciones y tú eliges.");
      return h("div", {}, h("label", { class: "campo" }, eps ? "¿A qué EPS te quieres afiliar?" : "¿A qué fondo te quieres afiliar?", h("select", { onchange: (ev) => { const x = ev.target.value; r[c] = x === "otra" ? "" : x; cual.hidden = x !== "otra"; cual.querySelector("input").value = ""; ayuda.hidden = x !== NO_SE; error(""); if (x === "otra") cual.querySelector("input").focus(); } },
        h("option", { value: "" }, "Elige"), AFILIAR[k].map((x) => h("option", { value: x, selected: x === v }, x)), h("option", { value: "otra", selected: !!v && !fija }, eps ? "Otra" : "Otro"), h("option", { value: NO_SE, selected: v === NO_SE }, "No sé cuál elegir"))), cual, ayuda);
    }
    function caja([k, titulo, ayuda], aviso, subiendo) {
      const e = est[k], lista = e === "bien" || e === "por_revisar", afilia = nunca[k] !== undefined;
      const el = h("section", { class: "doc" }, h("h2", {}, titulo),
        lista ? h("p", { class: "hecho" }, e === "bien" ? "Revisado. Está bien." : "Recibido.") : e === "repetir" ? h("p", { class: "repetir" }, "No se alcanza a leer. Súbelo otra vez.") : !nunca[k] && ayuda() && h("p", {}, ayuda()),
        GUIA[k] && !lista && !nunca[k] && h("details", { class: "guia", open: modo === "guia" }, h("summary", {}, "¿No sabes dónde sacarlo? Mira cómo"), GUIA[k]()),
        aviso && h("p", { class: "mal", role: "alert" }, aviso),
        e !== "bien" && !nunca[k] && h("label", { class: "subir", "aria-disabled": subiendo ? "true" : null }, h("input", { type: "file", accept: "image/jpeg,image/png,application/pdf", disabled: subiendo, "aria-label": titulo, onchange: (ev) => subir(k, ev.target.files[0]) }), subiendo ? "Subiendo…" : lista ? "Cambiar archivo" : "Tomar foto o elegir archivo"),
        afilia && !lista && h("label", { class: "opcion" }, h("input", { type: "checkbox", checked: nunca[k], onchange: (ev) => { nunca[k] = ev.target.checked; if (!nunca[k]) r["afiliar_" + k] = ""; error(""); poner(k); } }), h("span", {}, k === "eps" ? "Nunca he tenido EPS" : "Nunca he tenido fondo de pensión")),
        afilia && !lista && nunca[k] && elegir(k));
      el.dataset.doc = k; return el;
    }
    const poner = (k, aviso, subiendo) => { const n = caja(docs.find((d) => d[0] === k), aviso, subiendo); cajas[k].replaceWith(n); cajas[k] = n; };
    let subidas = 0;
    async function subir(k, a) {
      if (!a) return;
      if (!r.autoriza) { poner(k); error("Primero marca la autorización de documentos."); $("k-autoriza").focus(); return $("k-autoriza").scrollIntoView({ block: "center" }); }
      error(""); poner(k, null, true); subidas++;
      const b = await reducir(a), y = b.size > 5242880 ? { resultado: "revisar" } : await pedir("subir", { autoriza: "si", tipo: k, archivo: b });
      subidas--;
      if (y.resultado === "ok") est[k] = "por_revisar"; else if (y.resultado === "ya_revisado") est[k] = "bien";
      else if (["enlace_vencido", "tarea_lista"].includes(y.resultado)) return fallo(y);
      poner(k, { revisar: "Debe ser una foto o un PDF de menos de 5 MB.", sin_red: "No hay conexión. Intenta de nuevo.", error: "No se pudo subir. Intenta de nuevo." }[y.resultado]);
    }
    alVolver = null; $("f-atras").hidden = true; $("avance").hidden = true;
    $("f-titulo").textContent = "Tus certificados"; $("f-seguir").textContent = "Terminar";
    for (const d of docs) cajas[d[0]] = caja(d);
    $("f-campos").replaceChildren(h("p", { class: "sub" }, "Con esto podemos agendar tu entrevista. Puedes salir y volver con el mismo enlace: lo que subas queda guardado."),
      casilla("autoriza", "Autorizo a Action Clean S.A.S. a usar mi documento de identidad y mis certificados de EPS y pensión para este proceso y, si me contratan, para mis afiliaciones. Si no continúo, se borran en 30 días."),
      ...docs.map((d) => cajas[d[0]]),
      h("label", { class: "campo" }, "Fecha de expedición del documento", h("span", { class: "ayuda" }, "En la cédula está por detrás."), h("input", { type: "date", id: "k-exp", max: new Date().toISOString().slice(0, 10), onchange: (e) => { r.expedicion = e.target.value; error(""); } })),
      ...(x.falta_consultas ? [h("h2", { class: "subtitulo" }, "Consulta de antecedentes"), h("p", { class: "sub" }, "No la autorizaste en la solicitud. Sin ella no podemos agendar la entrevista."),
        casilla("consultas", "Autorizo a Action Clean S.A.S. a consultar con mi documento mis antecedentes en las páginas de la Policía Nacional, la Procuraduría y la Contraloría, solo para este proceso de selección. Un registro no me descarta automáticamente y puedo explicar mi caso.")] : []));
    alEnviar = async () => {
      if (subidas) return error("Espera a que termine de subir el archivo.");
      if (!r.autoriza) { error("Marca la autorización de documentos."); return $("k-autoriza").focus(); }
      const falta = docs.slice(0, x.tipo_doc === "PA" ? 3 : 4).find(([k]) => !["bien", "por_revisar"].includes(est[k]) && !(nunca[k] && r["afiliar_" + k].trim()));
      if (falta) { poner(falta[0], nunca[falta[0]] ? "Elige a cuál te quieres afiliar." : "Falta este archivo."); cajas[falta[0]].scrollIntoView({ block: "center" }); return error("Falta un documento. Si no lo tienes ahora, puedes volver después con este enlace."); }
      if (!r.expedicion) { error("Escribe la fecha de expedición del documento."); return $("k-exp").focus(); }
      if (x.falta_consultas && !r.consultas) { error("Falta la autorización para consultar antecedentes."); return $("k-consultas").focus(); }
      ocupado = true; $("f-seguir").disabled = true;
      const y = await pedir("terminar", { autoriza: "si", expedicion: r.expedicion, afiliar_eps: nunca.eps ? r.afiliar_eps : "", afiliar_pension: nunca.pension ? r.afiliar_pension : "", consultas: r.consultas ? "si" : "no" });
      ocupado = false; $("f-seguir").disabled = false;
      if (y.resultado === "ok") return listo("Recibimos tus certificados", "Recursos Humanos revisa que se lean bien y te escribe para agendar la entrevista.");
      if (y.resultado === "revisar") { error("Revisa la fecha de expedición."); return $("k-exp").focus(); }
      if (y.resultado === "sin_red") return error("No hay conexión. Intenta de nuevo.");
      if (y.resultado === "error") return error("Algo falló de nuestro lado. Intenta de nuevo.");
      fallo(y);
    };
    mostrar("p-form");
    if (modo === "guia") (cajas[["eps", "pension"].find((k) => cajas[k].querySelector(".guia"))] || $("f-titulo")).scrollIntoView();
  }

  async function abrir() {
    if (token === "guia") return soloGuia();
    espera("Abriendo…");
    if (!/^[0-9a-f]{48}$/.test(token)) return fallo({ resultado: "enlace_vencido" });
    const x = await pedir("tarea");
    const yaEsta = (k) => x.afiliar?.[k] || ["bien", "por_revisar"].includes(x.archivos?.[k]);
    if (modo === "guia" && (x.resultado === "tarea_lista" || (x.tarea === "requisitos" && yaEsta("eps") && yaEsta("pension")))) return soloGuia("Ya recibimos lo de tu EPS y tu fondo de pensión. Si Recursos Humanos te pide un certificado, aquí ves cómo sacarlo.");
    if (modo === "guia" && x.resultado === "enlace_vencido") return soloGuia("Este enlace ya no sirve para subir archivos. Escríbele \"Quiero trabajar\" a Clara y te manda otro.");
    if (x.resultado !== "ok") return fallo(x, abrir);
    if (x.tarea === "cuestionario") cuestionario(); else certificados(x);
  }
  $("prueba").hidden = !(location.pathname.includes("/staging") || ["localhost", "127.0.0.1"].includes(location.hostname));
  addEventListener("hashchange", () => location.reload());
  abrir();
})();

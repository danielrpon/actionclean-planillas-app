/* Intranet · Action Clean · Selección (fase 1): de la solicitud de empleo a «lista para contrato».
   Solo lectura por RLS (puede_seleccion). Toda escritura pasa por sel_paso(), que revisa la etapa y deja rastro. */
"use strict";

const Seleccion = (() => {
const DIA = 86400000;
const ETAPAS = [["revision", "Revisión de la solicitud"], ["entrevista", "Entrevista"], ["psicotecnicas", "Pruebas psicotécnicas"], ["cliente", "Aprobación del cliente"], ["documentos", "Documentos y examen"], ["contrato", "Lista para contrato"]];
const NOMBRE_ETAPA = Object.fromEntries(ETAPAS);
const MOTIVOS = ["No cumple la experiencia requerida", "No tiene la disponibilidad", "No asistió", "No pasó la entrevista", "No pasó las pruebas", "El cliente no aprobó", "Documentos incompletos", "No apta para el cargo", "La persona desistió", "Solicitud duplicada"];
const TXT = {
  tipo_doc: { CC: "Cédula", CE: "Cédula de extranjería", PPT: "PPT", PA: "Pasaporte" },
  cargo: { aseo: "Aseo general", aseo_hospitalario: "Aseo hospitalario", cafeteria: "Cafetería o cocina", jardineria: "Jardinería", piscinas: "Piscinas", alturas: "Trabajo en alturas", mantenimiento: "Mantenimiento" },
  disponibilidad: { completo: "Tiempo completo", medio: "Medio tiempo", fines_semana: "Fines de semana", noches: "Noches", por_dias: "Turnos por días" },
  desde: { inmediata: "De inmediato", quince_dias: "En unos 15 días", un_mes: "En un mes o más" },
  transporte: { publico: "Transporte público", moto: "Moto", carro: "Carro", bicicleta: "Bicicleta", a_pie: "A pie" },
  experiencia: { ninguna: "Sin experiencia", menos_1: "Menos de 1 año", "1_a_3": "Entre 1 y 3 años", mas_3: "Más de 3 años" },
  lugares: { oficinas: "Oficinas", clinicas: "Clínicas", edificios: "Edificios", casas: "Casas de familia", obra: "Terminación de obra", cocina: "Cocina o restaurante", jardines: "Jardines", piscinas: "Piscinas" },
  maquinas: { aspiradora: "Aspiradora", lavatapetes: "Lavatapetes", hidrolavadora: "Hidrolavadora", brilladora: "Brilladora", guadanadora: "Guadañadora" },
  certificados: { aseo_hospitalario: "Aseo hospitalario", alimentos: "Manipulación de alimentos", residuos: "Manejo de residuos", alturas: "Trabajo en alturas", piscinas: "Piscinas", jardineria: "Jardinería" },
  como_supo: { conocido: "Por un conocido", whatsapp: "Por WhatsApp", web: "Página web", redes: "Redes sociales", otro: "Otro medio" },
  concepto: { recomendada: "Recomendada", con_reservas: "Recomendada con reservas" },
  examen: { apta: "Apta", restricciones: "Apta con restricciones", no_apta: "No apta" },
};
const ERRORES = { sin_permiso: "Su cuenta no tiene permiso para esto.", etapa_cambio: "Otra persona ya movió esta solicitud. Se actualizó la pantalla.", fecha_invalida: "Elija una fecha y hora futuras.", modalidad_requerida: "Elija si es presencial o virtual.", lugar_requerido: "Escriba el lugar o el enlace.", concepto_requerido: "Elija el concepto.", profesional_requerido: "Escriba el nombre del profesional en psicología.", cliente_requerido: "Escriba el nombre del cliente.", sin_autorizacion_cliente: "La persona no autorizó compartir sus datos con el cliente. Pídale la autorización antes.", documentos_incompletos: "Faltan documentos o el concepto del examen.", motivo_requerido: "Elija el motivo." };
const errorTexto = (e) => { const m = (e && e.message) || ""; for (const [k, v] of Object.entries(ERRORES)) if (m.includes(k)) return v; return "No se pudo guardar. Intente de nuevo."; };
const ui = { filtro: "hacer", etapa: "", buscar: "" };
let filas = [], falla = false, enlaceNuevo = null;

const fmt = (d, o) => new Intl.DateTimeFormat("es-CO", { timeZone: TZ, ...o }).format(new Date(d)).replace(/\s(?=[ap]\.)/g, "\u00a0");
const fDia = (d) => fmt(d, { day: "numeric", month: "short" });
const fHora = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const diaBog = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
const dias = (d) => Math.round((Date.parse(diaBog(Date.now())) - Date.parse(diaBog(d))) / DIA);
const hace = (d) => { const x = dias(d); return x <= 0 ? "hoy" : x === 1 ? "ayer" : `hace ${x} días`; };
const nombre = (s) => `${s.nombres} ${s.apellidos}`;
const chip = (e, t) => h("span", { class: "estado", dataset: { e } }, t);
const lista = (k, v) => (v || []).map((x) => TXT[k][x] || x).join(", ");
const btn = (t, on, c = "") => h("button", { type: "button", class: "btn chico " + c, onclick: on }, t);
const campo = (t, el, ayuda) => h("label", { class: "campo" }, t, ayuda && h("span", { class: "ayuda" }, ayuda), el);
const sel = (ops, v, attrs = {}) => h("select", attrs, ops.map(([k, t]) => h("option", { value: k, selected: k === (v ?? "") }, t)));

/* ───────── Qué sigue. Umbral aprobado el 20-dic: sin revisar, amarillo desde el día siguiente. ───────── */
function siguiente(s) {
  if (s.estado === "cerrada") return { lista: "cerrada", e: "gris", t: s.motivo_cierre };
  const p = s.pasos[s.etapa] || {}, espera = dias(s.etapa_desde) >= 1 ? "amarillo" : "abierta";
  if (s.etapa === "revision") return { lista: "hacer", e: espera, t: "Revisar la solicitud" };
  if (s.etapa === "entrevista" || s.etapa === "psicotecnicas") {
    const que = s.etapa === "entrevista" ? "entrevista" : "pruebas";
    if (!p.cuando) return { lista: "hacer", e: espera, t: s.etapa === "entrevista" ? "Citar a entrevista" : "Citar a las pruebas" };
    return new Date(p.cuando) > new Date() ? { lista: "espera", e: "abierta", t: `${que === "pruebas" ? "Pruebas" : "Entrevista"}: ${fHora(p.cuando)}` } : { lista: "hacer", e: "amarillo", t: `Registrar el resultado de ${que === "pruebas" ? "las pruebas" : "la entrevista"}` };
  }
  if (s.etapa === "cliente") return p.requiere ? { lista: "espera", e: "abierta", t: `Espera a ${p.cliente}` } : { lista: "hacer", e: espera, t: "Definir si el cliente aprueba" };
  if (s.etapa === "documentos") return { lista: "hacer", e: espera, t: "Completar documentos y examen" };
  return { lista: "contrato", e: "verde", t: "Lista para contrato" };
}
async function cargar() {
  const { data, error } = await sb.from("sel_solicitudes").select("*").order("recibida_en", { ascending: false }).limit(2000);
  falla = !!error; if (error) return;
  filas = data; for (const s of filas) s._sig = siguiente(s);
}
const tareas = () => filas.filter((s) => s._sig.lista === "hacer").map((s) => ({ k: "aspirantes", e: s._sig.e, titulo: nombre(s), accion: s._sig.t, ruta: "aspirante=" + s.id, detalle: `${TXT.cargo[s.cargo]} · ${s.codigo} · en esta etapa desde ${hace(s.etapa_desde)}` }));
const buscables = () => filas.map((s) => ({ g: "Aspirantes", t: nombre(s), d: `${TXT.cargo[s.cargo]} · ${s.codigo}`, k: [s.documento, s.celular, s.municipio].join(" "), ruta: "aspirante=" + s.id }));
const pintar = () => Intranet.pintar();
function vista(r) {
  if (falla) return [h("div", { class: "vacio" }, h("b", {}, "No se pudo cargar Selección"), "Revise su conexión y vuelva a intentar.", h("p", {}, btn("Reintentar", async () => { await cargar(); pintar(); }, "sec")))];
  const m = r.match(/^aspirante=(.+)$/); return (m ? vFicha(m[1]) : vLista()).flat();
}

/* ───────── Lista ───────── */
function vLista() {
  const q = norm(ui.buscar), base = filas.filter((s) => (!ui.etapa || s.etapa === ui.etapa) && (!q || norm([nombre(s), s.codigo, s.documento, s.celular, s.municipio].join(" ")).includes(q)));
  const grupos = [["hacer", "Por hacer"], ["espera", "En espera"], ["contrato", "Listas para contrato"], ["cerrada", "No continuaron"]].map(([k, t]) => [k, t, base.filter((s) => s._sig.lista === k)]);
  const ver = grupos.find((g) => g[0] === ui.filtro)[2].slice().sort((a, b) => ORDEN_U[a._sig.e] - ORDEN_U[b._sig.e] || a.etapa_desde.localeCompare(b.etapa_desde));
  const vacio = { hacer: ["Nada por hacer", "Cuando una solicitud necesite su acción, aparece aquí."], espera: ["Nadie en espera", "Aquí quedan las citas agendadas y las que esperan al cliente."], contrato: ["Ninguna lista todavía", "Aquí quedan las personas que completaron documentos y examen."], cerrada: ["Ninguna cerrada", "Aquí quedan las solicitudes que no siguieron, con su motivo."] }[ui.filtro];
  const buscar = h("input", { type: "search", value: ui.buscar, placeholder: "Nombre, documento, celular", "aria-label": "Buscar aspirantes", oninput: (ev) => { clearTimeout(vLista.t); vLista.t = setTimeout(() => { const pos = ev.target.selectionStart; ui.buscar = ev.target.value; pintar(); const n = document.querySelector(".barra input[type=search]"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 180); } });
  return [
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, "Aspirantes"), h("p", { class: "sub" }, "De la solicitud de empleo a lista para contrato.")), btn("Crear enlace de solicitud", crearEnlace)),
    enlaceNuevo && h("section", { class: "panel enlace-nuevo" }, h("h2", {}, "Enlace para una persona"), h("p", { class: "detalle" }, "Sirve una sola vez y vence en 7 días. Envíelo solo a quien va a llenar la solicitud."),
      h("input", { type: "text", readonly: true, value: enlaceNuevo, "aria-label": "Enlace de solicitud", onfocus: (ev) => ev.target.select() }),
      h("div", { class: "fila" }, btn("Copiar enlace", () => copiar(enlaceNuevo, "Enlace copiado.")), btn("Cerrar", () => { enlaceNuevo = null; pintar(); }, "sec"))),
    h("div", { class: "barra" }, h("div", { class: "filtros", role: "group", "aria-label": "Filtrar" }, grupos.map(([k, t, g]) => h("button", { type: "button", class: "filtro", "aria-pressed": String(ui.filtro === k), onclick: () => { ui.filtro = k; pintar(); } }, t, h("b", {}, g.length)))),
      h("div", { class: "barra-der" }, buscar, sel([["", "Todas las etapas"], ...ETAPAS], ui.etapa, { "aria-label": "Etapa", onchange: (ev) => { ui.etapa = ev.target.value; pintar(); } }))),
    h("div", { class: "tabla-envoltura" }, ver.length ? h("table", { class: "tabla clic" }, h("thead", {}, h("tr", {}, ["Persona", "Cargo", "Recibida", "Etapa", "Qué sigue"].map((x) => h("th", {}, x)))),
      h("tbody", {}, ver.map((s) => h("tr", { onclick: () => Intranet.ir("aspirante=" + s.id) },
        h("td", {}, h("a", { href: "#aspirante=" + s.id, class: "nombre", onclick: (ev) => ev.stopPropagation() }, nombre(s)), h("small", {}, s.codigo)),
        h("td", {}, TXT.cargo[s.cargo], h("small", {}, s.municipio)), h("td", { class: "h" }, fDia(s.recibida_en), h("small", {}, hace(s.recibida_en))),
        h("td", {}, NOMBRE_ETAPA[s.etapa], h("small", {}, `Etapa ${ETAPAS.findIndex((x) => x[0] === s.etapa) + 1} de ${ETAPAS.length}`)), h("td", {}, chip(s._sig.e, s._sig.t))))))
      : h("div", { class: "vacio" }, h("b", {}, q || ui.etapa ? "Sin resultados" : vacio[0]), q || ui.etapa ? "Pruebe con otra palabra o con todas las etapas." : vacio[1])),
  ];
}
async function copiar(t, ok) { try { await navigator.clipboard.writeText(t); toast(ok); } catch { toast("No se pudo copiar. Selecciónelo y cópielo a mano.", "error"); } }
async function crearEnlace(ev) {
  const b = ev.currentTarget; b.disabled = true;
  const { data, error } = await sb.rpc("sel_crear_enlace"); b.disabled = false;
  if (error) return toast(errorTexto(error), "error");
  enlaceNuevo = new URL("postular.html", location.href.split("#")[0]).href + "#" + data; pintar();
}

/* ───────── Ficha ───────── */
async function mover(s, accion, datos, ok, b) {
  if (b) b.disabled = true;
  const { error } = await sb.rpc("sel_paso", { p_id: s.id, p_etapa: s.etapa, p_accion: accion, p_datos: datos || {} });
  if (error) { if (b) b.disabled = false; toast(errorTexto(error), "error"); if (!/etapa_cambio/.test(error.message)) return false; }
  else toast(ok);
  await cargar(); pintar(); return !error;
}
function cierre(s) {
  const m = sel([["", "Motivo"], ...MOTIVOS.map((x) => [x, x])], "", { "aria-label": "Motivo por el que no continúa" });
  return h("span", { class: "perder" }, m, btn("No continúa", (ev) => { if (!m.value) { m.focus(); return toast("Elija el motivo.", "error"); } mover(s, "cerrar", { motivo: m.value }, "Solicitud cerrada.", ev.currentTarget); }, "peligro"));
}
// Hora de Bogotá, venga de donde venga el equipo.
const aISO = (dia, hora) => dia && hora ? `${dia}T${hora}:00-05:00` : null;
const horaBog = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
function cita(s, p, lugar) {
  const d = h("input", { type: "date", min: diaBog(Date.now()), value: p.cuando ? diaBog(p.cuando) : "" }), t = h("input", { type: "time", value: p.cuando ? horaBog(p.cuando) : "09:00" });
  const l = h("input", { type: "text", maxlength: 300, value: p.lugar || lugar }), m = sel([["presencial", "Presencial"], ["virtual", "Virtual"]], p.modalidad || "presencial", { onchange: () => { if (m.value === "virtual" && l.value === lugar) l.value = ""; else if (m.value === "presencial" && !l.value) l.value = lugar; } });
  return [h("div", { class: "rejilla" }, campo("Fecha", d), campo("Hora", t), campo("Modalidad", m), campo("Lugar o enlace", l)),
    btn(p.cuando ? "Cambiar la cita" : "Guardar la cita", (ev) => { const c = aISO(d.value, t.value); if (!c) { d.focus(); return toast("Elija la fecha y la hora.", "error"); } mover(s, "citar", { cuando: c, modalidad: m.value, lugar: l.value }, "Cita guardada. Falta enviar el mensaje.", ev.currentTarget); }, p.cuando ? "sec" : "")];
}
const SEDE = "Carrera 69 N.º 46-15, Medellín";
const TRABAJO = {
  revision: (s) => [s.avisos.includes("duplicada") && h("p", { class: "nota rev" }, "Al llegar, esta cédula ya tenía otra solicitud en proceso."), s.avisos.includes("trabajo_antes") && h("p", { class: "nota rev" }, "Ya trabajó en Action Clean. Si se contrata, el período de prueba no aplica igual: consúltelo con Jorge."),
    h("div", { class: "fila" }, btn("Pasa a entrevista", (ev) => mover(s, "pasa", {}, "Pasó a entrevista.", ev.currentTarget)), cierre(s))],
  entrevista: (s, p) => [...cita(s, p, SEDE), h("div", { class: "fila" }, btn("Pasó la entrevista", (ev) => mover(s, "pasa", {}, "Pasó a pruebas psicotécnicas.", ev.currentTarget), p.cuando ? "" : "sec"), cierre(s))],
  psicotecnicas(s, p) {
    const c = sel([["", "Sin resultado"], ...Object.entries(TXT.concepto)], ""), prof = h("input", { type: "text", maxlength: 120 });
    return [h("p", { class: "detalle" }, "Las aplica e interpreta un profesional en psicología. Aquí se guarda solo su concepto, no la prueba ni las respuestas."), ...cita(s, p, SEDE),
      h("div", { class: "rejilla" }, campo("Concepto", c), campo("Profesional en psicología", prof)),
      h("div", { class: "fila" }, btn("Guardar concepto y seguir", (ev) => mover(s, "pasa", { concepto: c.value, profesional: prof.value }, "Concepto guardado.", ev.currentTarget), p.cuando ? "" : "sec"), btn("Este cargo no las requiere", (ev) => mover(s, "no_aplica", {}, "Etapa omitida.", ev.currentTarget), "sec"), cierre(s))];
  },
  cliente(s, p) {
    if (p.requiere) return [h("p", { class: "nota rev" }, `En espera de ${p.cliente}. Mientras tanto la persona no puede trabajar, ni como prueba ni como reemplazo.`), h("div", { class: "fila" }, btn("El cliente aprobó", (ev) => mover(s, "pasa", {}, "Aprobación registrada.", ev.currentTarget)), cierre(s))];
    const c = h("input", { type: "text", maxlength: 120 });
    return [!s.aut_cliente && h("p", { class: "nota rev" }, "La persona no autorizó compartir sus datos con el cliente."), campo("Cliente que debe aprobar", c, "Déjelo vacío si no se requiere aprobación."),
      h("div", { class: "fila" }, btn("Queda en espera del cliente", (ev) => mover(s, "requiere", { cliente: c.value }, "Queda en espera del cliente.", ev.currentTarget)), btn("No requiere aprobación", (ev) => mover(s, "no_aplica", {}, "Etapa omitida.", ev.currentTarget), "sec"), cierre(s))];
  },
  documentos(s, p) {
    const v = { identidad: !!p.identidad, eps: !!p.eps, pension: !!p.pension, examen: p.examen || "", restriccion_revisada: !!p.restriccion_revisada };
    const chk = (k, t) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: v[k], onchange: (e) => { v[k] = e.target.checked; } }), t);
    const rest = h("div", { hidden: v.examen !== "restricciones" }, chk("restriccion_revisada", "SST revisó que el cargo cumple las restricciones")), no = h("p", { class: "nota mal", hidden: v.examen !== "no_apta" }, "No puede continuar para este cargo. Revise con SST si hay otro compatible antes de cerrar.");
    const guardar = async (b, seguir) => { b.disabled = true; const a = await sb.rpc("sel_paso", { p_id: s.id, p_etapa: s.etapa, p_accion: "guardar", p_datos: v }); b.disabled = false; if (a.error || !seguir) { toast(a.error ? errorTexto(a.error) : "Avance guardado.", a.error ? "error" : ""); await cargar(); return pintar(); } mover(s, "pasa", {}, "Lista para contrato.", b).then(async (bien) => { if (!bien) await cargar(); }); };
    return [h("div", { class: "checks" }, chk("identidad", "Documento de identidad"), chk("eps", "Certificado de EPS"), chk("pension", "Certificado de pensión")),
      campo("Concepto del examen médico de ingreso", sel([["", "Sin resultado"], ...Object.entries(TXT.examen)], v.examen, { onchange: (e) => { v.examen = e.target.value; rest.hidden = v.examen !== "restricciones"; no.hidden = v.examen !== "no_apta"; } }), "Solo el concepto. La historia clínica no se guarda aquí."), rest, no,
      h("div", { class: "fila" }, btn("Todo completo", (ev) => guardar(ev.currentTarget, true)), btn("Guardar avance", (ev) => guardar(ev.currentTarget, false), "sec"), cierre(s))];
  },
  contrato: () => [h("p", { class: "nota ok" }, "Terminó la selección."), h("p", { class: "detalle" }, "Contrato, afiliaciones, inducción y entrenamiento en sitio se construyen en la fase 2, después de la revisión de Jorge. La persona no puede trabajar hasta tener contrato firmado y ARL activa.")],
};
function resumen(s, k) {
  const p = s.pasos[k] || {};
  if (p.no_aplica) return k === "cliente" ? "No requiere aprobación." : "El cargo no las requiere.";
  if (k === "psicotecnicas") return `${TXT.concepto[p.concepto] || "Sin concepto"}. Profesional: ${p.profesional}.`;
  if (k === "cliente") return `Aprobada por ${p.cliente}.`;
  if (k === "documentos") return `Completos. Examen: ${(TXT.examen[p.examen] || "").toLowerCase()}.`;
  if (k === "entrevista") return p.cuando ? `Entrevista del ${fDia(p.cuando)}: pasó.` : "Pasó.";
  return "Cumple el perfil.";
}
function textoClara(s) {
  const n = s.nombres.split(" ")[0], p = s.pasos[s.etapa] || {}, donde = p.modalidad === "virtual" ? `Enlace: ${p.lugar}` : `Lugar: ${p.lugar}`, cuando = p.cuando && fmt(p.cuando, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  if (s.estado === "cerrada") return s.motivo_cierre === "Solicitud duplicada" ? "" : `Hola, ${n}. Gracias por tu interés en Action Clean y por el tiempo que le dedicaste a este proceso. En esta ocasión no vamos a continuar con tu solicitud ${s.codigo}. Te deseamos muchos éxitos.`;
  if (s.etapa === "entrevista" && p.cuando) return `Hola, ${n}. Revisamos tu solicitud ${s.codigo} y queremos conocerte.\n\nEntrevista: ${cuando}\n${donde}\n${p.modalidad === "virtual" ? "Ten a la mano" : "Trae"} tu documento de identidad. La entrevista no tiene ningún costo.\n\n¿Puedes asistir? Responde SÍ, o dinos qué otro horario te sirve.`;
  if (s.etapa === "psicotecnicas" && p.cuando) return `Hola, ${n}. Pasaste la entrevista. El siguiente paso son las pruebas psicotécnicas.\n\nFecha: ${cuando}\n${donde}\n\nNo tienen ningún costo. ¿Puedes asistir? Responde SÍ, o dinos qué otro horario te sirve.`;
  if (s.etapa === "documentos") return `Hola, ${n}. Para continuar con tu solicitud ${s.codigo} necesitamos:\n\n1. Documento de identidad por ambos lados\n2. Certificado de afiliación a EPS\n3. Certificado de fondo de pensiones\n\nTambién te vamos a programar el examen médico de ingreso, que paga la empresa. Todavía no debes empezar a trabajar.`;
  return "";
}
function panelMensaje(s) {
  const t = textoClara(s); if (!t) return null;
  const area = h("textarea", { "aria-label": "Mensaje para la persona", maxlength: 1500 }, t), nota = h("p", { class: "nota rev", hidden: true, role: "status" });
  const enviar = async (ev) => {
    const b = ev.currentTarget; b.disabled = true; nota.hidden = true;
    const { data } = await sb.auth.getSession(), f = new FormData(); f.append("accion", "mensaje"); f.append("id", s.id); f.append("texto", area.value);
    let x; try { x = await (await fetch(`${ENT.url}/functions/v1/seleccion`, { method: "POST", body: f, headers: { Authorization: `Bearer ${data.session?.access_token}` } })).json(); } catch { x = { resultado: "sin_red" }; }
    b.disabled = false;
    if (x.resultado === "ok") { toast("Clara envió el mensaje."); return pintar(); }
    nota.textContent = { fuera_de_ventana: "Han pasado más de 24 horas desde su último mensaje y WhatsApp no deja que Clara le escriba. Copie el mensaje y envíelo desde su celular.", cerrada: "Clara todavía no atiende aspirantes reales. Solo escribe a los números de prueba.", sin_chat: "Esta persona no ha hablado con Clara. Copie el mensaje y envíelo desde su celular.", sin_red: "No hay conexión. No sabemos si el mensaje salió: revise el historial antes de repetirlo." }[x.resultado] || "No se pudo enviar. Intente de nuevo.";
    nota.hidden = false;
  };
  return h("section", { class: "panel mensaje-clara" }, h("h2", {}, "Mensaje para la persona"), area, h("div", { class: "fila" }, s.conversacion_id && btn("Enviar con Clara", enviar), btn("Copiar mensaje", () => copiar(area.value, "Mensaje copiado."), s.conversacion_id ? "sec" : "")), nota);
}
function svgOk() { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), q = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); q.setAttribute("d", "m5 12.5 4.5 4.5L19 7.5"); s.append(q); return s; }
const ACCION = { recibida: "Llegó la solicitud", pasa: "Pasó la etapa", no_aplica: "Etapa omitida", citar: "Cita guardada", requiere: "Enviada a aprobación del cliente", guardar: "Avance de documentos", cerrar: "No continúa", reabrir: "Reabierta", volver: "Devuelta a la etapa anterior", mensaje: "Mensaje enviado por Clara" };
function vFicha(id) {
  const s = filas.find((x) => x.id === id), miga = h("p", { class: "miga" }, h("a", { href: "#aspirantes" }, "‹ Aspirantes"));
  if (!s) return [miga, h("div", { class: "vacio" }, h("b", {}, "Esa solicitud no existe"), "Vuelva a la lista.")];
  const d = s.datos, iA = ETAPAS.findIndex((x) => x[0] === s.etapa), cerrada = s.estado === "cerrada";
  const dato = (k, v) => v ? h("div", {}, h("dt", {}, k), h("dd", {}, v)) : null;
  const hist = h("ol", { class: "historial" }, h("li", {}, h("span", { class: "tenue" }, "Cargando…")));
  sb.from("sel_eventos").select("etapa,accion,detalle,en").eq("solicitud_id", s.id).order("id", { ascending: false }).then(({ data, error }) => hist.replaceChildren(...(error ? [h("li", {}, "No se pudo cargar el historial.")] : data.map((e) => h("li", {}, h("span", {}, h("b", {}, ACCION[e.accion] || e.accion), h("small", {}, ` ${NOMBRE_ETAPA[e.etapa]}${e.detalle?.motivo ? " · " + e.detalle.motivo : ""}`)), h("small", {}, fHora(e.en)))))));
  const verHV = async (ev) => { const b = ev.currentTarget; b.disabled = true; const v = window.open("", "_blank"); const { data, error } = await sb.storage.from("hojas-de-vida").createSignedUrl(s.hoja_vida, 60); b.disabled = false; if (error || !v) { v?.close(); return toast("No se pudo abrir la hoja de vida.", "error"); } v.opener = null; v.location.replace(data.signedUrl); };
  return [miga,
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, nombre(s)), h("p", { class: "sub" }, `${TXT.cargo[s.cargo]} · ${s.codigo}`)), chip(s._sig.e, s._sig.t)),
    h("div", { class: "ficha" }, h("div", {},
      cerrada && h("section", { class: "panel" }, h("h2", {}, "No continuó"), h("div", { class: "trabajo" }, h("p", { class: "detalle" }, `Se cerró en ${NOMBRE_ETAPA[s.etapa].toLowerCase()}. Motivo: ${s.motivo_cierre}.`), h("div", { class: "fila" }, btn("Reabrir", (ev) => mover(s, "reabrir", {}, "Solicitud reabierta.", ev.currentTarget), "sec")))),
      h("ol", { class: "pasos" }, ETAPAS.map(([k, t], i) => { const e = i < iA ? "hecho" : i === iA && !cerrada ? "actual" : "espera";
        return h("li", { class: "paso", dataset: { e }, "aria-current": e === "actual" ? "step" : null }, h("span", { class: "marca-paso", "aria-hidden": "true" }, e === "hecho" ? svgOk() : i + 1), h("div", {}, h("h2", {}, t),
          e === "hecho" && h("p", { class: "detalle" }, resumen(s, k), i === iA - 1 && !cerrada && [" ", h("button", { type: "button", class: "enlace chico", onclick: (ev) => mover(s, "volver", {}, "Volvió a la etapa anterior.", ev.currentTarget) }, "Volver a esta etapa")]),
          e === "actual" && h("div", { class: "trabajo" }, TRABAJO[k](s, s.pasos[k] || {})))); })),
      panelMensaje(s),
      h("section", { class: "panel" }, h("h2", {}, "Lo que respondió"), h("dl", {}, dato("Horarios", lista("disponibilidad", d.disponibilidad)), dato("Puede empezar", TXT.desde[d.desde]), dato("Se moviliza en", TXT.transporte[d.transporte]), dato("Experiencia", TXT.experiencia[d.experiencia]), dato("Ha trabajado en", lista("lugares", d.lugares)), dato("Máquinas", lista("maquinas", d.maquinas)), dato("Certificados", lista("certificados", d.certificados)), dato("Supo de nosotros", TXT.como_supo[d.como_supo])),
        d.trabajos?.length > 0 && [h("h3", {}, "Trabajos anteriores"), h("ul", { class: "trabajos" }, d.trabajos.map((t) => h("li", {}, h("b", {}, [t.cargo, t.empresa].filter(Boolean).join(" en ") || "Sin nombre"), t.tiempo && h("small", {}, t.tiempo), (t.referencia || t.telefono) && h("small", {}, "Referencia: " + [t.referencia, t.telefono].filter(Boolean).join(" · ")))))]),
      h("section", { class: "panel" }, h("h2", {}, "Historial"), hist)),
    h("aside", { class: "lado" }, h("h2", {}, "Datos"), h("dl", {}, dato("Documento", `${TXT.tipo_doc[s.tipo_doc]} ${s.documento}`), dato("Celular", s.celular), dato("Correo", d.correo), dato("Vive en", [d.barrio, s.municipio].filter(Boolean).join(", ")), dato("Recibida", fHora(s.recibida_en)), dato("Entró por", s.origen === "clara" ? "Clara" : "Enlace de Recursos Humanos"), dato("Compartir con el cliente", s.aut_cliente ? "Autorizó" : "No autorizó"), dato("Guardar para otras vacantes", s.aut_futuras ? "Autorizó" : "No autorizó")),
      h("div", { class: "fila" }, s.hoja_vida ? btn("Ver hoja de vida", verHV, "sec") : h("p", { class: "detalle" }, "No adjuntó hoja de vida."))))];
}
return { cargar, vista, tareas, buscables, fallo: () => falla };
})();

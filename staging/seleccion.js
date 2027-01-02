/* Intranet · Action Clean · Selección: de la solicitud de empleo a «lista para contrato».
   Solo lectura por RLS (puede_seleccion). Toda escritura pasa por sel_paso(), que revisa la etapa y deja rastro. */
"use strict";

const Seleccion = (() => {
const DIA = 86400000;
const ETAPAS = [["revision", "Revisión básica"], ["cuestionario", "Cuestionario de situaciones"], ["requisitos", "Antecedentes y certificados"], ["preseleccion", "Decisión de citar"], ["entrevista", "Entrevista"], ["cliente", "Aprobación del cliente"], ["examen", "Examen médico"], ["contrato", "Lista para contrato"]];
const NOMBRE_ETAPA = Object.fromEntries(ETAPAS);
const MOTIVOS = ["No cumple los mínimos", "No completó la información", "No pasó el cuestionario", "No pasó la preselección", "No asistió", "No pasó la entrevista", "El cliente no aprobó", "No apta para el cargo", "La persona desistió", "Solicitud duplicada"];
const META_MES = 16;      // personas al mes
const CUPOS = 10;         // por miércoles; el tope real lo pone sel_paso()
const AREAS = [["seguridad", "Seguridad", 6], ["responsabilidad", "Responsabilidad", 6], ["trato", "Trato", 4], ["instrucciones", "Seguir instrucciones", 4]];
const GUIA = {
  seguridad: ["Cuéntame de una ocasión en la que viste un riesgo haciendo una tarea. ¿Qué hiciste?", "No vio el riesgo o siguió igual", "Lo evitó, sin avisar", "Paró, avisó y evitó que le pasara a otra persona"],
  responsabilidad: ["Cuéntame de una ocasión en la que no pudiste cumplir con algo. ¿Qué hiciste?", "Culpó a otros o no avisó", "Avisó, pero tarde o sin solución", "Avisó a tiempo y propuso cómo resolverlo"],
  trato: ["Cuéntame de una ocasión en la que alguien te habló mal en el trabajo o en otro lugar. ¿Cómo respondiste?", "Respondió con agresión o se fue", "Aguantó, sin resolver", "Mantuvo la calma y buscó solución o apoyo"],
  instrucciones: ["Cuéntame de una ocasión en la que te explicaron algo nuevo y no lo entendiste. ¿Qué hiciste?", "Lo hizo a su manera, sin preguntar", "Preguntó cuando ya había empezado o se equivocó", "Preguntó antes de empezar y confirmó que había entendido"],
};
const ENTIDADES = [["policia", "Policía Nacional", "https://antecedentes.policia.gov.co:7005/WebJudicial/"]];
const ADRES = "https://www.adres.gov.co/consulte-su-eps";
const EPS = ["EPS SURA", "Nueva EPS", "Salud Total", "Savia Salud", "Sanitas", "Coosalud"];
const ARCHIVOS = [["cedula_frente", "Documento, por delante"], ["cedula_reverso", "Documento, por detrás"], ["eps", "Certificado de EPS"], ["pension", "Certificado de pensión"], ["alimentos", "Manipulación de alimentos"], ["alturas", "Trabajo en alturas"]];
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
  examen: { apta: "Apta", restricciones: "Apta con restricciones", no_apta: "No apta" },
};
const ERRORES = { sin_permiso: "Su cuenta no tiene permiso para esto.", etapa_cambio: "Esta solicitud ya cambió de etapa. Se actualizó la pantalla.", fecha_invalida: "Elija una fecha desde mañana.", dia_invalido: "Las entrevistas son los miércoles. Si es festivo, el jueves.", sin_cupo: "Ese día ya tiene 10 personas. Elija otro miércoles.", modalidad_requerida: "Elija si es presencial o virtual.", lugar_requerido: "Escriba el lugar o el enlace.", sin_cita: "Primero guarde la cita.", dotacion_antes: "La dotación se entrega después de pasar la entrevista.", dotacion_vacia: "Elija al menos una prenda.", dotacion_invalida: "Revise las prendas, tallas y cantidades.", dotacion_recibida: "Esta entrega ya está confirmada.", proveedor_requerido: "Escriba el nombre del proveedor.", direccion_requerida: "Escriba la dirección.", notas_requeridas: "Falta calificar una de las cuatro preguntas.", razon_requerida: "Escriba la razón para continuar.", sin_respuestas: "La persona no ha respondido el cuestionario.", sin_autorizacion_consultas: "La persona no ha autorizado las consultas. Puede hacerlo en el enlace de certificados.", certificados_incompletos: "Falta un certificado que se lea bien. Devuelva la etapa para pedirlo.", cliente_requerido: "Escriba el nombre del cliente.", sin_autorizacion_cliente: "La persona no autorizó compartir sus datos con el cliente. Pídale la autorización antes.", restriccion_sin_revisar: "SST debe revisar las restricciones antes de continuar.", examen_invalido: "Elija el concepto del examen.", motivo_requerido: "Elija el motivo." };
const cargos = (s) => s.cargo.split(",").map((c) => TXT.cargo[c]).join(", ");
const errorTexto = (e) => { const m = (e && e.message) || ""; for (const [k, v] of Object.entries(ERRORES)) if (m.includes(k)) return v; return "No se pudo guardar. Intente de nuevo."; };
const ui = { filtro: "hacer", etapa: "", sig: "", buscar: "", marcadas: new Set(), aviso: null, aMano: [], cambiar: "", orden: [], verEtapa: "", pestana: "proceso" };
recuperarFiltros("seleccion", ui);
let filas = [], falla = false, enlaceNuevo = null, cupos = {};
const enlaceTarea = {};    // solo en memoria: el token en claro no se guarda

const fmt = (d, o) => new Intl.DateTimeFormat("es-CO", { timeZone: TZ, ...o }).format(new Date(d)).replace(/\s(?=[apm]\.)/g, "\u00a0");
const fDia = (d) => fmt(d, { day: "numeric", month: "short" });
const fHora = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const diaBog = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
const dias = (d) => Math.round((Date.parse(diaBog(Date.now())) - Date.parse(diaBog(d))) / DIA);
const hace = (d) => { const x = dias(d); return x <= 0 ? "hoy" : x === 1 ? "ayer" : `hace ${x} días`; };
const nombre = (s) => `${s.nombres} ${s.apellidos}`;
const chip = (e, t) => h("span", { class: "estado", dataset: { e } }, t);
const lista = (k, v) => (v || []).map((x) => TXT[k][x] || x).join(", ");
const btn = (t, on, c = "", de) => h("button", { type: "button", class: "btn chico " + c, "aria-label": de && `${t}: ${de}`, onclick: on }, t);
const campo = (t, el, ayuda) => h("label", { class: "campo" }, t, el, ayuda && h("span", { class: "ayuda" }, ayuda));
const sel = (ops, v, attrs = {}) => h("select", attrs, ops.map(([k, t]) => h("option", { value: k, selected: k === (v ?? "") }, t)));

/* ───────── Plazos. Días hábiles de lunes a viernes, sin festivos de Colombia. ───────── */
const festivos = {};
function festivosDe(a) {
  if (festivos[a]) return festivos[a];
  const x = a % 19, b = Math.floor(a / 100), c = a % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), q = (19 * x + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - q - k) % 7, m = Math.floor((x + 11 * q + 22 * l) / 451), t = q + l - 7 * m + 114;
  const pascua = Date.UTC(a, Math.floor(t / 31) - 1, t % 31 + 1), dia = (ms) => new Date(ms).toISOString().slice(0, 10);
  const lunes = (ms) => { const w = new Date(ms).getUTCDay(); return ms + ((8 - w) % 7) * DIA; };
  return festivos[a] = new Set([...["01-01", "05-01", "07-20", "08-07", "12-08", "12-25"].map((z) => `${a}-${z}`), ...["01-06", "03-19", "06-29", "08-15", "10-12", "11-01", "11-11"].map((z) => dia(lunes(Date.parse(`${a}-${z}`)))), ...[-3, -2, 43, 64, 71].map((z) => dia(pascua + z * DIA))]);
}
const habil = (d) => { const w = new Date(d).getUTCDay(); return w > 0 && w < 6 && !festivosDe(+d.slice(0, 4)).has(d); };
const mas = (d, n) => new Date(Date.parse(d) + n * DIA).toISOString().slice(0, 10);
function sumarHabiles(d, n) { while (n > 0) { d = mas(d, 1); if (habil(d)) n--; } return d; }
function miercoles(n) { const L = []; for (let d = mas(diaBog(Date.now()), 1); L.length < n; d = mas(d, 1)) if (new Date(d).getUTCDay() === 3) L.push(habil(d) ? d : mas(d, 1)); return L.filter((d) => d > diaBog(Date.now())); }

const YO = "Recursos Humanos", PERSONA = "La persona";
const consultas = (s) => s.pasos.requisitos?.consultas || {};
const archivo = (s, k) => s._arch.find((a) => a.tipo === k);
const afiliar = (s, k) => s.pasos.requisitos?.["afiliar_" + k];
const epsDe = (s) => s.pasos.requisitos?.eps, pideEps = (s) => epsDe(s)?.aparece === false;
const faltaEps = (s) => !epsDe(s) && !afiliar(s, "eps") && archivo(s, "eps")?.estado !== "bien";   // sin consultar en la ADRES
// La EPS solo se le pide a quien no aparece en la ADRES.
const obligatorios = (s) => ["cedula_frente", ...(s.tipo_doc === "PA" ? [] : ["cedula_reverso"]), ...(pideEps(s) ? ["eps"] : []), "pension"];
const faltanArchivos = (s) => obligatorios(s).filter((k) => !afiliar(s, k) && (!archivo(s, k) || archivo(s, k).estado === "repetir"));
const completa = (s) => !!s.aut_consultas_en && !faltaEps(s) && ENTIDADES.every(([k]) => consultas(s)[k]) && !faltanArchivos(s).length && !s._arch.some((a) => a.estado === "por_revisar");
/* Qué sigue, quién responde y hasta cuándo. */
function siguiente(s) {
  if (s.estado === "cerrada" && s._dot && s._dot.estado !== "devuelta") return { lista: "hacer", e: "amarillo", t: "Recuperar la dotación", quien: YO };
  if (s.estado === "cerrada") return { lista: "cerrada", e: "gris", t: s.motivo_cierre };
  const p = s.pasos[s.etapa] || {}, hoy = diaBog(Date.now()), desde = diaBog(s.etapa_desde);
  const mio = (t, limite) => ({ lista: "hacer", e: hoy > limite ? "rojo" : hoy === limite ? "amarillo" : "abierta", t, quien: YO, limite });
  const suyo = (t, limite) => hoy > limite ? { lista: "incompleta", e: "gris", t: "Sin completar", quien: PERSONA, limite } : { lista: "espera", e: "abierta", t, quien: PERSONA, limite };
  const enCita = (c) => {
    const resp = respuesta(s), viva = new Date(c.cuando) > new Date();
    if (resp && !resp.va) return mio("No puede ese día: cambiar la cita", sumarHabiles(diaBog(resp.en), 1));
    return viva && { lista: "espera", e: resp ? "verde" : "abierta", t: `${resp ? "Confirmó" : "Sin confirmar"}: ${fHora(c.cuando)}`, quien: YO };
  };
  if (s.etapa === "revision") return mio("Revisar los mínimos", sumarHabiles(desde, 1));
  if (s.etapa === "cuestionario") return p.total == null ? suyo("Espera el cuestionario", mas(desde, 3)) : mio("Confirmar: quedó por debajo", sumarHabiles(desde, 1));
  if (s.etapa === "requisitos") {
    const porLeer = s._arch.some((a) => a.estado === "por_revisar"), porConsultar = s.aut_consultas_en && (faltaEps(s) || ENTIDADES.some(([k]) => !consultas(s)[k]));
    if (porConsultar) return mio("Consultar " + [ENTIDADES.some(([k]) => !consultas(s)[k]) && "Policía", faltaEps(s) && "ADRES"].filter(Boolean).join(" y "), sumarHabiles(desde, 2));
    if (porLeer && !faltanArchivos(s).length) return mio("Revisar los certificados", sumarHabiles(diaBog(s._arch.map((a) => a.subido_en).sort().at(-1)), 1));
    if (completa(s)) return { lista: "hacer", e: "abierta", t: "Pasar otra vez a la decisión", quien: YO };   // se devolvió a mano
    return suyo(s.aut_consultas_en ? "Espera los certificados" : "Falta autorizar consultas", mas(desde, 3));
  }
  if (s.etapa === "preseleccion") return mio("Decidir si se cita", sumarHabiles(desde, 1));
  if (s.etapa === "entrevista") {
    if (!p.cuando) return mio("Citar a entrevista", sumarHabiles(desde, 1));
    return enCita(p) || mio("Calificar la entrevista", diaBog(p.cuando));
  }
  if (s.etapa === "cliente") return p.requiere ? { lista: hoy > sumarHabiles(desde, 2) ? "hacer" : "espera", e: hoy > sumarHabiles(desde, 2) ? "amarillo" : "abierta", t: `Espera a ${p.cliente}`, quien: "El cliente", limite: sumarHabiles(desde, 2) } : mio("Definir si el cliente aprueba", sumarHabiles(desde, 1));
  if (s.etapa === "examen") {
    if (!p.cuando) return mio("Agendar el examen médico", sumarHabiles(desde, 1));
    return enCita(p) || mio("Registrar el concepto del examen", sumarHabiles(diaBog(p.cuando), 1));
  }
  return { lista: "contrato", e: "verde", t: "Lista para contrato", quien: YO };
}
async function cargar() {
  const [a, b, c, e] = await Promise.all([traerTodo(() => sb.from("sel_solicitudes").select("*").order("recibida_en", { ascending: false }).order("id")), traerTodo(() => sb.from("sel_archivos").select("solicitud_id,tipo,ruta,estado,subido_en").order("solicitud_id").order("tipo")), sb.rpc("sel_cupos"), sb.from("sel_dotacion").select("*").neq("estado", "reemplazada").limit(2000)]);
  falla = !!(a.error || b.error || c.error || e.error); if (falla) return;
  cupos = Object.fromEntries((c.data || []).map((x) => [x.dia, x.ocupados]));
  filas = a.data; const arch = Map.groupBy ? Map.groupBy(b.data, (x) => x.solicitud_id) : b.data.reduce((m, x) => m.set(x.solicitud_id, [...(m.get(x.solicitud_id) || []), x]), new Map()), dot = new Map(e.data.map((x) => [x.solicitud_id, x]));
  for (const s of filas) { s._arch = arch.get(s.id) || []; s._dot = dot.get(s.id); s._sig = siguiente(s); }
}
const tareas = () => filas.filter((s) => s._sig.lista === "hacer").map((s) => ({ k: "aspirantes", e: s._sig.e, titulo: nombre(s), accion: s._sig.t, ruta: "aspirante=" + s.id, filtrar: () => porAccion(s), detalle: [s._sig.limite && plazo(s._sig.limite).replace(/^./, (x) => x.toUpperCase()), s.codigo, cargos(s)].filter(Boolean).join(" · ") }));
const buscables = () => filas.map((s) => ({ g: "Aspirantes", t: nombre(s), d: `${cargos(s)} · ${s.codigo}`, k: [s.documento, s.celular, s.municipio].join(" "), ruta: "aspirante=" + s.id }));
const fSolo = (d) => fmt(d + "T12:00:00-05:00", { weekday: "short", day: "numeric", month: "short" });
const habilesEntre = (a, b) => { let n = 0; while (a < b) { a = mas(a, 1); if (habil(a)) n++; } return n; };
function plazo(d) { const hoy = diaBog(Date.now()), n = d < hoy ? habilesEntre(d, hoy) : 0; return d < hoy ? (n > 1 ? `venció hace ${n} días hábiles` : n === 1 ? "venció hace 1 día hábil" : `venció el ${fSolo(d)}`) : d === hoy ? "vence hoy" : `hasta el ${fSolo(d)}`; }
const pintar = () => Intranet.pintar();
// Solo quienes necesitan esa misma acción. Si todos están en una etapa se abre ahí, donde se puede actuar sobre varios a la vez.
const conAccion = (s) => !ui.sig || (s._sig.t === ui.sig && s._sig.lista === "hacer");
function porAccion(s) {
  Object.assign(ui, { buscar: "", aviso: null, filtro: "hacer", sig: s._sig.t, etapa: "", marcadas: new Set() });
  if (filas.filter(conAccion).every((x) => x.estado === "en_proceso" && x.etapa === s.etapa)) ui.etapa = s.etapa;
}
const general = () => Object.assign(ui, { buscar: "", aviso: null, filtro: "hacer", etapa: "", sig: "", marcadas: new Set() });
const soloAccion = (n) => ui.sig && h("p", { class: "solo" }, h("span", {}, "Solo ", h("b", {}, ui.sig.charAt(0).toLowerCase() + ui.sig.slice(1)), `: ${n}`), h("button", { type: "button", class: "enlace chico", onclick: () => { ui.sig = ""; pintar(); } }, ui.etapa ? "Ver toda la etapa" : "Ver todos"));
// Las personas de la lista que está puesta, en el orden en que se ven.
const enBase = () => { const es = buscaEn(ui.buscar); return filas.filter((s) => (!ui.etapa || (s.etapa === ui.etapa && s.estado === "en_proceso")) && es([nombre(s), s.codigo, s.documento, s.celular, s.municipio].join(" "))); };
const enLista = () => enBase().filter((s) => conAccion(s) && (ui.etapa || s._sig.lista === ui.filtro)).sort(porUrgencia);
function vista(r) {
  if (falla) return [falloCarga("los aspirantes", async () => { await cargar(); pintar(); })];
  recordarFiltros("seleccion", ui, ["filtro", "etapa", "sig"]);
  const m = r.match(/^aspirante=(.+)$/); return (m ? vFicha(m[1]) : vLista()).flat();
}

/* ───────── Lista ───────── */
const porUrgencia = (a, b) => ORDEN_U[a._sig.e] - ORDEN_U[b._sig.e] || a.etapa_desde.localeCompare(b.etapa_desde);
const GRUPO = { hacer: "Por hacer", espera: "En espera", incompleta: "Sin completar", contrato: "Listas para contrato", cerrada: "No continuaron" };
function vLista() {
  if (ui.sig && !filas.some(conAccion)) ui.sig = "";   // ya no queda nadie con esa acción
  const q = ui.buscar.trim(), base = enBase();
  const grupos = Object.entries(GRUPO).map(([k, t]) => [k, t, base.filter((s) => s._sig.lista === k)]);
  const ver = enLista();
  if (!ui.etapa) ui.orden = ver.map((s) => s.id);
  const listas = filas.filter((s) => s.etapa === "contrato" && s.estado === "en_proceso"), delMes = listas.filter((s) => diaBog(s.etapa_desde).slice(0, 7) === diaBog(Date.now()).slice(0, 7)).length, antes = listas.length - delMes;
  const cuerpo = h("tbody"), mas = porTandas(cuerpo, ver, (s) => h("tr", { dataset: { id: s.id }, onclick: () => Intranet.ir("aspirante=" + s.id) },
    h("td", {}, h("a", { href: "#aspirante=" + s.id, class: "nombre", onclick: (ev) => ev.stopPropagation() }, nombre(s)), h("small", {}, s.codigo)),
    h("td", {}, cargos(s), h("small", {}, s.municipio)), h("td", { class: "h" }, fDia(s.recibida_en), h("small", {}, hace(s.recibida_en))),
    h("td", { title: NOMBRE_ETAPA[s.etapa] }, CORTA[s.etapa], h("small", {}, `Etapa ${ETAPAS.findIndex((x) => x[0] === s.etapa) + 1} de ${ETAPAS.length}`)), h("td", {}, chip(s._sig.e, s._sig.t), s._sig.limite && h("small", { title: fSolo(s._sig.limite) }, `${s._sig.quien === YO ? "" : s._sig.quien + ", "}${plazo(s._sig.limite)}`))), "asp|" + ui.filtro + ui.sig + q);
  const vacio = { hacer: ["Nada por hacer", "Cuando una solicitud necesite su acción, aparece aquí."], espera: ["Nadie en espera", "Aquí quedan quienes deben responder algo, las citas agendadas y las que esperan al cliente."], incompleta: ["Nadie sin completar", "Aquí quedan quienes no respondieron en 3 días. Si vuelven a escribir, pueden seguir."], contrato: ["Ninguna lista todavía", "Aquí quedan las personas con examen apto."], cerrada: ["Ninguna cerrada", "Aquí quedan las solicitudes que no siguieron, con su motivo."] }[ui.filtro];
  const buscar = h("input", { type: "search", value: ui.buscar, placeholder: "Nombre, documento, celular", "aria-label": "Buscar aspirantes", oninput: (ev) => { clearTimeout(vLista.t); vLista.t = setTimeout(() => { const pos = ev.target.selectionStart; ui.buscar = ev.target.value; pintar(); const n = document.querySelector(".barra input[type=search]"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 180); } });
  return [
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, "Aspirantes"), h("p", { class: "sub" }, `Meta de ${fmt(Date.now(), { month: "long" })}: ${delMes} de ${META_MES} listas para contrato.${antes ? ` Además, ${antes === 1 ? "1 viene" : `${antes} vienen`} de meses anteriores.` : ""}`)), btn("Crear enlace de solicitud", crearEnlace)),
    enlaceNuevo && h("section", { class: "panel enlace-nuevo" }, h("h2", {}, "Enlace para una persona"), h("p", { class: "detalle" }, "Sirve una sola vez y vence en 7 días. Envíelo solo a quien va a llenar la solicitud."),
      h("input", { type: "text", readonly: true, value: enlaceNuevo, "aria-label": "Enlace de solicitud", onfocus: (ev) => ev.target.select() }),
      h("div", { class: "fila" }, btn("Copiar enlace", () => copiar(enlaceNuevo, "Enlace copiado.")), btn("Cerrar", () => { enlaceNuevo = null; pintar(); }, "sec"))),
    franja(),
    ui.etapa ? porEtapa(ver, buscar, q) : [h("div", { class: "barra" }, filtrosDe("Filtrar", grupos.map(([k, t, g]) => [k, t, g.length]), ui.filtro, (k) => { ui.filtro = k; ui.sig = ""; pintar(); }),
      h("div", { class: "barra-der" }, buscar)), soloAccion(ver.length),
    h("div", { class: "tabla-envoltura" }, ver.length ? h("table", { class: "tabla clic" }, h("thead", {}, h("tr", {}, ["Persona", "Cargo", "Recibida", "Etapa", "Qué sigue"].map((x) => h("th", {}, x)))),
      cuerpo)
      : h("div", { class: "vacio" }, h("b", {}, q ? "Sin resultados" : vacio[0]), q ? "Pruebe con otra palabra." : vacio[1])), mas],
  ].flat();
}
/* ───────── Por etapa: todas las personas de una etapa, con lo que se mira en ella y acciones para varias a la vez ───────── */
const irEtapa = (k, marcar = []) => { ui.etapa = k; ui.sig = ""; ui.marcadas = new Set(marcar); ui.aviso = null; pintar(); };
function franja() {
  const en = (k) => filas.filter((s) => s.estado === "en_proceso" && s.etapa === k);
  return aLaVista(h("div", { class: "franja", role: "group", "aria-label": "Ver por etapa" }, h("button", { type: "button", "aria-pressed": String(!ui.etapa), onclick: () => irEtapa("") }, h("b", {}, filas.filter((s) => s.estado === "en_proceso").length), h("span", {}, "Todas")),
    ETAPAS.map(([k, t]) => { const g = en(k), n = g.filter((s) => s._sig.lista === "hacer").length; return h("button", { type: "button", "aria-pressed": String(ui.etapa === k), title: t, onclick: () => irEtapa(k) }, h("b", {}, g.length, n > 0 && h("small", {}, `${n} por hacer`)), h("span", {}, CORTA[k])); })));
}
const pts = (s) => s.pasos.cuestionario?.puntos ? [`${s.pasos.cuestionario.total} de 20`, h("small", {}, `Seguridad: ${s.pasos.cuestionario.puntos.seguridad} de 6`)] : "Sin responder";
const antecedentes = (s) => { const c = ENTIDADES.map(([k]) => consultas(s)[k]?.estado); return c.includes("por_revisar") ? chip("amarillo", "Aparece un registro") : c.every(Boolean) ? chip("verde", "Sin antecedentes") : "Sin consultar"; };
const porRevisar = (s) => Object.values(consultas(s)).some((c) => c.estado === "por_revisar");
const esperaEnlace = (s) => (s.etapa === "cuestionario" && s.pasos.cuestionario?.total == null) || (s.etapa === "requisitos" && (!s.aut_consultas_en || faltanArchivos(s).length > 0));
const DOT = { por_confirmar: ["abierta", "Falta que confirme"], recibida: ["verde", "Recibida"], novedad: ["rojo", "Dice que falta algo"], devuelta: ["gris", "Devuelta"] };
const COL = {
  vive: ["Vive en", (s) => [s.municipio, h("small", {}, s.datos.barrio)]], horarios: ["Horarios", (s) => h("div", { class: "ancha" }, lista("disponibilidad", s.datos.disponibilidad), h("small", {}, "Empieza: " + TXT.desde[s.datos.desde].toLowerCase()))],
  avisos: ["Avisos", (s) => s.avisos.length ? [s.avisos.includes("duplicada") && chip("amarillo", "Cédula repetida"), " ", s.avisos.includes("trabajo_antes") && chip("amarillo", "Ya trabajó aquí")] : "Sin avisos"],
  puntaje: ["Cuestionario", pts], certificados: ["Certificados", (s) => `${obligatorios(s).length - faltanArchivos(s).length} de ${obligatorios(s).length} recibidos`], antecedentes: ["Policía", antecedentes], eps: ["EPS", (s) => epsDe(s)?.nombre || (afiliar(s, "eps") ? `Por afiliar: ${afiliar(s, "eps")}` : pideEps(s) ? "No aparece en ADRES" : "Sin consultar")], experiencia: ["Experiencia", (s) => TXT.experiencia[s.datos.experiencia]],
  dotacion: ["Dotación", (s) => s._dot ? chip(...DOT[s._dot.estado]) : chip("amarillo", "Sin entregar")],
  cita: ["Cita", (s) => s.pasos[s.etapa]?.cuando ? [fHora(s.pasos[s.etapa].cuando), h("small", {}, `${s.pasos[s.etapa].proveedor || (s.pasos[s.etapa].modalidad === "virtual" ? "Virtual" : "Presencial")}, ${respuesta(s) ? (respuesta(s).va ? "confirmó" : "no puede ese día") : "sin confirmar"}`)] : "Sin citar"], cliente: ["Cliente", (s) => s.pasos.cliente?.cliente || "Sin definir"], celular: ["Celular", (s) => s.celular],
};
// Clara no puede escribirle y el mensaje no salió: lo envía la persona desde su WhatsApp. Sin conexión no aplica, porque pudo haber salido.
const A_MANO = { fuera_de_ventana: "Pasaron más de 24 horas desde su último mensaje", cerrada: "Clara aún no está habilitada para escribirle", sin_chat: "No ha hablado con Clara" };
const falloEnvio = (s, x) => x.resultado === "ok" ? null : A_MANO[x.resultado] ? { aMano: A_MANO[x.resultado], resultado: x.resultado, t: NO_ENVIO[x.resultado] } : NO_ENVIO[x.resultado] || "No se pudo enviar. Intente de nuevo.";
// El mensaje se arma al tocar el botón, con el último enlace de esa persona.
function anotar(s, x) { ui.aMano = ui.aMano.filter((m) => m.id !== s.id); if (A_MANO[x?.resultado]) ui.aMano.push({ id: s.id, etapa: s.etapa, nombre: nombre(s), por: `${s.codigo} · ${A_MANO[x.resultado]}` }); }
const aMano = (s) => ui.aMano.some((m) => m.id === s.id && m.etapa === s.etapa);
function abrirManual(m, ev) {
  const s = filas.find((x) => x.id === m.id), t = s && s.etapa === m.etapa && textoClara({ ...s, conversacion_id: null }); if (!t) return toast("Esta solicitud ya cambió. Ábrala para ver qué sigue.", "error");
  window.open(`https://wa.me/57${s.celular}?text=${encodeURIComponent(t)}`, "_blank", "noopener,noreferrer");
  m.abierto = true; ev.currentTarget.textContent = "Abrir otra vez"; ev.currentTarget.setAttribute("aria-label", `Abrir otra vez: ${m.nombre}`); ev.currentTarget.closest("li").querySelector(".abierto").hidden = false;
}
function panelManual() {
  const L = ui.aMano.filter((m) => m.etapa === ui.etapa && filas.some((s) => s.id === m.id && s.etapa === m.etapa && porEnviar(s))); if (!L.length) return null;
  return h("section", { class: "panel a-mano" }, h("div", { class: "paso-cab" }, h("h2", {}, L.length === 1 ? "A 1 persona le debe escribir usted" : `A ${L.length} personas les debe escribir usted`), btn("Cerrar lista", () => { ui.aMano = ui.aMano.filter((m) => m.etapa !== ui.etapa); pintar(); }, "sec")),
    h("p", { class: "detalle" }, "Clara no pudo enviarles el mensaje. Queda listo para enviarlo desde su WhatsApp."),
    h("ul", { class: "renglones" }, L.map((m) => h("li", {}, h("span", {}, m.nombre, h("small", {}, m.por)), h("span", { class: "fila" }, h("small", { class: "abierto", hidden: !m.abierto, role: "status" }, "WhatsApp abierto: no confirma que se envió"), btn(m.abierto ? "Abrir otra vez" : "Abrir WhatsApp con el mensaje", (ev) => abrirManual(m, ev), "sec", m.nombre))))));
}
const conClara = { t: "Enviar enlace con Clara", sirve: (s) => !!s.conversacion_id && esperaEnlace(s), hacer: async (s) => { const { data, error } = await sb.rpc("sel_crear_acceso", { p_id: s.id }); if (error) return errorTexto(error); enlaceTarea[s.id + s.etapa] = new URL("proceso.html", location.href.split("#")[0]).href + "#" + data; return falloEnvio(s, await mandar(s, textoClara(s))); }, listo: (n) => n === 1 ? "Clara envió el mensaje a 1 persona." : `Clara envió el mensaje a ${n} personas.` };
const pasar = (t, sirve, listo, sigue) => ({ t, sirve, listo, sigue, cerrar: true, hacer: async (s) => { const { error } = await sb.rpc("sel_paso", { p_id: s.id, p_etapa: s.etapa, p_accion: "pasa", p_datos: {} }); return error ? errorTexto(error) : null; } });
const citacion = { t: "Enviar citación con Clara", sirve: (s) => !!s.conversacion_id && citaViva(s) && !respuesta(s), hacer: async (s) => falloEnvio(s, await mandar(s, textoClara(s))), listo: conClara.listo };
/* Solo se hace en grupo lo que no pide un dato distinto por persona. Lo que trae avisos se revisa en la ficha. */
const EN_ETAPA = {
  revision: { ayuda: "Marque a quienes cumplen edad, zona y horarios. Quienes tienen avisos se revisan en su ficha.", cols: ["vive", "horarios", "avisos"], grupo: pasar("Cumplen los mínimos", (s) => !s.avisos.length, (n) => n === 1 ? "1 persona pasó al cuestionario. Falta enviarle el enlace." : `${n} personas pasaron al cuestionario. Falta enviarles el enlace.`, "cuestionario") },
  cuestionario: { ayuda: "Marque a quienes les va a enviar el cuestionario. Quien no ha hablado con Clara no tiene casilla: su mensaje se copia desde la ficha.", cols: ["puntaje", "celular"], grupo: conClara },
  requisitos: { ayuda: "Policía, ADRES y los certificados se revisan en la ficha. Aquí puede volver a pedir lo que falta.", cols: ["antecedentes", "eps", "certificados"], grupo: conClara },
  preseleccion: { ayuda: "Marque a quienes va a citar. Quienes tienen un antecedente por revisar se deciden en su ficha.", cols: ["puntaje", "experiencia", "antecedentes"], grupo: pasar("Citar a entrevista", (s) => !porRevisar(s), (n) => n === 1 ? "1 persona pasó a entrevista. Falta guardar su cita." : `${n} personas pasaron a entrevista. Falta guardar cada cita.`, "entrevista") },
  entrevista: { ayuda: "La cita y la calificación se registran en la ficha de cada persona. Aquí puede enviar la citación a varias.", cols: ["cita", "puntaje"], grupo: citacion },
  cliente: { ayuda: "La respuesta del cliente se registra en la ficha de cada persona.", cols: ["cliente", "dotacion"] },
  examen: { ayuda: "La cita y el concepto se registran en la ficha de cada persona. Aquí puede enviar la citación a varias.", cols: ["cita", "dotacion"], grupo: citacion },
  contrato: { ayuda: "Personas con el proceso completo.", cols: ["dotacion", "celular"] },
};
function porEtapa(ver, buscar, q) {
  const E = EN_ETAPA[ui.etapa], g = E.grupo, aptas = g ? ver.filter(g.sirve) : [];
  ui.orden = ver.map((s) => s.id);
  // Solo cuenta lo que está a la vista: nunca se actúa sobre alguien que el buscador dejó por fuera.
  ui.marcadas = new Set(aptas.filter((s) => ui.marcadas.has(s.id)).map((s) => s.id));
  const cuantas = h("b", { role: "status" }), motivo = sel([["", "Motivo"], ...MOTIVOS.map((x) => [x, x])], "", { "aria-label": "Motivo por el que no continúan" });
  const botones = g ? [btn(g.t, (ev) => enGrupo(g, ev)), g.cerrar && h("span", { class: "perder" }, motivo, btn("No continúan", (ev) => { if (!motivo.value) { motivo.focus(); return toast("Elija el motivo.", "error"); } const m = motivo.value; enGrupo({ hacer: async (s) => { const { error } = await sb.rpc("sel_paso", { p_id: s.id, p_etapa: s.etapa, p_accion: "cerrar", p_datos: { motivo: m } }); return error ? errorTexto(error) : null; }, listo: (n) => n === 1 ? "1 solicitud cerrada." : `${n} solicitudes cerradas.` }, ev); }, "peligro"))] : [];
  const todas = aptas.length > 0 && h("input", { type: "checkbox", "aria-label": "Marcar todas", onchange: (ev) => { ui.marcadas = new Set(ev.target.checked ? aptas.map((s) => s.id) : []); cajas.forEach((c) => { c.checked = ev.target.checked; }); contar(); } });
  const cajas = [], barra = h("div", { class: "barra-grupo" }, cuantas, botones);
  const contar = () => { const n = ui.marcadas.size; cuantas.textContent = n === 1 ? "1 marcada" : `${n} marcadas`; barra.hidden = !n; if (todas) { todas.checked = n > 0 && n === aptas.length; todas.indeterminate = n > 0 && n < aptas.length; } };
  const caja = (s) => { const c = h("input", { type: "checkbox", checked: ui.marcadas.has(s.id), "aria-label": `Marcar a ${nombre(s)}`, onchange: () => { if (c.checked) ui.marcadas.add(s.id); else ui.marcadas.delete(s.id); contar(); } }); cajas.push(c); return c; };
  const tabla = ver.length ? h("table", { class: "tabla clic por-etapa" + (g ? " con-casilla" : "") }, h("thead", {}, h("tr", {}, g && h("th", { class: "marcar" }, todas || ""), ["Persona", "Trabajo que busca", ...E.cols.map((c) => COL[c][0]), "Qué sigue"].map((x) => h("th", {}, x)))),
    h("tbody", {}, ver.map((s) => h("tr", { dataset: { id: s.id }, onclick: () => Intranet.ir("aspirante=" + s.id) }, g && h("td", { class: "marcar", onclick: (ev) => ev.stopPropagation() }, g.sirve(s) && h("label", {}, caja(s))),
      h("td", {}, h("a", { href: "#aspirante=" + s.id, class: "nombre", onclick: (ev) => ev.stopPropagation() }, nombre(s)), h("small", {}, `${s.codigo} · ${hace(s.recibida_en)}`)), h("td", {}, cargos(s)), E.cols.map((c) => h("td", {}, COL[c][1](s))), h("td", {}, chip(s._sig.e, s._sig.t), s._sig.limite && h("small", { title: fSolo(s._sig.limite) }, plazo(s._sig.limite)))))))
    : h("div", { class: "vacio" }, h("b", {}, q ? "Sin resultados" : "Nadie en esta etapa"), q ? "Pruebe con otra palabra." : "Cuando alguien llegue a esta etapa, aparece aquí.");
  contar(); const a = ui.aviso;
  return [h("div", { class: "barra" }, h("div", {}, h("h2", {}, NOMBRE_ETAPA[ui.etapa]), h("p", { class: "detalle" }, E.ayuda)), h("div", { class: "barra-der" }, buscar)), soloAccion(ver.length),
    panelManual(), a && (a.bien || a.mal.length > 0) && h("section", { class: "panel aviso-grupo", role: "status" }, a.bien && h("p", {}, a.bien), a.mal.length > 0 && [h("p", {}, h("b", {}, a.mal.length === 1 ? "1 no se pudo:" : `${a.mal.length} no se pudieron:`)), h("ul", {}, [...new Set(a.mal.map((m) => m[1]))].map((x) => h("li", {}, x, h("small", {}, a.mal.filter((m) => m[1] === x).map((m) => m[0]).join(", ")))))], a.sigue && a.ids.length > 0 && h("div", {}, btn(`Ir a ${NOMBRE_ETAPA[a.sigue].toLowerCase()}`, () => irEtapa(a.sigue, a.ids)))),
    h("div", { class: "tabla-envoltura" }, tabla), barra];
}
async function enGrupo(g, ev) {
  const b = ev.currentTarget, t = b.textContent, cola = filas.filter((s) => ui.marcadas.has(s.id)), total = cola.length, ids = [], mal = []; let hechas = 0; if (!total) return;
  b.closest(".barra-grupo").querySelectorAll("button,select").forEach((x) => { x.disabled = true; }); document.querySelectorAll(".marcar input").forEach((x) => { x.disabled = true; });
  const uno = async () => { for (let s; (s = cola.shift());) { let x; try { x = await g.hacer(s); } catch { x = "No hay conexión. Intente de nuevo."; } if (x?.aMano) { anotar(s, x); hechas++; } else if (x) mal.push([nombre(s), x]); else { ids.push(s.id); anotar(s); } b.textContent = `${ids.length + mal.length + hechas} de ${total}…`; } };
  await Promise.all([uno(), uno(), uno(), uno()]); b.textContent = t;
  ui.marcadas = new Set(); ui.aviso = { bien: ids.length ? g.listo(ids.length) : "", mal, sigue: g.sigue, ids }; await cargar(); pintar();
}
const copiar = copiarTexto;
async function crearEnlace(ev) {
  const b = ev.currentTarget; b.disabled = true;
  const { data, error } = await sb.rpc("sel_crear_enlace"); b.disabled = false;
  if (error) return toast(errorTexto(error), "error");
  enlaceNuevo = new URL("postular.html", location.href.split("#")[0]).href + "#" + data; pintar();
}

/* ───────── Ficha ───────── */
/* Borradores: lo escrito y no guardado en una ficha sobrevive si la pantalla se vuelve a dibujar o se abre otra persona.
   Viven solo en la memoria de esta pestaña y se borran al guardar, al descartar o al cerrar sesión. */
const borradores = {};
const valorBase = (x) => x.type === "checkbox" ? x.defaultChecked : x.tagName === "SELECT" ? ([...x.options].find((o) => o.defaultSelected) || x.options[0])?.value : x.type === "radio" ? "" : x.defaultValue;
const claveCampo = (x) => [x.closest(".panel")?.querySelector("h2")?.textContent, x.closest("[role=group]")?.getAttribute("aria-label"), x.type === "radio" ? x.name : x.getAttribute("aria-label") || x.closest("label")?.firstChild?.textContent, valorBase(x)].join("|");
function apuntar(id, x) {
  if (!x.matches("input,select,textarea") || x.closest(".cierre")) return;
  const m = borradores[id] ||= new Map(), v = x.type === "checkbox" ? x.checked : x.value;
  if (v === valorBase(x)) m.delete(claveCampo(x)); else m.set(claveCampo(x), v);
  if (!m.size) delete borradores[id];
}
function reponer(id, zona) {
  const m = borradores[id]; if (!m) return 0; let n = 0;
  for (const x of zona.querySelectorAll("input,select,textarea")) {
    const k = claveCampo(x); if (!m.has(k) || x.closest(".cierre") || (x.type === "radio" && x.value !== m.get(k))) continue;
    if (x.type === "radio") x.checked = true; else if (x.type === "checkbox") x.checked = m.get(k); else x.value = m.get(k);
    n++; for (const t of ["input", "change"]) x.dispatchEvent(new Event(t));
  }
  if (!n) delete borradores[id]; return n;
}
function olvidarBorrador(id, queda) { const m = borradores[id]; if (!m) return; for (const k of [...m.keys()]) if (!queda?.test(k)) m.delete(k); if (!m.size) delete borradores[id]; }
addEventListener("beforeunload", (ev) => { if (Object.keys(borradores).length) ev.preventDefault(); });

// Al guardar lo último de Antecedentes la base avanza sola: se dice, para que nadie busque a la persona donde ya no está.
function avisarAvance(s) { const x = s.etapa === "requisitos" && filas.find((f) => f.id === s.id); if (x && x.etapa === "preseleccion") toast(`Todo completo: pasó a ${NOMBRE_ETAPA[x.etapa].toLowerCase()}.`); }
const QUEDA = { citar: /\|n-|Qué dijo la persona|^Dotación/, archivo: /./, consulta: /./, cerrar: null, reabrir: null };   // qué borrador sigue vivo después de cada paso
async function mover(s, accion, datos, ok, b, deshacer) {
  if (b) b.disabled = true;
  const { error } = await sb.rpc("sel_paso", { p_id: s.id, p_etapa: s.etapa, p_accion: accion, p_datos: datos || {} });
  if (error) { if (b) b.disabled = false; toast(errorTexto(error), "error"); if (!/etapa_cambio/.test(error.message)) return false; }
  else { olvidarBorrador(s.id, accion in QUEDA ? QUEDA[accion] : /^Dotación/); if (!deshacer) toast(ok); }
  await cargar(); pintar();
  if (!error) avisarAvance(s);
  // «Deshacer» usa el mismo camino de los botones de la ficha: queda registrado como devolución.
  if (!error && deshacer) { const despues = filas.find((x) => x.id === s.id); toast(ok, "", despues && { t: "Deshacer", run: () => mover(despues, deshacer, {}, "Listo, quedó como estaba.") }); }
  return !error;
}
function cierre(s) {
  const m = sel([["", "Motivo"], ...MOTIVOS.map((x) => [x, x])], "", { "aria-label": "Motivo por el que no continúa" });
  // El motivo solo aparece al tocar «No continúa»: así no compite con el paso normal.
  const abre = btn("No continúa", () => { abre.hidden = true; zona.hidden = false; m.focus(); }, "peligro"), zona = h("span", { class: "perder", hidden: true }, m, btn("Cancelar", () => { zona.hidden = true; abre.hidden = false; abre.focus(); }, "sec"), btn("Cerrar solicitud", (ev) => { if (!m.value) { m.focus(); return toast("Elija el motivo.", "error"); } mover(s, "cerrar", { motivo: m.value }, "Solicitud cerrada.", ev.currentTarget, "reabrir"); }, "peligro"));
  return h("span", { class: "cierre" }, abre, zona);
}
// Volver cambia la etapa y no tiene «Deshacer»: dice a dónde va y pide confirmarlo.
function volver(s, a) {
  const abre = h("button", { type: "button", class: "enlace chico", onclick: () => { abre.hidden = true; zona.hidden = false; zona.querySelector("button").focus(); } }, `Volver a la etapa ${a}`);
  const zona = h("div", { class: "nota rev volver", hidden: true }, h("p", {}, "Lo guardado no se borra, pero tendrá que volver a pasar esta etapa y su plazo puede empezar de nuevo."),
    h("div", { class: "fila" }, btn(`Sí, volver a ${a}`, (ev) => mover(s, "volver", {}, `Volvió a la etapa ${a}.`, ev.currentTarget), "sec"), btn("Cancelar", () => { zona.hidden = true; abre.hidden = false; abre.focus(); }, "sec")));
  return { abre, zona };
}
const horaBog = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
// Solo miércoles, con los cupos que quedan. La base vuelve a comprobar el día y el tope.
function cita(s, p) {
  const mia = p.cuando && diaBog(p.cuando), dias = miercoles(6); if (mia && !dias.includes(mia)) dias.unshift(mia);
  const libres = (x) => CUPOS - (cupos[x] || 0) + (x === mia ? 1 : 0), primero = mia || dias.find((x) => libres(x) > 0);
  const d = h("select", {}, dias.map((x) => h("option", { value: x, selected: x === primero, disabled: libres(x) <= 0 }, `${fSolo(x)} · ${x === mia ? "día de la cita" : libres(x) <= 0 ? "sin cupo" : libres(x) === 1 ? "queda 1 cupo" : `quedan ${libres(x)} cupos`}`)));
  const t = h("input", { type: "time", value: p.cuando ? horaBog(p.cuando) : "09:00" }), l = h("input", { type: "text", maxlength: 300, value: p.lugar || SEDE });
  const m = sel([["presencial", "Presencial"], ["virtual", "Virtual"]], p.modalidad || "presencial", { onchange: () => { if (m.value === "virtual" && l.value === SEDE) l.value = ""; else if (m.value === "presencial" && !l.value) l.value = SEDE; } });
  return [h("div", { class: "rejilla" }, campo("Día", d), campo("Hora", t), campo("Modalidad", m), campo("Lugar o enlace", l, "Dirección con la ciudad: sirve para el mapa.")),
    btn(p.cuando ? "Cambiar la cita" : "Guardar la cita", (ev) => { if (!t.value) { t.focus(); return toast("Elija la hora.", "error"); } mover(s, "citar", { cuando: `${d.value}T${t.value}:00-05:00`, modalidad: m.value, lugar: l.value }, "Cita guardada. Falta enviar el mensaje.", ev.currentTarget); }, p.cuando ? "sec" : "")];
}
const SEDE = "Carrera 69 N.º 46-15, Medellín";
const puntaje = (c) => h("ul", { class: "puntos" }, AREAS.map(([k, t, max]) => h("li", {}, h("span", {}, t), h("b", {}, `${c.puntos[k]} de ${max}`))), h("li", {}, h("span", {}, "Total"), h("b", {}, `${c.total} de 20`)));
const verArchivo = (cajon, ruta) => async (ev) => { const b = ev.currentTarget; b.disabled = true; const v = window.open("", "_blank"); const { data, error } = await sb.storage.from(cajon).createSignedUrl(ruta, 60); b.disabled = false; if (error || !v) { v?.close(); return toast("No se pudo abrir el archivo.", "error"); } v.opener = null; v.location.replace(data.signedUrl); };
const TRABAJO = {
  revision: (s) => [s.avisos.includes("duplicada") && h("p", { class: "nota rev" }, "Al llegar, esta cédula ya tenía otra solicitud en proceso."), s.avisos.includes("trabajo_antes") && h("p", { class: "nota rev" }, "Ya trabajó en Action Clean. Si se contrata, el período de prueba no aplica igual: consúltelo con la asesoría jurídica antes de contratar."),
    h("dl", { class: "minimos" }, [["Edad", "Dijo que tiene 18 años o más"], ["Zona", [s.datos.barrio, s.municipio].filter(Boolean).join(", ")], ["Horarios", lista("disponibilidad", s.datos.disponibilidad)]].map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))),
    h("p", { class: "detalle" }, "La experiencia suma, pero no descarta a nadie. También cuenta la de casas de familia."),
    h("div", { class: "fila" }, btn("Cumple los mínimos", (ev) => mover(s, "pasa", {}, "Sigue el cuestionario. Falta enviar el enlace.", ev.currentTarget, "volver")), cierre(s))],
  cuestionario(s, p) {
    if (p.total == null) return [h("p", { class: "detalle" }, "Se califica solo cuando la persona lo envía. Con 12 de 20 puntos y 3 de 6 en seguridad pasa a la siguiente etapa."), h("div", { class: "fila" }, cierre(s))];
    const z = h("input", { type: "text", maxlength: 300 });
    return [h("p", { class: "nota rev" }, p.pasa ? "Ya había pasado. La etapa se devolvió a mano." : "Quedó por debajo del mínimo: 12 de 20, y 3 de 6 en seguridad. La decisión es suya."), puntaje(p), campo("Razón para continuar", z),
      h("div", { class: "fila" }, btn("Continuar de todas formas", (ev) => mover(s, "pasa", { razon: z.value }, "Sigue en el proceso.", ev.currentTarget, "volver"), "sec"), cierre(s))];
  },
  requisitos(s, p) {
    const c = consultas(s);
    const E = epsDe(s), clave = (k) => s.id + k, cambiando = (k) => ui.cambiar === clave(k);
    const cambiar = (k) => h("button", { type: "button", class: "enlace chico", onclick: () => { ui.cambiar = clave(k); pintar(); } }, "Cambiar");
    const pol = (estado) => (ev) => { ui.cambiar = ""; mover(s, "consulta", { entidad: "policia", estado }, "Resultado guardado.", ev.currentTarget); };
    const guardarEps = async (v, b, ok) => { b.disabled = true; ui.cambiar = ""; const { error } = await sb.rpc("sel_guardar_eps", { p_id: s.id, p_eps: v }); toast(error ? errorTexto(error) : ok, error ? "error" : undefined); await cargar(); pintar(); if (!error) avisarAvance(s); };
    const otra = h("input", { type: "text", maxlength: 80, placeholder: "Nombre de la EPS", "aria-label": "Nombre de la EPS", hidden: true });
    const cual = sel([["", "Elija la EPS"], ...EPS.map((x) => [x, x]), ["otra", "Otra"]], "", { "aria-label": "EPS que muestra la ADRES", disabled: !s.aut_consultas_en, onchange: () => { otra.hidden = cual.value !== "otra"; if (!otra.hidden) otra.focus(); } });
    const preguntar = async (ev) => { const b = ev.currentTarget; b.disabled = true; const r = await conClara.hacer(s), x = r?.t || r; if (!r || r.aMano) anotar(s, r); toast(x || "Clara le preguntó por su EPS.", x ? "error" : undefined); pintar(); };
    return [h("h3", {}, "Consultas"), !s.aut_consultas_en && h("p", { class: "nota rev" }, "La persona no ha autorizado las consultas. Puede hacerlo en el mismo enlace de los certificados."),
      h("p", { class: "detalle" }, `Abra cada página, consulte con ${TXT.tipo_doc[s.tipo_doc]} ${s.documento} y toque el resultado.`),
      h("ul", { class: "renglones consultas" }, ENTIDADES.map(([k, t, u]) => h("li", {}, h("span", {}, h("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, t), h("small", {}, c[k] ? `Consultada el ${fDia(c[k].en)}` : "Antecedentes judiciales")),
        c[k] && !cambiando(k) ? h("span", { class: "fila" }, c[k].estado === "sin_registro" ? chip("verde", "Sin antecedentes") : chip("amarillo", "Aparece un registro"), cambiar(k))
          : h("span", { class: "fila" }, btn("Sin antecedentes", pol("sin_registro"), "sec"), btn("Aparece un registro", pol("por_revisar"), "sec")))),
        h("li", {}, h("span", {}, h("a", { href: ADRES, target: "_blank", rel: "noopener noreferrer" }, "ADRES"), h("small", {}, E ? `Consultada el ${fDia(E.en)}` : "EPS de la persona")),
          E && !cambiando("eps") ? h("span", { class: "fila" }, E.aparece ? chip("verde", E.nombre) : chip("amarillo", "No aparece"), cambiar("eps"))
            : h("span", { class: "fila" }, cual, otra, btn("Guardar", (ev) => { const v = cual.value === "otra" ? otra.value.trim() : cual.value; if (!v) { (cual.value === "otra" ? otra : cual).focus(); return toast("Elija la EPS.", "error"); } guardarEps(v, ev.currentTarget, "EPS guardada."); }, "sec"), btn("No aparece", (ev) => guardarEps("", ev.currentTarget, "Guardado. Falta preguntarle a la persona."), "sec")))),
      c.policia?.estado === "por_revisar" && h("p", { class: "detalle" }, "No anote el detalle del registro. No descarta a nadie: se revisa antes de citar."),
      pideEps(s) && faltanArchivos(s).includes("eps") && h("div", { class: "fila" }, h("p", { class: "detalle" }, s.conversacion_id ? "Falta preguntarle cuál es su EPS o a cuál se quiere afiliar." : "Falta preguntarle su EPS. Prepare el mensaje más abajo y cópielo."), s.conversacion_id && btn("Preguntarle con Clara", preguntar)),
      h("h3", {}, "Certificados"),
      h("ul", { class: "renglones" }, ARCHIVOS.filter(([k]) => obligatorios(s).includes(k) || archivo(s, k) || afiliar(s, k)).map(([k, t]) => { const a = archivo(s, k), af = afiliar(s, k);
        return h("li", {}, h("span", {}, t, h("small", {}, af ? (af === "No sabe cuál elegir" ? "Nunca ha tenido. Necesita que le expliquen las opciones" : `Nunca ha tenido. Quiere afiliarse a ${af}`) : !a ? "No ha llegado" : { por_revisar: "Por revisar", bien: "Se lee bien", repetir: "Se pidió repetir" }[a.estado])),
          a && h("span", { class: "fila" }, btn("Ver", verArchivo("documentos-aspirantes", a.ruta), "sec"), a.estado !== "bien" && btn("Se lee bien", (ev) => mover(s, "archivo", { tipo: k, estado: "bien" }, "Certificado revisado.", ev.currentTarget), "sec"), a.estado === "por_revisar" && btn("No se lee", (ev) => mover(s, "archivo", { tipo: k, estado: "repetir" }, "Falta pedirle que lo repita.", ev.currentTarget), "sec"))); })),
      h("p", { class: "detalle" }, completa(s) ? "Todo está completo: esta solicitud se devolvió a mano. Para que avance otra vez, toque \"Cambiar\" en Policía Nacional y guarde el resultado." : "Cuando todo esté completo pasa sola a la decisión de citar."), h("div", { class: "fila" }, cierre(s))];
  },
  preseleccion(s) {
    const q = s.pasos.cuestionario || {}, alerta = ENTIDADES.filter(([k]) => consultas(s)[k]?.estado === "por_revisar").map((x) => x[1]), z = h("input", { type: "text", maxlength: 300 });
    return [q.total != null && puntaje(q), q.razon && h("p", { class: "detalle" }, `Siguió por debajo del mínimo. Razón: ${q.razon}`),
      alerta.length > 0 && h("p", { class: "nota rev" }, `Aparece un registro en ${alerta.join(" y ")}. Mire si tiene relación con el cargo y escuche a la persona antes de decidir.`),
      alerta.length > 0 && campo("Razón para citar", z),
      h("div", { class: "fila" }, btn("Citar a entrevista", (ev) => mover(s, "pasa", { razon: z.value }, "Ahora elija el miércoles.", ev.currentTarget, "volver")), cierre(s))];
  },
  entrevista(s, p) {
    const notas = {}, nota = h("textarea", { maxlength: 1000, rows: 3 });
    // Si la etapa se devolvió, lo ya calificado sigue a la mano, pero no cuenta hasta que alguien decida usarlo.
    const antes = p.notas && h("div", { class: "nota notas-antes" }, h("p", {}, h("b", {}, "Notas guardadas antes. "), AREAS.map(([k, t]) => `${t}: ${p.notas[k]} de 5`).join(" · "), p.nota && h("small", {}, p.nota)),
      btn("Usar estas notas", (ev) => { const d = ev.currentTarget.closest("details"), pone = (x) => { for (const t of ["input", "change"]) x.dispatchEvent(new Event(t, { bubbles: true })); };
        for (const [k] of AREAS) { const r = d.querySelector(`input[name="n-${k}"][value="${p.notas[k]}"]`); if (r) { r.checked = true; pone(r); } } if (p.nota && !nota.value.trim()) { nota.value = p.nota; pone(nota); } toast("Notas copiadas. Revíselas antes de guardar."); }, "sec"));
    return [...cita(s, p), p.cuando && h("details", { class: "guia", open: new Date(p.cuando) <= new Date() }, h("summary", {}, "Guía de entrevista"), antes,
      h("p", { class: "detalle" }, "Las mismas cuatro preguntas para todos. No pregunte por hijos, embarazo, pareja, edad, peso, salud, religión, política ni deudas."),
      AREAS.map(([k, t]) => h("fieldset", { class: "pregunta" }, h("legend", {}, t), h("p", {}, GUIA[k][0]), h("div", { class: "notas" }, [1, 2, 3, 4, 5].map((n) => h("label", {}, h("input", { type: "radio", name: "n-" + k, value: n, onchange: () => { notas[k] = n; } }), h("span", {}, n)))), h("p", { class: "detalle" }, `1: ${GUIA[k][1]}. 3: ${GUIA[k][2]}. 5: ${GUIA[k][3]}.`))),
      campo("Qué dijo la persona", nota, "Una frase por pregunta. Si cuenta algo de su salud o su familia, no lo anote.")),
      h("div", { class: "fila" }, p.cuando && btn("Pasó la entrevista", (ev) => mover(s, "pasa", { notas, nota: nota.value }, "Entrevista guardada.", ev.currentTarget, "volver")), cierre(s))];
  },
  cliente(s, p) {
    if (p.requiere) return [h("p", { class: "nota rev" }, `En espera de ${p.cliente}. Mientras tanto la persona no puede trabajar, ni como prueba ni como reemplazo.`), h("div", { class: "fila" }, btn("El cliente aprobó", (ev) => mover(s, "pasa", {}, "Aprobación registrada.", ev.currentTarget, "volver")), cierre(s))];
    const c = h("input", { type: "text", maxlength: 120 });
    if (!s.aut_cliente) return [h("p", { class: "nota rev" }, "La persona no autorizó compartir sus datos con el cliente, así que no se le puede pedir aprobación por aquí."), h("p", { class: "detalle" }, "Use \"No requiere aprobación\" solo si el cliente no exige aprobar. Si lo exige, no avance y consulte primero."), h("div", { class: "fila" }, btn("No requiere aprobación", (ev) => mover(s, "no_aplica", {}, "Etapa omitida.", ev.currentTarget, "volver"), "sec"), cierre(s))];
    return [campo("Cliente que debe aprobar", c, "Déjelo vacío si no se requiere aprobación."),
      h("div", { class: "fila" }, btn("Queda en espera del cliente", (ev) => mover(s, "requiere", { cliente: c.value }, "Queda en espera del cliente.", ev.currentTarget)), btn("No requiere aprobación", (ev) => mover(s, "no_aplica", {}, "Etapa omitida.", ev.currentTarget, "volver"), "sec"), cierre(s))];
  },
  examen(s, p) {
    // Lo último que se usó queda de una vez para la siguiente persona.
    const u = p.cuando ? p : filas.filter((x) => x.pasos.examen?.proveedor).sort((a, b) => b.pasos.examen.cuando.localeCompare(a.pasos.examen.cuando))[0]?.pasos.examen || {};
    const d = h("input", { type: "date", min: mas(diaBog(Date.now()), 1), value: p.cuando ? diaBog(p.cuando) : "" }), t = h("input", { type: "time", value: p.cuando ? horaBog(p.cuando) : "" });
    const pr = h("input", { type: "text", maxlength: 120, value: u.proveedor || "" }), l = h("input", { type: "text", maxlength: 200, value: u.lugar || "" }), ind = h("textarea", { maxlength: 400, rows: 3 }, u.indicaciones ?? "Lleva tu documento de identidad.");
    const guardar = async (ev) => {
      for (const [x, m] of [[d, "Elija el día."], [t, "Elija la hora."], [pr, "Escriba el nombre del proveedor."], [l, "Escriba la dirección."]]) if (!x.value.trim()) { x.focus(); return toast(m, "error"); }
      const b = ev.currentTarget; b.disabled = true;
      const { error } = await sb.rpc("sel_citar_examen", { p_id: s.id, p_cuando: `${d.value}T${t.value}:00-05:00`, p_proveedor: pr.value, p_lugar: l.value, p_indicaciones: ind.value });
      b.disabled = false; if (error) return toast(errorTexto(error), "error");
      olvidarBorrador(s.id, /^Dotación|Concepto del examen/); toast("Cita guardada. Falta enviar el mensaje."); await cargar(); pintar();
    };
    const v = { examen: "", restriccion_revisada: false };
    const rest = h("label", { class: "check", hidden: true }, h("input", { type: "checkbox", onchange: (e) => { v.restriccion_revisada = e.target.checked; } }), "SST revisó que el cargo cumple las restricciones"), no = h("p", { class: "nota mal", hidden: true }, "No puede continuar para este cargo. Revise con SST si hay otro compatible antes de cerrar.");
    return [h("div", { class: "rejilla" }, campo("Día", d), campo("Hora", t), campo("Proveedor", pr), campo("Dirección", l, "Con la ciudad: sirve para el mapa.")),
      campo("Indicaciones para la persona", ind, "Las que pida el proveedor, iguales para todos. Van en el mensaje."), btn(p.cuando ? "Cambiar la cita" : "Guardar la cita", guardar, p.cuando ? "sec" : ""),
      h("h3", {}, "Resultado"), campo("Concepto del examen médico de ingreso", sel([["", "Sin resultado"], ...Object.entries(TXT.examen)], "", { onchange: (e) => { v.examen = e.target.value; rest.hidden = v.examen !== "restricciones"; no.hidden = v.examen !== "no_apta"; } }), "Solo el concepto. La historia clínica no se guarda aquí. Lo paga la empresa."), rest, no,
      h("div", { class: "fila" }, btn("Guardar concepto", (ev) => mover(s, "pasa", v, "Lista para contrato.", ev.currentTarget, "volver")), cierre(s))];
  },
  contrato: () => [h("p", { class: "nota ok" }, "Terminó la selección."), h("p", { class: "detalle" }, "Constancia, contrato, ARL y formación todavía se hacen por fuera de la plataforma. La persona no puede trabajar hasta tener contrato firmado y ARL activa.")],
};
function resumen(s, k) {
  const p = s.pasos[k] || {};
  if (p.no_aplica) return "No requiere aprobación.";
  if (k === "cuestionario") return p.total == null ? "Sin respuestas." : `${p.total} de 20 puntos.${p.razon ? ` Siguió con esta razón: ${p.razon}` : ""}`;
  if (k === "requisitos") { const x = ENTIDADES.filter(([e]) => consultas(s)[e]?.estado === "por_revisar").length; return `Certificados completos. Policía: ${x ? "aparece un registro" : "sin antecedentes"}. EPS: ${epsDe(s)?.nombre || afiliar(s, "eps") || "con certificado"}.`; }
  if (k === "preseleccion") return p.razon ? `Se citó con esta razón: ${p.razon}` : "Se decidió citar.";
  if (k === "cliente") return `Aprobada por ${p.cliente}.`;
  if (k === "examen") return `Concepto: ${(TXT.examen[p.examen] || "").toLowerCase()}.`;
  if (k === "entrevista") return p.cuando ? `Pasó. Cita del ${fDia(p.cuando)}.` : "Pasó la entrevista.";
  return "Cumple los mínimos.";
}
// Perfil laboral: orienta la formación, no es un diagnóstico.
function perfil(s) {
  const q = s.pasos.cuestionario, n = s.pasos.entrevista?.notas; if (!q?.puntos && !n) return null;
  return h("section", { class: "panel" }, h("h2", {}, "Perfil laboral"), h("table", { class: "tabla perfil" }, h("thead", {}, h("tr", {}, ["Punto", "Cuestionario", "Entrevista", "Lectura"].map((x) => h("th", {}, x)))),
    h("tbody", {}, AREAS.map(([k, t, max]) => h("tr", {}, h("td", {}, t), h("td", { class: "h" }, q?.puntos ? `${q.puntos[k]} de ${max}` : ""), h("td", { class: "h" }, n ? `${n[k]} de 5` : ""), h("td", {}, !n ? "Falta la entrevista" : n[k] >= 4 ? "Fuerte" : n[k] === 3 ? "Suficiente" : "Por reforzar"))))),
    s.pasos.entrevista?.nota && h("p", { class: "detalle" }, s.pasos.entrevista.nota));
}
function textoClara(s) {
  const n = s.nombres.split(" ")[0], p = s.pasos[s.etapa] || {}, url = enlaceTarea[s.id + s.etapa];
  if (s.estado === "cerrada") return s.motivo_cierre === "Solicitud duplicada" ? "" : `Hola, ${n}. Gracias por tu interés en Action Clean y por el tiempo que le dedicaste a este proceso. En esta ocasión no vamos a continuar con tu solicitud ${s.codigo}. ${s._dot && s._dot.estado !== "devuelta" ? "Por favor, devuelve la dotación que recibiste en nuestra oficina: " + SEDE + ". " : ""}Te deseamos muchos éxitos.`;
  if (s.etapa === "cuestionario" && url) return `Hola, ${n}. Tu solicitud ${s.codigo} sigue en proceso. El siguiente paso son 10 situaciones del trabajo: elige lo que harías. Toma unos 10 minutos y no necesitas experiencia.\n\n${url}\n\nEl enlace es solo tuyo. Tienes 3 días para responder.`;
  if (s.etapa === "requisitos" && url) { const rep = s._arch.filter((a) => a.estado === "repetir").map((a) => ARCHIVOS.find((x) => x[0] === a.tipo)[1].toLowerCase()), falta = faltanArchivos(s);
    if (!rep.length && falta.length === 1 && falta[0] === "eps") return `Hola, ${n}. Consultamos la página oficial y no encontramos tu EPS. Dinos cuál tienes o, si nunca has tenido, a cuál te quieres afiliar. Toma 1 minuto:\n\n${url}`;
    if (rep.length) return rep.length === 1 ? `Hola, ${n}. Esta foto no se alcanza a leer: ${rep[0]}. Por favor, súbela otra vez aquí, no por este chat:\n\n${url}` : `Hola, ${n}. Estas fotos no se alcanzan a leer:\n${rep.map((x) => "- " + x).join("\n")}\n\nPor favor, súbelas otra vez aquí, no por este chat:\n\n${url}`;
    // Solo se pide lo que falta.
    const lados = ["cedula_frente", "cedula_reverso"].filter((k) => falta.includes(k)), doc = lados.length === 2 ? "fotos de tu documento por los dos lados" : lados.length ? (s.tipo_doc === "PA" ? "una foto de tu pasaporte" : `la foto de tu documento por ${lados[0] === "cedula_frente" ? "el frente" : "el reverso"}`) : "";
    const pide = [doc, falta.includes("pension") && "el certificado de tu fondo de pensión"].filter(Boolean).join(" y ");
    return `¡Vas bien, ${n}! ${pide ? `Para agendar tu entrevista necesitamos ${pide}. ` : ""}${falta.includes("eps") ? `${pide ? "También dinos" : "Dinos"} cuál es tu EPS, porque no apareces en la consulta oficial. ` : ""}${pide || falta.includes("eps") ? "" : "Falta tu autorización para consultar tus antecedentes. "}Si tienes certificado de manipulación de alimentos o de alturas, agrégalo: suma, pero no es obligatorio.${s.conversacion_id || !falta.includes("pension") ? "" : "\n\n¿No tienes el certificado? En el enlace te mostramos cómo sacarlo gratis. También sirve una planilla de un trabajo anterior donde se vea tu fondo."}\n\nHazlo aquí, no por este chat:\n${url}`; }
  if (s.etapa === "entrevista" && p.cuando) return `Hola, ${n}. Revisamos tu solicitud ${s.codigo} y queremos conocerte.\n\nEntrevista: ${fmt(p.cuando, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}\n${p.modalidad === "virtual" ? "Enlace" : "Lugar"}: ${p.lugar}\n${p.modalidad === "virtual" ? "Ten a la mano" : "Trae"} tu documento de identidad. La entrevista no tiene ningún costo.\n\n¿Puedes asistir?${s.conversacion_id ? "" : " Responde SÍ, o escríbenos si no puedes ese día."}`;
  if (s.etapa === "examen" && p.cuando) return `¡Felicitaciones, ${n}! Pasaste la entrevista. El siguiente paso es el examen médico de ingreso, que paga la empresa.\n\nExamen: ${fmt(p.cuando, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}\nLugar: ${p.proveedor}, ${p.lugar}${p.indicaciones ? `\n\n${p.indicaciones}` : ""}\n\n¿Puedes asistir?${s.conversacion_id ? "" : " Responde SÍ, o escríbenos si no puedes ese día."}`;
  return "";
}
async function prepararEnlace(s, ev) {
  const b = ev.currentTarget; b.disabled = true;
  const { data, error } = await sb.rpc("sel_crear_acceso", { p_id: s.id }); b.disabled = false;
  if (error) return toast(errorTexto(error), "error");
  enlaceTarea[s.id + s.etapa] = new URL("proceso.html", location.href.split("#")[0]).href + "#" + data; pintar();
}
const NO_ENVIO = { fuera_de_ventana: "Han pasado más de 24 horas desde su último mensaje y WhatsApp no deja que Clara le escriba. Escríbale desde su WhatsApp.", cerrada: "Clara aún no está habilitada para escribirle a esta persona. Escríbale desde su WhatsApp.", sin_chat: "Esta persona no ha hablado con Clara. Escríbale desde su WhatsApp.", sin_red: "No hay conexión. No sabemos si el mensaje salió: revise el historial antes de repetirlo." };
// La respuesta vale solo para la cita que confirmó: si se cambia el día, vuelve a quedar sin confirmar.
const citaViva = (s) => s.estado === "en_proceso" && ["entrevista", "examen"].includes(s.etapa) && !!s.pasos[s.etapa]?.cuando && new Date(s.pasos[s.etapa].cuando) > new Date();
const respuesta = (s) => { const p = s.pasos[s.etapa]; return p?.respuesta && p.respuesta.cita === p.cuando ? p.respuesta : null; };
async function mandar(s, texto, extra = {}) {
  const { data } = await sb.auth.getSession(), f = new FormData(); f.append("accion", "mensaje"); f.append("id", s.id); f.append("texto", texto); if (extra.acta) f.append("acta", "si"); else if (citaViva(s)) f.append("cita", "si");
  try { return await (await fetch(`${ENT.url}/functions/v1/seleccion`, { method: "POST", body: f, headers: { Authorization: `Bearer ${data.session?.access_token}` } })).json(); } catch { return { resultado: "sin_red" }; }
}
/* ───────── Dotación: se entrega al pasar la entrevista y se acepta por WhatsApp ───────── */
const PRENDAS = [["Calzado", ["Botas", "Zapatos"]], ["Pantalón", ["Blue jean", "Pantalón"]], ["Parte de arriba", ["Blusa", "Camisa", "Camiseta"]]];
const enviarActa = async (s) => { const x = await mandar(s, "", { acta: "si" }); return x.resultado === "ok" ? null : NO_ENVIO[x.resultado] || "No se pudo enviar. Intente de nuevo."; };
function panelDotacion(s) {
  const d = s._dot, abierta = s.estado === "en_proceso"; if (!d && (!abierta || !["cliente", "examen", "contrato"].includes(s.etapa))) return null;
  const editando = !d || ui.cambiar === s.id + "dotacion";
  const cerrar = (accion, ok) => async (ev) => { ev.currentTarget.disabled = true; const { error } = await sb.rpc("sel_cerrar_dotacion", { p_entrega: d.id, p_accion: accion }); toast(error ? errorTexto(error) : ok, error ? "error" : undefined); await cargar(); pintar(); };
  const caja = (...x) => h("section", { class: "panel dotacion" }, h("h2", {}, "Dotación"), ...x);
  if (!editando) {
    const falta = ["por_confirmar", "novedad"].includes(d.estado);
    return caja(h("div", { class: "fila" }, chip(...DOT[d.estado]), h("span", { class: "detalle" }, d.estado === "devuelta" ? `Devuelta el ${fDia(d.devuelta_en)}` : `Entregada el ${fDia(d.entregada_en)}${d.estado === "recibida" ? `. Confirmó ${d.medio === "papel" ? "en papel" : "por WhatsApp"} el ${fHora(d.respondida_en)}` : ""}`)),
      h("ul", { class: "renglones" }, d.elementos.map((x) => h("li", {}, h("span", {}, x.prenda, x.talla && h("small", {}, `Talla ${x.talla}`)), h("b", {}, x.cantidad)))),
      h("div", { class: "fila" }, abierta && falta && s.conversacion_id && btn(d.enviada_en ? "Enviar el acta otra vez" : "Enviar el acta con Clara", async (ev) => { ev.currentTarget.disabled = true; const x = await enviarActa(s); toast(x || "Clara envió el acta.", x ? "error" : undefined); await cargar(); pintar(); }),
        abierta && falta && btn("Corregir la entrega", () => { ui.cambiar = s.id + "dotacion"; pintar(); }, "sec"), abierta && falta && btn("Firmó en papel", cerrar("papel", "Entrega confirmada."), "sec"),
        d.estado !== "devuelta" && !abierta && btn("Ya la devolvió", cerrar("devuelta", "Devolución guardada."))));
  }
  const previos = [...(d?.elementos || [])], filasD = [], zona = h("div", { class: "prendas" });
  const fila = (t, ops, v = {}) => {
    const p = ops ? sel([["", "No se entrega"], ...ops.map((x) => [x, x])], v.prenda) : h("input", { type: "text", maxlength: 60, value: v.prenda || "" });
    const ta = h("input", { type: "text", maxlength: 10, value: v.talla || "" }), c = h("input", { type: "number", min: 1, max: 10, inputmode: "numeric", value: v.cantidad || 1 });
    filasD.push({ t, p, ta, c, libre: !ops }); zona.append(h("div", { class: "prenda", role: "group", "aria-label": t }, campo(t, p), campo("Talla", ta), campo("Cantidad", c)));
  };
  for (const [t, ops] of PRENDAS) { const i = previos.findIndex((x) => ops.includes(x.prenda)); fila(t, ops, i >= 0 ? previos.splice(i, 1)[0] : {}); }
  const otra = (v) => fila(`Otro elemento ${filasD.length - PRENDAS.length + 1}`, null, v);
  previos.forEach(otra);
  // Las filas agregadas y no guardadas vuelven a crearse para que el borrador tenga dónde reponerse.
  const masFilas = Math.max(0, ...[...(borradores[s.id]?.keys() || [])].map((k) => +(/^Dotación\|Otro elemento (\d+)\|/.exec(k)?.[1] || 0)));
  while (filasD.length - PRENDAS.length < masFilas) otra();
  const guardar = async (ev) => {
    const el = []; for (const f of filasD) { const prenda = f.p.value.trim(); if (!prenda) continue;
      if (!f.libre && !f.ta.value.trim()) { f.ta.focus(); return toast(`Escriba la talla: ${prenda.toLowerCase()}.`, "error"); }
      if (!/^([1-9]|10)$/.test(f.c.value)) { f.c.focus(); return toast("La cantidad va de 1 a 10.", "error"); }
      el.push({ prenda, talla: f.ta.value.trim(), cantidad: +f.c.value }); }
    if (!el.length) { filasD[0].p.focus(); return toast("Elija al menos una prenda.", "error"); }
    const b = ev.currentTarget; b.disabled = true; const { error } = await sb.rpc("sel_entregar_dotacion", { p_id: s.id, p_elementos: el });
    if (error) { b.disabled = false; return toast(errorTexto(error), "error"); }
    ui.cambiar = ""; olvidarBorrador(s.id, /^(?!Dotación)/); const x = s.conversacion_id ? await enviarActa(s) : "Entrega guardada. No tiene chat con Clara: que firme el acta en papel.";
    toast(x || "Entrega guardada. Clara envió el acta.", x && s.conversacion_id ? "error" : undefined); await cargar(); pintar();
  };
  return caja(h("p", { class: "detalle" }, "Que se mida las prendas antes de irse. Escriba la talla que le quedó y lo que se lleva."), zona,
    h("div", { class: "fila" }, btn(s.conversacion_id ? "Guardar y enviar el acta" : "Guardar la entrega", guardar), btn("Agregar otro elemento", () => { otra(); filasD.at(-1).p.focus(); }, "sec"), d && btn("Cancelar", () => { ui.cambiar = ""; pintar(); }, "sec")));
}
// El mensaje ya salió por otro lado: no queda nada suyo por guardar.
function mensajeListo(s) { olvidarBorrador(s.id, /^(?!Mensaje para la persona)/); if (!borradores[s.id]) document.querySelector(".borrador")?.remove(); }
function panelMensaje(s) {
  const espera = s.estado === "en_proceso" && esperaEnlace(s);
  if (espera && !enlaceTarea[s.id + s.etapa]) return h("section", { class: "panel" }, h("h2", {}, "Mensaje para la persona"), h("div", { class: "trabajo" }, h("p", { class: "detalle" }, s.etapa === "cuestionario" ? "Lleva un enlace personal al cuestionario. Crear uno nuevo anula el anterior." : "Lleva un enlace personal para subir los certificados. Crear uno nuevo anula el anterior, también si Clara ya lo envió."), h("div", {}, btn("Preparar mensaje con enlace", (ev) => prepararEnlace(s, ev)))));
  const t = (espera || !["cuestionario", "requisitos"].includes(s.etapa) || s.estado === "cerrada") && textoClara(s); if (!t) return null;
  const area = h("textarea", { "aria-label": "Mensaje para la persona", maxlength: 1500 }, t), nota = h("p", { class: "nota rev", hidden: true, role: "status" });
  const directo = h("button", { type: "button", class: "btn chico" + (s.conversacion_id ? " sec" : ""), hidden: !!s.conversacion_id && !aMano(s), onclick: () => { window.open(`https://wa.me/57${s.celular}?text=${encodeURIComponent(area.value === t ? textoClara({ ...s, conversacion_id: null }) : area.value)}`, "_blank", "noopener,noreferrer"); mensajeListo(s); } }, "Abrir WhatsApp con el mensaje");
  const enviar = async (ev) => {
    const b = ev.currentTarget; b.disabled = true; nota.hidden = true;
    const x = await mandar(s, area.value); if (x.resultado === "ok" || A_MANO[x.resultado]) anotar(s, x);
    b.disabled = false;
    if (x.resultado === "ok") { olvidarBorrador(s.id, /^(?!Mensaje para la persona)/); toast("Clara envió el mensaje."); return pintar(); }
    nota.textContent = NO_ENVIO[x.resultado] || "No se pudo enviar. Intente de nuevo.";
    nota.hidden = false; directo.hidden = x.resultado === "sin_red";
  };
  return h("section", { class: "panel mensaje-clara" }, h("h2", {}, "Mensaje para la persona"), espera && s.conversacion_id && h("p", { class: "detalle" }, s.etapa === "requisitos" ? "Clara lo envía con un botón en lugar del enlace. Si falta el certificado de pensión, manda también la guía." : "Clara lo envía con el botón \"Responder\" en lugar del enlace."), s.conversacion_id && citaViva(s) && h("p", { class: "detalle" }, `Clara agrega los botones "Sí puedo ir" y "No puedo ese día".${s.pasos[s.etapa].modalidad === "presencial" ? " A quien confirma le responde con el botón \"Cómo llegar\"." : ""}`), area, h("div", { class: "fila" }, s.conversacion_id && btn("Enviar con Clara", enviar), btn("Copiar mensaje", () => { copiar(area.value, "Mensaje copiado."); mensajeListo(s); }, "sec"), directo), nota);
}
const ACCION = { recibida: "Llegó la solicitud", respondio: "Respondió el cuestionario", archivo: "Certificado", envio_certificados: "Envió los certificados", consulta: "Consulta guardada", dotacion: "Dotación entregada", dotacion_si: "Confirmó que recibió la dotación", dotacion_no: "Avisó que falta algo de la dotación", dotacion_papel: "Firmó el acta en papel", dotacion_devuelta: "Devolvió la dotación", cita_si: "Confirmó que asiste", cita_no: "Avisó que no puede ese día", requisitos_completos: "Requisitos completos", pasa: "Pasó la etapa", no_aplica: "Etapa omitida", citar: "Cita guardada", requiere: "Enviada a aprobación del cliente", cerrar: "No continúa", reabrir: "Reabierta", volver: "Devuelta a la etapa anterior", mensaje: "Mensaje enviado por Clara" };
const detalleEvento = (e) => e.accion === "archivo" ? `${ARCHIVOS.find((x) => x[0] === e.detalle.tipo)?.[1]}, ${{ bien: "se lee bien", repetir: "se pidió repetir" }[e.detalle.estado] || "recibido"}` : e.accion === "consulta" ? ({ policia: "Policía Nacional", adres: "EPS en la ADRES", procuraduria: "Procuraduría", contraloria: "Contraloría" })[e.detalle.entidad] : e.detalle?.motivo || NOMBRE_ETAPA[e.etapa];
const CORTA = { revision: "Revisión", cuestionario: "Cuestionario", requisitos: "Antecedentes", preseleccion: "Decisión", entrevista: "Entrevista", cliente: "Cliente", examen: "Examen", contrato: "Contrato" };
// Las 8 etapas en una línea. Tocar una terminada muestra en qué quedó.
function linea(s, iA, cerrada) {
  const abierta = ui.verEtapa.startsWith(s.id) ? ui.verEtapa.slice(s.id.length) : "", iV = ETAPAS.findIndex((x) => x[0] === abierta);
  return h("section", { class: "linea", "aria-label": "Etapas" }, h("ol", {}, ETAPAS.map(([k, t], i) => {
    const e = i < iA ? "hecho" : i === iA && !cerrada ? "actual" : "espera", dentro = [h("span", { class: "marca-paso", "aria-hidden": "true" }, e === "hecho" ? icono("ok", "") : i + 1), h("span", { class: "linea-t" }, CORTA[k])];
    return h("li", { dataset: { e }, "aria-current": e === "actual" ? "step" : null }, e === "hecho" ? h("button", { type: "button", title: t, "aria-expanded": String(abierta === k), onclick: (ev) => { ui.verEtapa = abierta === k ? "" : s.id + k; const n = linea(s, iA, cerrada); ev.currentTarget.closest(".linea").replaceWith(n); n.querySelectorAll("li")[i].querySelector("button").focus({ preventScroll: true }); } }, dentro) : h("span", { class: "linea-i", title: t }, dentro));
  })), iV >= 0 && iV < iA && h("p", { class: "detalle linea-d" }, h("b", {}, NOMBRE_ETAPA[abierta] + ". "), resumen(s, abierta)));
}
// Sin pasar por la lista también hay vecinas: las del mismo grupo de la persona.
function ubicar(s) {
  if (ui.orden.includes(s.id)) return;
  ui.orden = enLista().map((x) => x.id); if (ui.orden.includes(s.id)) return;   // al recargar se respeta el filtro que estaba puesto
  Object.assign(ui, { etapa: "", sig: "", buscar: "", filtro: s._sig.lista }); ui.orden = filas.filter((x) => x._sig.lista === ui.filtro).sort(porUrgencia).map((x) => x.id);
}
// La persona respondió que le falta algo de la dotación. Inicio lo avisa; quién lo resuelve y si frena el contrato lo decide el equipo.
const faltaDotacion = (s) => s.estado === "en_proceso" && s._dot?.estado === "novedad";
function nota() {
  const L = falla ? [] : filas.filter(faltaDotacion); if (!L.length) return null;
  return h("p", { class: "nota-area" }, L.length === 1 ? "1 persona avisó que le falta dotación: " : `${L.length} personas avisaron que les falta dotación: `, L.flatMap((s, i) => [i ? (i === L.length - 1 ? " y " : ", ") : "", h("a", { class: "enlace", href: "#aspirante=" + s.id }, nombre(s))]), ".");
}
// Lo que sigue depende de la persona, salvo enviarle su mensaje. La base no dice si ya se envió, así que no se afirma.
const porEnviar = (s) => s.estado === "en_proceso" && (esperaEnlace(s) || (citaViva(s) && !respuesta(s)));
function siguienteDe(s) {
  if (faltaDotacion(s)) return null;
  if (s._sig.lista === "hacer" || (s.estado === "en_proceso" && ["cliente", "examen", "contrato"].includes(s.etapa) && !s._dot)) return null;   // falta entregarle la dotación
  const o = ui.orden, i = o.indexOf(s.id), vale = (x) => x && x.id !== s.id && x._sig.lista === "hacer";
  const x = [...o.slice(i + 1), ...o.slice(0, Math.max(i, 0))].map((k) => filas.find((f) => f.id === k)).find(vale) || filas.filter(vale).sort(porUrgencia)[0];
  return x ? franjaSiguiente(porEnviar(s) ? "Si ya le envió el mensaje, por ahora no depende de usted." : s.estado === "en_proceso" && s.etapa === "contrato" ? "Lo que falta se hace por fuera de la plataforma." : "Por ahora no depende de usted.", nombre(x), x._sig.t, "aspirante=" + x.id) : null;
}
function vFicha(id) {
  const s = filas.find((x) => x.id === id); if (s) ubicar(s);
  const miga = migaFicha("aspirantes", `Aspirantes · ${ui.sig || (ui.etapa ? NOMBRE_ETAPA[ui.etapa] : GRUPO[ui.filtro])}`, "aspirante", ui.orden, id);
  if (!s) return [miga, h("div", { class: "vacio" }, h("b", {}, "Esa solicitud no existe"), "Vuelva a la lista.")];
  const d = s.datos, iA = ETAPAS.findIndex((x) => x[0] === s.etapa), cerrada = s.estado === "cerrada";
  const dato = (k, v) => v ? h("div", {}, h("dt", {}, k), h("dd", {}, v)) : null;
  // Cambiar de pestaña solo muestra u oculta: lo que se está escribiendo no se toca.
  const pest = (k, t) => h("button", { type: "button", class: "filtro", "aria-pressed": String(ui.pestana === k), onclick: (ev) => { ui.pestana = k; for (const x of ev.currentTarget.parentNode.children) x.setAttribute("aria-pressed", String(x === ev.currentTarget)); zProceso.hidden = k === "perfil"; zPerfil.hidden = k !== "perfil"; } }, t);
  const vuelve = !cerrada && iA > 0 && volver(s, CORTA[ETAPAS[iA - 1][0]]);
  const proceso = () => [
    cerrada ? h("section", { class: "panel" }, h("h2", {}, "No continuó"), h("div", { class: "trabajo" }, h("p", { class: "detalle" }, `Se cerró en ${NOMBRE_ETAPA[s.etapa].toLowerCase()}. Motivo: ${s.motivo_cierre}.`), h("div", { class: "fila" }, btn("Reabrir", (ev) => mover(s, "reabrir", {}, "Solicitud reabierta.", ev.currentTarget), "sec"))))
      : h("section", { class: "panel paso" }, h("div", { class: "paso-cab" }, h("div", {}, h("h2", {}, NOMBRE_ETAPA[s.etapa]), s._sig.limite && h("p", { class: "detalle" }, `Responde: ${s._sig.quien === YO ? YO : s._sig.quien.toLowerCase()}, ${plazo(s._sig.limite)}.`)),
        vuelve?.abre), vuelve?.zona,
        h("div", { class: "trabajo" }, TRABAJO[s.etapa](s, s.pasos[s.etapa] || {}))),
    !porEnviar(s) && siguienteDe(s), panelMensaje(s), panelDotacion(s), porEnviar(s) && siguienteDe(s)];
  const conoce = () => [perfil(s),
    h("section", { class: "panel" }, h("h2", {}, "Lo que respondió"), h("dl", {}, dato("Horarios", lista("disponibilidad", d.disponibilidad)), dato("Puede empezar", TXT.desde[d.desde]), dato("Se moviliza en", lista("transporte", [].concat(d.transporte || []))), dato("Experiencia", TXT.experiencia[d.experiencia]), dato("Ha trabajado en", lista("lugares", d.lugares)), dato("Máquinas", lista("maquinas", d.maquinas)), dato("Certificados", lista("certificados", d.certificados)), dato("Supo de nosotros", TXT.como_supo[d.como_supo])),
      d.trabajos?.length > 0 && [h("h3", {}, "Trabajos anteriores"), h("ul", { class: "trabajos" }, d.trabajos.map((t) => h("li", {}, h("b", {}, [t.cargo, t.empresa].filter(Boolean).join(" en ") || "Sin nombre"), t.tiempo && h("small", {}, t.tiempo), (t.referencia || t.telefono) && h("small", {}, "Referencia: " + [t.referencia, t.telefono].filter(Boolean).join(" · ")))))])];
  const leer = async () => { const { data, error } = await sb.from("sel_eventos").select("etapa,accion,detalle,en").eq("solicitud_id", s.id).order("id", { ascending: false }); if (error) throw error; return data.map((e) => ({ t: ACCION[e.accion] || e.accion, d: detalleEvento(e), en: fHora(e.en) })); };
  const zProceso = h("div", { hidden: ui.pestana === "perfil", oninput: (ev) => apuntar(s.id, ev.target), onchange: (ev) => apuntar(s.id, ev.target) }, proceso()), zPerfil = h("div", { hidden: ui.pestana !== "perfil" }, conoce());
  if (reponer(s.id, zProceso)) zProceso.prepend(h("p", { class: "nota rev borrador" }, h("span", {}, "Hay cambios sin guardar en esta ficha."), h("button", { type: "button", class: "enlace chico", onclick: () => { olvidarBorrador(s.id); pintar(); } }, "Descartar")));
  const wa = s.estado === "en_proceso" && h("a", { class: "btn sec chico", href: `https://wa.me/57${s.celular}`, target: "_blank", rel: "noopener noreferrer" }, "Abrir WhatsApp");
  return [miga,
    cabeceraPersona(nombre(s), `${cargos(s)} · ${s.codigo}`, chip(s._sig.e, s._sig.t), [copiable(s.celular, "el celular", "Cel."), copiable(s.documento, "el documento", { CC: "C.C.", CE: "C.E." }[s.tipo_doc] || TXT.tipo_doc[s.tipo_doc]), h("span", {}, [d.barrio, s.municipio].filter(Boolean).join(", "))],
      [wa, s.hoja_vida ? btn("Ver hoja de vida", verArchivo("hojas-de-vida", s.hoja_vida), "sec") : h("span", { class: "detalle" }, "Sin hoja de vida")]),
    linea(s, iA, cerrada),
    h("div", { class: "ficha" }, h("div", {}, h("div", { class: "filtros pestanas", role: "group", "aria-label": "Partes de la ficha" }, pest("proceso", "Proceso"), pest("perfil", "Perfil y respuestas")), zProceso, zPerfil),
      h("aside", { class: "lado" }, actividad("asp" + s.id, leer),
        h("section", { class: "tarjeta" }, h("h2", {}, "Datos"), h("dl", { class: "corta" }, dato("Documento", TXT.tipo_doc[s.tipo_doc]), dato("Expedición", s.doc_expedicion && fmt(s.doc_expedicion + "T12:00:00-05:00", { day: "numeric", month: "short", year: "numeric" })), dato("Correo", d.correo), dato("Recibida", fHora(s.recibida_en)), dato("Entró por", s.origen === "clara" ? "Clara" : "Enlace de Recursos Humanos")),
          h("h3", {}, "Autorizaciones"), h("dl", { class: "corta" }, dato("Consultar antecedentes", s.aut_consultas_en ? "Sí" : "No"), dato("Compartir con el cliente", s.aut_cliente ? "Sí" : "No"), dato("Otras vacantes", s.aut_futuras ? "Sí" : "No")))))];
}
return { cargar, vista, tareas, nota, buscables, general, fallo: () => falla, olvidar: () => { for (const k of Object.keys(borradores)) delete borradores[k]; for (const k of Object.keys(enlaceTarea)) delete enlaceTarea[k]; filas = []; enlaceNuevo = null; ui.aMano = []; ui.aviso = null; } };
})();

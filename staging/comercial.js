/* Intranet · Action Clean · Comercial
   Lee los leads que Beto registra (vía la Edge Function ingesta-comercial) y las solicitudes de "00 Cotizaciones".
   Solo lectura por RLS (puede_comercial); la única escritura es marcar_lead(), que deja rastro en lead_eventos. */
"use strict";

const Comercial = (() => {
const DIA = 86400000;
const PERDIDAS = ["Precio", "Eligió otro proveedor", "No respondió", "Fuera de la zona", "Servicio que no prestamos", "Otro"];
const CATEGORIAS = { cliente_calificado: "Cliente calificado", en_progreso: "Conversación sin terminar", fuera_cobertura: "Fuera de cobertura", servicio_no_prestado: "Servicio que no prestamos", proveedor: "Proveedor", otro: "Otro" };
const datos = { leads: [], sols: [], solsDe: new Map() };
const ui = { filtro: "curso", periodo: "30", buscar: "", buscarSol: "", periodoSol: "30" };

const fmt = (o) => new Intl.DateTimeFormat("es-CO", { timeZone: TZ, ...o });
const fDia = (d) => d ? fmt({ day: "numeric", month: "short" }).format(new Date(d)) : "—";
const fDiaHora = (d) => d ? fmt({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d)).replace(/\s(?=[ap])/g, "\u00a0") : "—";
// Día calendario en Bogotá (AAAA-MM-DD) y días calendario transcurridos hasta hoy.
const DIA_BOG = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const diaBog = (d) => DIA_BOG.format(new Date(d));
const diasDesde = (d) => d ? Math.round((Date.parse(diaBog(Date.now())) - Date.parse(diaBog(d))) / DIA) : null;
const hace = (n) => n == null ? "" : n <= 0 ? "hoy" : n === 1 ? "ayer" : `hace ${n} días`;
const pesos = (v) => v == null ? "—" : new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(v);
// Solo https: la base ya filtra dominios (url_segura); aquí se vuelve a exigir por si acaso.
const enlace = (url, texto, clase = "btn sec chico") => url && /^https:\/\//.test(url) ? h("a", { class: clase, href: url, target: "_blank", rel: "noopener noreferrer", onclick: (ev) => ev.stopPropagation() }, texto) : null;
function chip(e, texto) { return h("span", { class: "estado", dataset: { e } }, texto); }
const ERRORES = { sin_permiso: "Su cuenta no tiene permiso para cambiar leads.", motivo_requerido: "Elija el motivo.", estado_invalido: "Ese estado no existe." };
const errorTexto = (e) => { const m = (e && e.message) || ""; for (const [k, v] of Object.entries(ERRORES)) if (m.includes(k)) return v; return "No se pudo guardar. Intente de nuevo."; };

/* ───────── Qué sigue y su urgencia (umbrales aprobados por Daniel el 20-dic, días calendario) ─────────
   Sin solicitud: amarillo el día que llega, rojo desde el día siguiente.
   Con cotización: seguimiento; amarillo a los 3 días, rojo a los 7. */
function siguiente(l) {
  if (l.estado === "ganado") return { e: "verde", t: "Ganado" };
  if (l.estado === "perdido") return { e: "gris", t: "Perdido: " + l.motivo_perdida };
  if (l.categoria !== "cliente_calificado") return { e: "gris", t: CATEGORIAS[l.categoria] || l.categoria };
  const ss = datos.solsDe.get(l.id) || [];
  // Cuenta desde que Beto lo calificó y avisó al asesor (ahí Comercial puede actuar); sin aviso, desde el primer mensaje.
  if (!ss.length) { const d = diasDesde(l.aviso_at || l.primer_mensaje); return { e: d >= 1 ? "rojo" : "amarillo", t: "Pedir la solicitud", d, desdeAviso: !!l.aviso_at }; }
  const conCot = ss.filter((s) => s.cot);
  if (!conCot.length) return { e: "amarillo", t: "Enviar la cotización" };
  const ult = conCot.map((s) => s.cot_creada || s.recibida).filter(Boolean).sort().pop();
  const d = diasDesde(ult);
  return { e: d >= 7 ? "rojo" : d >= 3 ? "amarillo" : "abierta", t: "Seguimiento a la cotización", d };
}

/* ───────── Datos ───────── */
let fallo = false;
async function cargar() {
  const [l, s] = await Promise.all([
    sb.from("leads").select("*").order("primer_mensaje", { ascending: false }).limit(5000),
    sb.from("solicitudes").select("*").order("recibida", { ascending: false }).limit(5000),
  ]);
  if (l.error || s.error) { fallo = true; return; }
  fallo = false;
  datos.leads = l.data; datos.sols = s.data; datos.solsDe = new Map();
  for (const x of s.data) if (x.lead_id) { if (!datos.solsDe.has(x.lead_id)) datos.solsDe.set(x.lead_id, []); datos.solsDe.get(x.lead_id).push(x); }
  for (const x of datos.leads) x._sig = siguiente(x);
}
const enPeriodo = (d, p) => p === "todo" || (d && diasDesde(d) <= Number(p));

/* ───────── Vistas ───────── */
const pintar = () => Intranet.pintar();
function vista(r) {
  if (fallo) return [h("div", { class: "vacio" }, h("b", {}, "No se pudo cargar Comercial"), "Revise su conexión y vuelva a intentar.", h("p", {}, h("button", { class: "btn sec chico", type: "button", onclick: async () => { await cargar(); pintar(); } }, "Reintentar")))];
  const ml = r.match(/^lead=(\d+)$/);
  return (ml ? vLead(Number(ml[1])) : r === "solicitudes" ? vSolicitudes() : vLeads()).flat();
}
// Lo que necesita a Comercial hoy: leads en curso de los últimos 30 días en amarillo o rojo.
function tareas() {
  return datos.leads.filter((l) => (l._sig.e === "rojo" || l._sig.e === "amarillo") && enPeriodo(l.ultimo_mensaje || l.primer_mensaje, "30"))
    .map((l) => ({ k: "leads", e: l._sig.e, titulo: nombreDe(l), accion: l._sig.t, ruta: "lead=" + l.id,
      detalle: [l.servicio, l._sig.d != null && (l._sig.t.startsWith("Seguimiento") ? "cotizada " : l._sig.desdeAviso ? "calificado " : "llegó ") + hace(l._sig.d)].filter(Boolean).join(" · ") }));
}
function buscables() {
  return [...datos.leads.map((l) => ({ g: "Leads", t: nombreDe(l), d: [l.empresa, l.servicio].filter(Boolean).join(" · "), k: [l.celular, l.zona].join(" "), ruta: "lead=" + l.id })),
    ...datos.sols.map((s) => ({ g: "Solicitudes", t: s.cot || s.sol, d: [s.contacto, s.empresa].filter(Boolean).join(" · "), k: [s.sol, s.celular].join(" "), run: () => { ui.buscarSol = s.sol; ui.periodoSol = "todo"; Intranet.ir("solicitudes"); } }))];
}
function selPeriodo(valor, alCambiar) {
  const s = h("select", { "aria-label": "Periodo", onchange: (ev) => alCambiar(ev.target.value) },
    [["30", "Últimos 30 días"], ["90", "Últimos 90 días"], ["todo", "Desde el inicio de Beto"]].map(([v, t]) => h("option", { value: v, selected: v === valor }, t)));
  return s;
}
function buscador(valor, ph, alCambiar) {
  const i = h("input", { type: "search", value: valor, placeholder: ph, "aria-label": ph, oninput: (ev) => { clearTimeout(buscador.t); buscador.t = setTimeout(() => alCambiar(ev.target.value, ev.target), 180); } });
  return i;
}
function refocar(fn) { return (v, el) => { const pos = el.selectionStart; fn(v); const n = document.querySelector('.barra input[type=search]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }; }

function vLeads() {
  const q = norm(ui.buscar);
  const base = datos.leads.filter((l) => enPeriodo(l.ultimo_mensaje || l.primer_mensaje, ui.periodo) && (!q || norm([l.nombre, l.empresa, l.celular, l.servicio, l.zona].join(" ")).includes(q)));
  const grupos = [
    ["curso", "En curso", base.filter((l) => l.estado === "abierto" && l.categoria === "cliente_calificado")],
    ["ganado", "Ganados", base.filter((l) => l.estado === "ganado")],
    ["perdido", "Perdidos", base.filter((l) => l.estado === "perdido")],
    ["otros", "No calificados", base.filter((l) => l.estado === "abierto" && l.categoria !== "cliente_calificado")],
  ];
  const lista = grupos.find((g) => g[0] === ui.filtro)[2].slice().sort((a, b) => (ORDEN_U[a._sig.e] - ORDEN_U[b._sig.e]) || String(b.ultimo_mensaje || b.primer_mensaje).localeCompare(String(a.ultimo_mensaje || a.primer_mensaje)));
  return [
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, "Leads de Beto"), h("p", { class: "sub" }, "Cada conversación de WhatsApp que Beto atendió, con su solicitud y cotización cuando existen."))),
    h("div", { class: "barra" },
      h("div", { class: "filtros", role: "group", "aria-label": "Filtrar por etapa" }, grupos.map(([k, t, g]) => h("button", { type: "button", class: "filtro", "aria-pressed": String(ui.filtro === k), onclick: () => { ui.filtro = k; pintar(); } }, t, h("b", {}, g.length)))),
      h("div", { class: "barra-der" }, buscador(ui.buscar, "Buscar nombre, empresa o celular", refocar((v) => { ui.buscar = v; pintar(); })), selPeriodo(ui.periodo, (v) => { ui.periodo = v; pintar(); }))),
    h("div", { class: "tabla-envoltura" }, lista.length ? h("table", { class: "tabla clic" },
      h("thead", {}, h("tr", {}, ["Contacto", "Servicio", "Llegó", "Solicitud", "Qué sigue", "Enlaces"].map((x) => h("th", {}, x)))),
      h("tbody", {}, lista.map(filaLead)))
      : h("div", { class: "vacio" }, h("b", {}, q ? "Sin resultados" : "Nada en esta etapa"), q ? "Pruebe con otra palabra o amplíe el periodo." : "Amplíe el periodo para ver conversaciones más antiguas.")),
  ];
}
// Un nombre de WhatsApp sin letras ("." o un emoji) no identifica a nadie: mejor el celular.
function nombreDe(l) { return (/\p{L}/u.test(l.nombre || "") && l.nombre) || (l.celular ? `Celular ${l.celular.slice(0, 3)} ${l.celular.slice(3, 6)} ${l.celular.slice(6)}` : "Sin nombre"); }
function filaLead(l) {
  const ss = datos.solsDe.get(l.id) || [], s = ss[0], sig = l._sig;
  const ir = () => { location.hash = "lead=" + l.id; };
  return h("tr", { onclick: ir },
    h("td", {}, h("a", { href: "#lead=" + l.id, class: "nombre", onclick: (ev) => ev.stopPropagation() }, nombreDe(l)), h("small", {}, l.empresa || s?.empresa || "")),
    h("td", {}, l.servicio || "—", h("small", {}, l.zona || "")),
    h("td", { class: "h" }, fDia(l.primer_mensaje), h("small", {}, hace(diasDesde(l.primer_mensaje)))),
    h("td", { class: "h" }, s ? [s.cot || s.sol, h("small", {}, ss.length > 1 ? `${ss.length} solicitudes` : pesos(s.total))] : h("span", { class: "tenue" }, "—")),
    h("td", {}, chip(sig.e, sig.t), sig.d != null && sig.e !== "abierta" && h("small", {}, sig.t.startsWith("Seguimiento") ? `cotizada ${hace(sig.d)}` : `${sig.desdeAviso ? "calificado" : "llegó"} ${hace(sig.d)}`)),
    h("td", { class: "enlaces-fila" }, enlace(urlWhatsapp(l), "WhatsApp", "enlace chico"), enlace(l.link_solicitud, "Formulario", "enlace chico")));
}
// WhatsApp: el enlace de Beto (abre el chat con los datos del cliente, como en la bitácora); si no hay, el número.
const urlWhatsapp = (l) => (l.link_whatsapp && /\/l\/[A-Za-z0-9]+\/c$/.test(l.link_whatsapp) ? l.link_whatsapp : null)
  || l.link_whatsapp || (l.celular ? `https://wa.me/57${l.celular}` : null);

function vLead(id) {
  const l = datos.leads.find((x) => x.id === id);
  if (!l) return [h("p", { class: "miga" }, h("a", { href: "#leads" }, "‹ Leads de Beto")), h("div", { class: "vacio" }, h("b", {}, "Ese lead no existe"), "Puede que se haya unido con otro. Vuelva a la lista.")];
  const ss = datos.solsDe.get(l.id) || [], sig = l._sig;
  const acciones = h("div", { class: "trabajo" });
  const marcar = async (estado, motivo, btn) => {
    btn.disabled = true;
    const { error } = await sb.rpc("marcar_lead", { p_lead: l.id, p_estado: estado, p_motivo: motivo || null });
    btn.disabled = false;
    if (error) return toast(errorTexto(error), "error");
    toast(estado === "ganado" ? "Marcado como ganado." : estado === "perdido" ? "Marcado como perdido." : "Lead reabierto.");
    await cargar(); pintar();
  };
  if (l.estado === "abierto") {
    const motivo = h("select", { "aria-label": "Motivo de la pérdida" }, h("option", { value: "" }, "Motivo de la pérdida"), PERDIDAS.map((m) => h("option", { value: m }, m)));
    acciones.append(
      h("p", { class: "detalle" }, sig.t === "Pedir la solicitud" ? "Beto lo atendió, pero todavía no llegó la solicitud con los datos del lugar." : sig.t.startsWith("Seguimiento") ? "Ya tiene cotización. Cuando el cliente responda, márquelo." : "Revise la conversación y decida."),
      h("div", { class: "fila" },
        h("button", { class: "btn chico", type: "button", onclick: (ev) => marcar("ganado", null, ev.currentTarget) }, "El cliente aceptó"),
        h("span", { class: "perder" }, motivo, h("button", { class: "btn peligro chico", type: "button", onclick: (ev) => { if (!motivo.value) { toast("Elija el motivo de la pérdida.", "error"); motivo.focus(); return; } marcar("perdido", motivo.value, ev.currentTarget); } }, "Se perdió"))));
  } else {
    acciones.append(h("p", { class: "nota" + (l.estado === "ganado" ? " ok" : " mal") }, l.estado === "ganado" ? `Ganado el ${fDia(l.estado_at)}.` : `Perdido el ${fDia(l.estado_at)}: ${l.motivo_perdida}.`),
      h("div", { class: "fila" }, h("button", { class: "btn sec chico", type: "button", onclick: (ev) => marcar("abierto", null, ev.currentTarget) }, "Reabrir")));
  }
  const conDatos = l.link_whatsapp && /\/l\/[A-Za-z0-9]+\/c$/.test(l.link_whatsapp);
  const enlaces = [enlace(urlWhatsapp(l), conDatos ? "Hablar por WhatsApp" : "Abrir WhatsApp", "btn chico"),
    enlace(l.link_solicitud, "Formulario prellenado", "btn sec chico"),
    // Siempre visible: inactivo hasta que el cliente mande fotos o videos y Beto los guarde en su carpeta de Drive.
    enlace(l.link_archivos, "Archivos del cliente", "btn sec chico")
      || h("button", { class: "btn sec chico", type: "button", disabled: true, title: "El cliente todavía no ha enviado fotos ni videos" }, "Archivos del cliente")].filter(Boolean);
  const sinEnlaces = !enlaces.some((e) => e.tagName === "A") ? h("p", { class: "detalle" }, "Esta conversación no dejó enlaces: escribió sin número y antes de que Beto generara el formulario.") : null;
  const historial = h("ol", { class: "historial" }, h("li", {}, h("span", { class: "tenue" }, "Cargando…")));
  sb.from("lead_eventos").select("tipo,detalle,at").eq("lead_id", l.id).order("at", { ascending: false }).then(({ data, error }) => {
    if (error) { historial.replaceChildren(h("li", {}, "No se pudo cargar el historial.")); return; }
    const filas = (data || []).map((e) => h("li", {}, h("b", {}, textoEvento(e)), h("small", {}, fDiaHora(e.at))));
    filas.push(h("li", {}, h("b", {}, "Primer mensaje a Beto"), h("small", {}, fDiaHora(l.primer_mensaje))));
    historial.replaceChildren(...filas);
  });
  const dato = (k, v) => v ? h("div", {}, h("dt", {}, k), h("dd", {}, v)) : null;
  return [
    h("p", { class: "miga" }, h("a", { href: "#leads" }, "‹ Leads de Beto")),
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, nombreDe(l)), h("p", { class: "sub" }, [l.empresa, l.servicio].filter(Boolean).join(" · ") || "Sin servicio registrado")), chip(sig.e, sig.t)),
    h("div", { class: "fila enlaces-cab" }, enlaces, sinEnlaces),
    h("div", { class: "ficha" },
      h("div", {},
        h("section", { class: "panel" }, h("h2", {}, "Qué sigue"), acciones),
        h("section", { class: "panel" }, h("h2", {}, ss.length ? (ss.length === 1 ? "Solicitud y cotización" : `${ss.length} solicitudes`) : "Solicitud"),
          ss.length ? ss.map((s) => h("dl", { class: "sol" },
            dato("Solicitud", s.sol), dato("Cotización", s.cot), dato("Recibida", fDiaHora(s.recibida)), dato("Cotizada", s.cot_creada && fDiaHora(s.cot_creada)),
            dato("Contacto", s.contacto), dato("Empresa", s.empresa), dato("Ciudad", s.ciudad), dato("Servicio", s.tipo_servicio), dato("Dirección", s.direccion),
            dato("Visita técnica", s.requiere_visita == null ? null : s.requiere_visita ? "Sí" : "No"), dato("Inicio tentativo", s.inicio_tentativo && fDia(s.inicio_tentativo + "T12:00:00-05:00")),
            dato("Personal", s.empleados && `${s.empleados} ${s.empleados === 1 ? "persona" : "personas"}${s.dias ? ` · ${s.dias} ${s.dias === 1 ? "día" : "días"}` : ""}`), dato("Total", s.total != null && pesos(s.total))))
            : [h("p", { class: "detalle" }, "Todavía no hay una solicitud con este celular en 00 Cotizaciones."),
               l.link_solicitud && h("p", { class: "detalle" }, `Use "Formulario prellenado" arriba: abre el formulario con lo que el cliente le contó a Beto.`)]),
        h("section", { class: "panel" }, h("h2", {}, "Historial"), historial)),
      h("aside", { class: "lado" }, h("h2", {}, "Lo que registró Beto"),
        h("dl", {}, dato("Clasificación", CATEGORIAS[l.categoria] || l.categoria), dato("Celular", l.celular), dato("Servicio", l.servicio), dato("Zona", l.zona), dato("Tamaño", l.magnitud),
          dato("Primer mensaje", fDiaHora(l.primer_mensaje)), dato("Último mensaje", fDiaHora(l.ultimo_mensaje)), dato("Aviso al asesor", l.aviso_at && fDiaHora(l.aviso_at)), dato("Código del lead", l.codigo_beto),
          dato("Último texto", l.ultimo_texto)),
      )),
  ];
}
function textoEvento(e) {
  const d = e.detalle || {};
  if (e.tipo === "estado") return d.despues === "ganado" ? "Marcado como ganado" : d.despues === "perdido" ? `Marcado como perdido (${d.motivo || "sin motivo"})` : "Reabierto";
  return e.tipo;
}

function vSolicitudes() {
  const q = norm(ui.buscarSol);
  const lista = datos.sols.filter((s) => enPeriodo(s.recibida, ui.periodoSol) && (!q || norm([s.sol, s.cot, s.contacto, s.empresa, s.ciudad, s.celular].join(" ")).includes(q)));
  const total = lista.reduce((a, s) => a + (Number(s.total) || 0), 0), deBeto = lista.filter((s) => s.lead_id).length;
  return [
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, "Solicitudes"), h("p", { class: "sub" }, "Las que llegan por el formulario de 00 Cotizaciones. Se unen al lead de Beto por el celular."))),
    h("div", { class: "barra" },
      h("p", { class: "resumen" }, h("b", {}, lista.length), lista.length === 1 ? " solicitud · " : " solicitudes · ", h("b", {}, pesos(total)), " cotizados · ", h("b", {}, deBeto), " vienen de Beto"),
      h("div", { class: "barra-der" }, buscador(ui.buscarSol, "Buscar SOL, COT, contacto o empresa", refocar((v) => { ui.buscarSol = v; pintar(); })), selPeriodo(ui.periodoSol, (v) => { ui.periodoSol = v; pintar(); }))),
    h("div", { class: "tabla-envoltura" }, lista.length ? h("table", { class: "tabla" },
      h("thead", {}, h("tr", {}, ["Cotización", "Recibida", "Contacto", "Servicio", h("span", { class: "num" }, "Total"), "Lead de Beto"].map((x) => h("th", x.nodeType ? { class: "num" } : {}, x)))),
      h("tbody", {}, lista.map((s) => h("tr", {},
        h("td", { class: "h" }, s.cot || "Sin cotización", h("small", {}, s.sol)),
        h("td", { class: "h" }, fDia(s.recibida), h("small", {}, hace(diasDesde(s.recibida)))),
        h("td", {}, s.contacto || "—", h("small", {}, s.empresa || "")),
        h("td", {}, s.tipo_servicio || "—", h("small", {}, s.ciudad || "")),
        h("td", { class: "num h" }, pesos(s.total)),
        h("td", {}, s.lead_id ? h("a", { href: "#lead=" + s.lead_id }, "Ver lead") : h("span", { class: "tenue" }, "No"))))))
      : h("div", { class: "vacio" }, h("b", {}, "Sin solicitudes"), q ? "Pruebe con otra palabra o amplíe el periodo." : "Amplíe el periodo.")),
  ];
}

return { cargar, vista, tareas, buscables, fallo: () => fallo };
})();

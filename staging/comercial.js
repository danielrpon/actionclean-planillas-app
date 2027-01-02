/* Intranet · Action Clean · Comercial
   Lee los leads que Beto registra y las solicitudes del formulario de cotización.
   Solo lectura por RLS (puede_comercial); la única escritura es marcar_lead(), que deja rastro en lead_eventos. */
"use strict";

const Comercial = (() => {
const DIA = 86400000;
const PERDIDAS = ["Precio", "Eligió otro proveedor", "No respondió", "Fuera de la zona", "Servicio que no prestamos", "Otro"];
const CATEGORIAS = { cliente_calificado: "Cliente calificado", en_progreso: "Conversación sin terminar", fuera_cobertura: "Fuera de cobertura", servicio_no_prestado: "Servicio que no prestamos", proveedor: "Proveedor", otro: "Otro" };
const datos = { leads: [], sols: [], solsDe: new Map() };
const ui = { filtro: "curso", periodo: "30", buscar: "", buscarSol: "", periodoSol: "30", filtroSol: "", aparte: "", sig: "", orden: [], ordenLead: null, ordenSol: null };
recuperarFiltros("comercial", ui);

const fmt = (o) => new Intl.DateTimeFormat("es-CO", { timeZone: TZ, ...o });
const fDia = (d) => d ? fmt({ day: "numeric", month: "short" }).format(new Date(d)) : "—";
const fDiaHora = (d) => d ? fmt({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d)).replace(/\s(?=[apm]\.)/g, "\u00a0") : "—";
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

/* ───────── Qué sigue y su urgencia (días calendario) ─────────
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
    traerTodo(() => sb.from("leads").select("*").order("primer_mensaje", { ascending: false }).order("id")),
    traerTodo(() => sb.from("solicitudes").select("*").order("recibida", { ascending: false }).order("sol")),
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
  if (fallo) return [falloCarga("los leads ni las solicitudes", async () => { await cargar(); pintar(); })];
  recordarFiltros("comercial", ui, ["filtro", "periodo", "periodoSol", "filtroSol", "aparte", "sig"]);
  const ml = r.match(/^lead=(\d+)$/);
  return (ml ? vLead(Number(ml[1])) : r === "solicitudes" ? vSolicitudes() : vLeads()).flat();
}
// Lo que necesita a Comercial hoy: leads en curso de los últimos 30 días en amarillo o rojo.
function tareas() {
  return datos.leads.filter((l) => (l._sig.e === "rojo" || l._sig.e === "amarillo") && enPeriodo(l.ultimo_mensaje || l.primer_mensaje, "30"))
    .map((l) => ({ k: "leads", e: l._sig.e, titulo: nombreDe(l), accion: l._sig.t, ruta: "lead=" + l.id, filtrar: () => { Object.assign(ui, { filtro: "curso", periodo: "30", buscar: "", sig: l._sig.t, ordenLead: null }); },
      detalle: [l.servicio, l._sig.d != null && (l._sig.t.startsWith("Seguimiento") ? "cotizada " : l._sig.desdeAviso ? "calificado " : "llegó ") + hace(l._sig.d)].filter(Boolean).join(" · ") }));
}
// Solicitudes sin cotización que no se ven en ninguna tarea de Leads: las directas, las de leads que Beto no calificó y las segundas.
const leadDe = (s) => s.lead_id && datos.leads.find((l) => l.id === s.lead_id);
// Sin cotización y por atender: en un lead ya cerrado solo cuentan las que llegaron después de cerrarlo.
const sinCotizar = (l) => (datos.solsDe.get(l.id) || []).filter((s) => !s.cot && (l.estado === "abierto" || Date.parse(s.recibida) > Date.parse(l.estado_at)));
const aparte = (s) => { const l = leadDe(s); return !s.cot && (!l || (sinCotizar(l).includes(s) && !(l._sig.t === "Enviar la cotización" && enPeriodo(l.ultimo_mensaje || l.primer_mensaje, "30")))); };
// Informa, no suma a los pendientes: falta confirmar que «sin cotización registrada» sea siempre «sin cotizar».
function nota() {
  const n = fallo ? 0 : datos.sols.filter((s) => enPeriodo(s.recibida, "30") && aparte(s)).length; if (!n) return null;
  return h("p", { class: "nota-area" }, h("span", {}, n === 1 ? "1 solicitud de los últimos 30 días no tiene cotización registrada y no está en sus pendientes. " : `${n} solicitudes de los últimos 30 días no tienen cotización registrada y no están en sus pendientes. `),
    h("button", { type: "button", class: "enlace", onclick: () => { Object.assign(ui, { buscarSol: "", periodoSol: "30", filtroSol: "sin", aparte: "si", ordenSol: null }); Intranet.ir("solicitudes"); } }, n === 1 ? "Verla" : "Ver cuáles"));
}
function buscables() {
  return [...datos.leads.map((l) => ({ g: "Leads", t: nombreDe(l), d: [l.empresa, l.servicio].filter(Boolean).join(" · "), k: [l.celular, l.zona].join(" "), ruta: "lead=" + l.id })),
    ...datos.sols.map((s) => ({ g: "Solicitudes", t: s.cot || s.sol, d: [s.contacto, s.empresa].filter(Boolean).join(" · "), k: [s.sol, s.celular].join(" "), run: () => { Object.assign(ui, { buscarSol: s.sol, periodoSol: "todo", filtroSol: "", aparte: "" }); Intranet.ir("solicitudes"); abrirSol(s); } }))];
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

const GRUPOS = [["curso", "En curso"], ["ganado", "Ganados"], ["perdido", "Perdidos"], ["otros", "No calificados"]];
const grupoDe = (l) => l.estado !== "abierto" ? l.estado : l.categoria === "cliente_calificado" ? "curso" : "otros";
const atiende = (l) => l._sig.e === "rojo" || l._sig.e === "amarillo";
const coincide = (l, q) => buscaEn(q)([l.nombre, l.empresa, l.celular, l.servicio, l.zona].join(" "));
const porUrgencia = (a, b) => (ORDEN_U[a._sig.e] - ORDEN_U[b._sig.e]) || String(b.ultimo_mensaje || b.primer_mensaje).localeCompare(String(a.ultimo_mensaje || a.primer_mensaje));
function filtrar() {
  const q = ui.buscar.trim(), base = datos.leads.filter((l) => enPeriodo(l.ultimo_mensaje || l.primer_mensaje, ui.periodo) && coincide(l, q));
  const lista = base.filter((l) => grupoDe(l) === ui.filtro && (!ui.sig || (l._sig.t === ui.sig && atiende(l)))).sort(porUrgencia);
  return { q, base, lista: ordenar(lista, ui.ordenLead, (l, k) => l[k]) };
}
function vLeads() {
  if (ui.sig && !datos.leads.some((l) => l._sig.t === ui.sig && atiende(l))) ui.sig = "";   // ya se atendieron todos
  const { q, base, lista } = filtrar(), cuantos = (k) => base.filter((l) => grupoDe(l) === k).length;
  ui.orden = lista.map((l) => l.id);
  const cuerpo = h("tbody"), mas = porTandas(cuerpo, lista, filaLead, ["leads", ui.filtro, ui.periodo, ui.sig, q].join("|"));
  const otro = GRUPOS.find(([k]) => k !== ui.filtro && cuantos(k));
  // Antes de ofrecer «ver desde el inicio» se cuenta: el enlace nunca lleva a otra pantalla vacía.
  const viejos = lista.length || otro || ui.periodo === "todo" ? [] : datos.leads.filter((l) => coincide(l, q));
  const verViejos = () => { ui.periodo = "todo"; ui.sig = ""; if (!viejos.some((l) => grupoDe(l) === ui.filtro)) ui.filtro = grupoDe(viejos[0]); pintar(); };
  return [
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, "Leads de Beto"), h("p", { class: "sub" }, "Cada conversación de WhatsApp que Beto atendió, con su solicitud y cotización cuando existen."))),
    h("div", { class: "barra" },
      filtrosDe("Filtrar por etapa", GRUPOS.map(([k, t]) => [k, t, cuantos(k)]), ui.filtro, (k) => { ui.filtro = k; ui.sig = ""; pintar(); }),
      h("div", { class: "barra-der" }, buscador(ui.buscar, "Nombre, empresa o celular", refocar((v) => { ui.buscar = v; pintar(); })), selPeriodo(ui.periodo, (v) => { ui.periodo = v; pintar(); }))),
    ui.sig && h("p", { class: "solo" }, h("span", {}, "Solo ", h("b", {}, ui.sig.toLowerCase()), `: ${lista.length}`), h("button", { type: "button", class: "enlace chico", onclick: () => { ui.sig = ""; pintar(); } }, "Ver todos")),
    h("div", { class: "tabla-envoltura" }, lista.length ? h("table", { class: "tabla clic" },
      h("thead", {}, h("tr", {}, h("th", {}, "Contacto"), h("th", {}, "Servicio"), thOrden("Llegó", "primer_mensaje", ui.ordenLead, (o) => { ui.ordenLead = o; pintar(); }), h("th", {}, "Solicitud"), h("th", {}, "Qué sigue"), h("th", {}, "Enlaces"))),
      cuerpo)
      : h("div", { class: "vacio" }, h("b", {}, q ? "Sin resultados" : `Nada en "${GRUPOS.find(([k]) => k === ui.filtro)[1]}"`),
        otro ? [`Hay ${cuantos(otro[0])} en "${otro[1]}". `, h("button", { type: "button", class: "enlace", onclick: () => { ui.filtro = otro[0]; ui.sig = ""; pintar(); } }, "Verlos")]
          : viejos.length ? [`Hay ${viejos.length} de antes de este periodo. `, h("button", { type: "button", class: "enlace", onclick: verViejos }, "Ver desde el inicio")] : q ? "Pruebe con otra palabra." : "Cuando Beto atienda a alguien, aparece aquí.")), mas,
  ];
}
// Ya no depende de Comercial: quién sigue, en el orden de la lista que estaba viendo.
function siguienteDe(id) {
  const o = ui.orden, i = o.indexOf(id), x = [...o.slice(i + 1), ...o.slice(0, Math.max(i, 0))].map((k) => datos.leads.find((l) => l.id === k)).find((l) => l && atiende(l))
    || datos.leads.filter((l) => l.id !== id && atiende(l) && enPeriodo(l.ultimo_mensaje || l.primer_mensaje, "30")).sort(porUrgencia)[0];
  return x ? franjaSiguiente("Por ahora no depende de usted.", nombreDe(x), x._sig.t, "lead=" + x.id) : null;
}
// Si se llega a la ficha sin pasar por la lista, se arma la lista a la que pertenece: así hay vecinas y el regreso tiene sentido.
function ubicar(l) {
  if (ui.orden.includes(l.id)) return;
  ui.orden = filtrar().lista.map((x) => x.id); if (ui.orden.includes(l.id)) return;   // al recargar se respeta el filtro que estaba puesto
  Object.assign(ui, { filtro: grupoDe(l), buscar: "", sig: "", ordenLead: null }); if (!enPeriodo(l.ultimo_mensaje || l.primer_mensaje, ui.periodo)) ui.periodo = "todo";
  ui.orden = filtrar().lista.map((x) => x.id);
}
// Un nombre de WhatsApp sin letras ("." o un emoji) no identifica a nadie: mejor el celular.
function nombreDe(l) { return (/\p{L}/u.test(l.nombre || "") && l.nombre) || (l.celular ? `Celular ${l.celular.slice(0, 3)} ${l.celular.slice(3, 6)} ${l.celular.slice(6)}` : "Sin nombre"); }
function filaLead(l) {
  const ss = datos.solsDe.get(l.id) || [], s = ss[0], sig = l._sig;
  const ir = () => { location.hash = "lead=" + l.id; };
  return h("tr", { onclick: ir, dataset: { id: l.id } },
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

const dato = (k, v) => v ? h("div", {}, h("dt", {}, k), h("dd", {}, v)) : null;
const datosSol = (s) => h("dl", { class: "sol" },
  dato("Solicitud", s.sol), dato("Cotización", s.cot), dato("Recibida", fDiaHora(s.recibida)), dato("Cotizada", s.cot_creada && fDiaHora(s.cot_creada)),
  dato("Contacto", s.contacto), dato("Empresa", s.empresa), dato("Ciudad", s.ciudad), dato("Servicio", s.tipo_servicio), dato("Dirección", s.direccion),
  dato("Visita técnica", s.requiere_visita == null ? null : s.requiere_visita ? "Sí" : "No"), dato("Inicio tentativo", s.inicio_tentativo && fDia(s.inicio_tentativo + "T12:00:00-05:00")),
  dato("Personal", s.empleados && `${s.empleados} ${s.empleados === 1 ? "persona" : "personas"}${s.dias ? ` · ${s.dias} ${s.dias === 1 ? "día" : "días"}` : ""}`), dato("Total", s.total != null && pesos(s.total)));
function vLead(id) {
  const l = datos.leads.find((x) => x.id === id);
  if (!l) return [migaFicha("leads", "Leads de Beto", "lead", [], id), h("div", { class: "vacio" }, h("b", {}, "Ese lead no existe"), "Puede que se haya unido con otro. Vuelva a la lista.")];
  ubicar(l);
  const ss = datos.solsDe.get(l.id) || [], sig = l._sig;
  const acciones = h("div", { class: "trabajo" }), conDatos = l.link_whatsapp && /\/l\/[A-Za-z0-9]+\/c$/.test(l.link_whatsapp), TEXTO_WA = conDatos ? "Hablar por WhatsApp" : "Abrir WhatsApp";
  const marcar = async (estado, motivo, btn) => {
    btn.disabled = true;
    const { error } = await sb.rpc("marcar_lead", { p_lead: l.id, p_estado: estado, p_motivo: motivo || null });
    btn.disabled = false;
    if (error) return toast(errorTexto(error), "error");
    await cargar(); pintar();
    toast(estado === "ganado" ? "Marcado como ganado." : estado === "perdido" ? "Marcado como perdido." : "Lead reabierto.", "", estado !== "abierto" && { t: "Deshacer", run: () => marcar("abierto", null, btn) });
  };
  if (l.estado === "abierto") {
    const motivo = h("select", { "aria-label": "Motivo de la pérdida" }, h("option", { value: "" }, "Motivo de la pérdida"), PERDIDAS.map((m) => h("option", { value: m }, m)));
    const B = (t, clase, on) => h("button", { class: "btn chico " + clase, type: "button", onclick: on }, t);
    // El motivo solo aparece al tocar «Se perdió»: así no compite con lo que sigue.
    const abre = B("Se perdió", "peligro", () => { abre.hidden = true; zona.hidden = false; motivo.focus(); }), zona = h("span", { class: "perder", hidden: true }, motivo, B("Cancelar", "sec", () => { zona.hidden = true; abre.hidden = false; abre.focus(); }),
      B("Marcar como perdido", "peligro", (ev) => { if (!motivo.value) { toast("Elija el motivo de la pérdida.", "error"); motivo.focus(); return; } marcar("perdido", motivo.value, ev.currentTarget); }));
    const s0 = ss.find((s) => !s.cot), cotizada = ss.filter((s) => s.cot).sort((a, b) => String(b.cot_creada || b.recibida).localeCompare(String(a.cot_creada || a.recibida)))[0];
    acciones.append(
      h("p", { class: "detalle" }, sig.t === "Pedir la solicitud" ? "Beto lo atendió, pero todavía no llegó la solicitud con los datos del lugar."
        : sig.t === "Enviar la cotización" && s0 ? `Llegó la solicitud ${s0.sol} el ${fDia(s0.recibida)}. No tiene cotización registrada.`
        : cotizada && sig.t.startsWith("Seguimiento") ? `Cotización ${cotizada.cot}${cotizada.total != null ? ` por ${pesos(cotizada.total)}` : ""}, de ${hace(sig.d)}. Cuando el cliente responda, márquelo.` : "Revise la conversación y decida."),
      l.ultimo_texto && h("blockquote", { class: "ultimo" }, h("small", {}, `Último texto que registró Beto · ${fDiaHora(l.ultimo_mensaje || l.primer_mensaje)}`), l.ultimo_texto),
      h("div", { class: "fila" }, enlace(urlWhatsapp(l), TEXTO_WA, "btn chico"), B("El cliente aceptó", "sec", (ev) => marcar("ganado", null, ev.currentTarget)), h("span", { class: "cierre" }, abre, zona)));
  } else {
    acciones.append(h("p", { class: "nota" + (l.estado === "ganado" ? " ok" : " mal") }, l.estado === "ganado" ? `Ganado el ${fDia(l.estado_at)}.` : `Perdido el ${fDia(l.estado_at)}: ${l.motivo_perdida}.`),
      h("div", { class: "fila" }, h("button", { class: "btn sec chico", type: "button", onclick: (ev) => marcar("abierto", null, ev.currentTarget) }, "Reabrir")));
  }
  // Con el lead abierto, WhatsApp va en «Qué sigue»: un solo botón principal por pantalla.
  const enlaces = [l.estado !== "abierto" && enlace(urlWhatsapp(l), TEXTO_WA),
    enlace(l.link_solicitud, "Formulario prellenado", "btn sec chico"),
    // Siempre visible: inactivo hasta que el cliente mande fotos o videos y Beto los guarde en su carpeta de Drive.
    enlace(l.link_archivos, "Archivos del cliente", "btn sec chico")
      || h("button", { class: "btn sec chico", type: "button", disabled: true, title: "El cliente todavía no ha enviado fotos ni videos" }, "Archivos del cliente")].filter(Boolean);
  const sinEnlaces = !urlWhatsapp(l) && !enlaces.some((e) => e.tagName === "A") ? h("p", { class: "detalle" }, "Esta conversación no dejó enlaces: escribió sin número y antes de que Beto generara el formulario.") : null;
  const leer = async () => {
    const { data, error } = await sb.from("lead_eventos").select("tipo,detalle,at").eq("lead_id", l.id).order("at", { ascending: false }); if (error) throw error;
    return [...data.map((e) => ({ t: textoEvento(e), en: fDiaHora(e.at) })), { t: "Primer mensaje a Beto", en: fDiaHora(l.primer_mensaje) }];
  };
  const otras = sig.t === "Enviar la cotización" ? [] : sinCotizar(l);
  if (otras.length) acciones.firstChild.after(h("p", { class: "nota rev" }, otras.length === 1 ? `La solicitud ${otras[0].sol}, del ${fDia(otras[0].recibida)}, no tiene cotización registrada.` : `${otras.length} solicitudes no tienen cotización registrada: ${otras.map((s) => s.sol).join(", ")}.`));
  return [
    migaFicha("leads", `Leads de Beto · ${ui.sig || GRUPOS.find(([k]) => k === ui.filtro)[1]}`, "lead", ui.orden, l.id),
    cabeceraPersona(nombreDe(l), [l.empresa, l.servicio].filter(Boolean).join(" · ") || "Sin servicio registrado", chip(sig.e, sig.t), [l.celular && copiable(l.celular, "el celular", "Cel."), l.zona && h("span", {}, l.zona)], [...enlaces, sinEnlaces]),
    h("div", { class: "ficha" },
      h("div", {},
        h("section", { class: "panel" }, h("h2", {}, "Qué sigue"), acciones), (l.estado !== "abierto" || sig.e === "abierta") && !sinCotizar(l).length && siguienteDe(l.id),
        h("section", { class: "panel" }, h("h2", {}, ss.length ? (ss.length === 1 ? "Solicitud y cotización" : `${ss.length} solicitudes`) : "Solicitud"),
          ss.length ? ss.map(datosSol)
            : [h("p", { class: "detalle" }, "Todavía no ha llegado una solicitud con este celular."),
               l.link_solicitud && h("p", { class: "detalle" }, `Use "Formulario prellenado" arriba: abre el formulario con lo que el cliente le contó a Beto.`)]),
      ),
      h("aside", { class: "lado" }, actividad("lead" + l.id, leer), h("section", { class: "tarjeta" }, h("h2", {}, "Lo que registró Beto"),
        h("dl", { class: "corta" }, dato("Clasificación", CATEGORIAS[l.categoria] || l.categoria), dato("Servicio", l.servicio), dato("Zona", l.zona), dato("Tamaño", l.magnitud),
          dato("Primer mensaje", fDiaHora(l.primer_mensaje)), dato("Último mensaje", fDiaHora(l.ultimo_mensaje)), dato("Aviso al asesor", l.aviso_at && fDiaHora(l.aviso_at)), dato("Código del lead", l.codigo_beto),
          l.estado !== "abierto" && dato("Último texto", l.ultimo_texto))))),
  ];
}
function textoEvento(e) {
  const d = e.detalle || {};
  if (e.tipo === "estado") return d.despues === "ganado" ? "Marcado como ganado" : d.despues === "perdido" ? `Marcado como perdido (${d.motivo || "sin motivo"})` : "Reabierto";
  return e.tipo;
}

// Todo lo de una solicitud al costado, sin perder la lista. Es solo lectura.
function abrirSol(s) {
  const f = document.getElementById("sol-panel"), l = leadDe(s), cel = String(s.celular || "").replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, ""), wa = /^3\d{9}$/.test(cel) ? `https://wa.me/57${cel}` : null;
  f.replaceChildren(h("h2", {}, s.contacto || s.empresa || s.sol),
    h("div", { class: "fila persona-acc" }, enlace(wa, "Abrir WhatsApp", "btn chico"), cel && h("button", { type: "button", class: "btn sec chico", onclick: () => copiarTexto(cel, "Celular copiado.") }, "Copiar celular"), l && h("a", { class: "btn sec chico", href: "#lead=" + l.id }, "Ver lead")),
    h("dl", { class: "sol" }, dato("Celular", s.celular)), datosSol(s), !wa && h("p", { class: "detalle" }, "No dejó un celular que sirva para WhatsApp."), !s.cot && h("p", { class: "detalle" }, "No tiene cotización registrada."), Programacion.piePanel());
  Programacion.abrirPanel(f);
}
function vSolicitudes() {
  const q = ui.buscarSol.trim(), es = buscaEn(q);
  const todas = datos.sols.filter((s) => es([s.sol, s.cot, s.contacto, s.empresa, s.ciudad, s.celular].join(" "))), base = todas.filter((s) => enPeriodo(s.recibida, ui.periodoSol));
  const G = [["", "Todas", () => true], ["sin", "Sin cotización registrada", (s) => !s.cot], ["con", "Cotizadas", (s) => !!s.cot]].map(([k, t, f]) => [k, t, base.filter(f)]);
  const lista = G.find(([k]) => k === ui.filtroSol)[2].filter((s) => !ui.aparte || aparte(s));
  const cuerpo = h("tbody"), mas = porTandas(cuerpo, ordenar(lista, ui.ordenSol, (s, k) => k === "total" ? s.total == null ? null : Number(s.total) : s[k]), (s) => h("tr", { onclick: (ev) => { if (!ev.target.closest("a,button") && !getSelection().toString()) abrirSol(s); } },
    h("td", { class: "h" }, h("button", { type: "button", class: "nombre", onclick: () => abrirSol(s) }, s.cot || "Sin cotización"), h("small", {}, s.sol)),
    h("td", { class: "h" }, fDia(s.recibida), h("small", {}, hace(diasDesde(s.recibida)))),
    h("td", {}, s.contacto || "—", h("small", {}, s.empresa || "")),
    h("td", {}, s.tipo_servicio || "—", h("small", {}, s.ciudad || "")),
    h("td", { class: "num h" + (s.total == null ? " nada" : "") }, pesos(s.total)),
    h("td", { class: s.lead_id ? null : "nada" }, s.lead_id ? h("a", { href: "#lead=" + s.lead_id }, "Ver lead") : h("span", { class: "tenue" }, "No"))), ["sol", ui.periodoSol, ui.filtroSol, ui.aparte, q].join("|"));
  const conCot = lista.filter((s) => s.cot), total = conCot.reduce((a, s) => a + (Number(s.total) || 0), 0), sin = lista.length - conCot.length, deBeto = lista.filter((s) => s.lead_id).length;
  return [
    h("header", { class: "cab" }, h("div", {}, h("h1", {}, "Solicitudes"), h("p", { class: "sub" }, "Las que llegan por el formulario de cotización. Se unen al lead de Beto por el celular."))),
    h("div", { class: "barra" },
      filtrosDe("Filtrar solicitudes", G.map(([k, t, l]) => [k, t, l.length]), ui.filtroSol, (k) => { ui.filtroSol = k; ui.aparte = ""; pintar(); }),
      h("div", { class: "barra-der" }, buscador(ui.buscarSol, "SOL, COT, contacto o celular", refocar((v) => { ui.buscarSol = v; pintar(); })), selPeriodo(ui.periodoSol, (v) => { ui.periodoSol = v; pintar(); }))),
    ui.aparte && h("p", { class: "solo" }, h("span", {}, "Solo ", h("b", {}, "las que no están en sus pendientes"), `: ${lista.length}`), h("button", { type: "button", class: "enlace chico", onclick: () => { ui.aparte = ""; pintar(); } }, "Ver todas")),
      h("p", { class: "resumen" }, h("b", {}, lista.length), lista.length === 1 ? " solicitud · " : " solicitudes · ", h("b", {}, pesos(total)), " cotizados · ", sin > 0 && [h("b", {}, sin), " sin cotización registrada · "], h("b", {}, deBeto), deBeto === 1 ? " viene de Beto" : " vienen de Beto"),
    h("div", { class: "tabla-envoltura" }, lista.length ? h("table", { class: "tabla clic sols" },
      h("thead", {}, h("tr", {}, h("th", {}, "Cotización"), thOrden("Recibida", "recibida", ui.ordenSol, (o) => { ui.ordenSol = o; pintar(); }), h("th", {}, "Contacto"), h("th", {}, "Servicio"), thOrden("Total", "total", ui.ordenSol, (o) => { ui.ordenSol = o; pintar(); }, "num"), h("th", {}, "Lead de Beto"))),
      cuerpo)
      : h("div", { class: "vacio" }, h("b", {}, "Sin solicitudes"), base.length ? "Elija otro filtro." : todas.length ? [`${todas.length === 1 ? "Hay 1" : `Hay ${todas.length}`} de antes de este periodo. `, h("button", { type: "button", class: "enlace", onclick: () => { ui.periodoSol = "todo"; pintar(); } }, "Ver desde el inicio")] : q ? "Pruebe con otra palabra." : "Cuando llegue una, aparece aquí.")), mas,
  ];
}

return { cargar, vista, tareas, olvidar: () => { datos.leads = []; datos.sols = []; datos.solsDe = new Map(); }, nota, buscables, general: () => Object.assign(ui, { filtro: "curso", periodo: "30", buscar: "", sig: "", ordenLead: null }), fallo: () => fallo };
})();

/* Intranet · Action Clean · Programación
   Toda escritura sensible va por funciones con motivo (revisar_jornada, asignar_centro, cerrar_jornada, generar_codigo). */
"use strict";

const Programacion = (() => {
const URL_APP = new URL("./", location.href).href;
const datos = { centros: [], clientes: [], empleadas: [], horarios: [], accesos: new Map() };

const fmtHora = (d) => d ? new Intl.DateTimeFormat("es-CO", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d)).replace(/\s/g, "\u00a0") : "—";
const fmtDuracion = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}\u00a0h ${String(m % 60).padStart(2, "0")}\u00a0min`; };
// Distancia en metros entre dos puntos.
function metros(a, b) { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return Math.round(12742000 * Math.asin(Math.sqrt(x))); }
const enM = (n) => new Intl.NumberFormat("es-CO", { useGrouping: "always" }).format(n);
const enlaceMapa = (m, c, texto) => h("a", { href: c && !c.sinCargar && esNum(c.lat) ? `https://www.google.com/maps/dir/${m.lat},${m.lng}/${c.lat},${c.lng}` : `https://www.google.com/maps?q=${m.lat},${m.lng}`, target: "_blank", rel: "noopener noreferrer" }, texto);
const fmtDia = (d) => new Intl.DateTimeFormat("es-CO", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
const hoyISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const horaEfectiva = (m) => m && (m.hora_declarada || m.registrada_en);
const ERRORES = {
  motivo_requerido: "Escriba el motivo.", solo_admin: "Su cuenta no es de administración.",
  hora_invalida: "La hora debe ser después de la entrada y no en el futuro.", jornada_no_abierta: "Esa jornada ya está cerrada.",
  duplicate: "Ya existe un registro con esos datos.",
};
function errorTexto(e) {
  const m = (e && (e.message || e.details)) || "";
  for (const [k, v] of Object.entries(ERRORES)) if (m.includes(k)) return v;
  if (m.includes("cedula_check")) return "La cédula debe tener solo números (5 a 12).";
  if (e?.propio) return m;
  console.warn("Programación:", m);
  return "No se pudo guardar. Intente de nuevo o avise a Administración.";
}
const aviso = (t) => Object.assign(new Error(t), { propio: true });
function estadoChip(e, texto) {
  const t = texto || { verde: "En orden", amarillo: "Para revisar", rojo: "Por resolver", abierta: "Abierta" }[e];
  return h("span", { class: "estado", dataset: { e } }, t);
}
function ocupado(btn, si) { if (btn) { btn.disabled = si; } }
/* Coordenadas desde un enlace de Google Maps o "lat, lng" */
function coordenadasDe(texto) {
  const t = String(texto || "");
  const pats = [/@(-?\d+\.\d+),(-?\d+\.\d+)/, /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&](?:q|ll|query)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/];
  for (const p of pats) {
    const m = t.match(p);
    if (m) { const lat = Number(m[1]), lng = Number(m[2]); if (esNum(lat) && esNum(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }; }
  }
  return null;
}

let falloMaestros = false;
async function cargarMaestros() {
  const [c, cl, e, a, hs] = await Promise.all([
    sb.from("centros").select("id,cliente_id,nombre,direccion,lat,lng,radio_m,activo,coordenadas_confirmadas").order("nombre"),
    sb.from("clientes").select("id,nombre").order("nombre"),
    sb.from("empleadas").select("id,cedula,nombre,perfil,puesto,centro_habitual_id,activa,user_id").order("nombre"),
    sb.rpc("accesos_admin"),
    sb.from("horarios_habituales").select("empleada_id,centro_id,dias,hora_inicio,hora_fin,vigente_desde,vigente_hasta"),
  ]);
  // Si una consulta falla se conserva lo que ya estaba en pantalla.
  for (const [k, r] of [["centros", c], ["clientes", cl], ["empleadas", e], ["horarios", hs]]) if (!r.error) datos[k] = r.data || [];
  falloMaestros = [c, cl, e, a, hs].some((x) => x.error);
  if (!a.error) { datos.accesos = new Map((a.data || []).map((x) => [x.empleada_id, x])); datos.conAccesos = true; }
}
const centroPorId = (id) => datos.centros.find((c) => c.id === id);
// Una marca con centro cuya lista no cargó no es una marca sin centro.
const centroDe = (j) => centroPorId(j.centro_id) || (j.centro_id ? { id: j.centro_id, nombre: "Centro sin cargar", sinCargar: true } : null);
const avisoMaestros = (otra) => h("p", { class: "nota mal aviso-datos" }, "No se pudo actualizar todo. Puede faltar información. ", h("button", { type: "button", class: "enlace", onclick: async (ev) => { ocupado(ev.currentTarget, true); await cargarMaestros(); otra(); } }, "Reintentar"));
const clientePorId = (id) => datos.clientes.find((c) => c.id === id);
const empleadaPorId = (id) => datos.empleadas.find((e) => e.id === id);

document.querySelector("[data-recargar]").addEventListener("click", async (ev) => { const b = ev.currentTarget; ocupado(b, true); await cargarMaestros(); await pintarPendientes(); ocupado(b, false); });
const ui = { pend: "", jor: "", emp: "", centro: "" };
const PINTAR = { pendientes: (r) => pintarPendientes(r), jornadas: () => pintarJornadas(), empleadas: () => pintarEmpleadas(), centros: () => pintarCentros() };
const revisarSesion = () => Intranet.revisarSesion();

/* ───────── Pendientes ───────── */
const horarioDeJornada = (j) => Turnos.horarioDe(datos.horarios, j.empleada_id, j.centro_id, j.fecha);
// Abierta de un día anterior y fuera de su turno. Un turno nocturno en curso no es un pendiente.
function sinSalida(j) {
  if (j.estado !== "abierta" || j.fecha >= hoyISO()) return false;
  const ent = horaEfectiva(j.marcas.find((m) => m.tipo === "entrada"));
  return !ent || !Turnos.enCurso(j.fecha, ent, horarioDeJornada(j));
}
const otroDia = (ent, sal) => ent && sal && fmtDia(horaEfectiva(ent)) !== fmtDia(horaEfectiva(sal));
let pend = [], bloqueadas = [], falloPend = false;
async function cargarPendientes() {
  // Solo lo que puede necesitar decisión: así las marcas en orden no ocupan el tope de la consulta.
  const { data: js, error } = await sb.from("jornadas")
    .select("id,empleada_id,centro_id,fecha,estado,validacion,pendiente_paula,minutos_adicionales,motivo_adicional,marcas(id,tipo,registrada_en,hora_declarada,declarada,lat,lng,precision_m,distancia_m,selfie_path,validacion,wa_evidencias(foto_origen))")
    .is("revisada_en", null).or("validacion.is.null,validacion.neq.verde,estado.eq.abierta").order("creado_en", { ascending: false }).limit(500);
  falloPend = !!error; if (error) return;
  pend = (js || []).filter((j) => j.validacion !== "verde" || sinSalida(j));
  bloqueadas = datos.empleadas.filter((e) => datos.accesos.get(e.id)?.bloqueada);
}
async function pintarPendientes(r) {
  const lista = $("pend-lista");
  await cargarPendientes();
  Intranet.contadores();
  if (falloPend || (falloMaestros && !datos.empleadas.length)) { $("pend-filtros").replaceChildren(); if (await revisarSesion()) lista.replaceChildren(falloCarga("los pendientes", async () => { await cargarMaestros(); pintarPendientes(r); })); return; }
  const id = /^pendiente=(.+)$/.exec(r || "")?.[1]; if (id) ui.pend = "";
  dibujarPendientes();
  // Desde Inicio se llega directo al caso, con el foco en su acción.
  const fila = id && lista.querySelector(`[data-id="${id}"]`); if (!fila) return;
  fila.classList.add("recien"); fila.scrollIntoView({ block: "center" }); fila.querySelector(".acc .btn")?.focus({ preventScroll: true });
}
const TIPOS = [["", "Todas"], ["salida", "Sin salida"], ["centro", "Sin centro"], ["ubicar", "Centro sin ubicación"], ["resolver", "Por resolver"], ["revisar", "Para revisar"], ["pin", "PIN bloqueado"]];
// Urgencia, nombre y acción de una marca: lo mismo en Inicio, Pendientes y Jornadas.
function clasificar(j) {
  const c = centroDe(j);
  if (sinSalida(j)) return { tipo: "salida", e: "rojo", t: "Sin salida", accion: "Cerrar con hora" };
  if (!c) return { tipo: "centro", e: "rojo", t: "Sin centro", accion: "Asignar un centro" };
  if (!c.sinCargar && !esNum(c.lat)) return { tipo: "ubicar", e: "amarillo", t: "Centro sin ubicación", accion: "Ubicar el centro" };
  return j.validacion === "rojo" ? { tipo: "resolver", e: "rojo", t: "Por resolver", accion: "Resolver la marca" } : { tipo: "revisar", e: "amarillo", t: "Para revisar", accion: "Revisar la marca" };
}
function casos() {
  return [...pend.map((j) => ({ ...clasificar(j), id: j.id, j })), ...bloqueadas.map((b) => ({ tipo: "pin", e: "amarillo", accion: "Generar código nuevo", id: b.id, b }))].sort((x, y) => ORDEN_U[x.e] - ORDEN_U[y.e]);
}
function dibujarPendientes() {
  const todos = casos(), g = TIPOS.map(([k, t]) => [k, t, todos.filter((x) => !k || x.tipo === k)]).filter(([k, , l]) => !k || l.length);
  if (!g.some(([k]) => k === ui.pend)) ui.pend = "";
  const ver = g.find(([k]) => k === ui.pend)[2], zona = $("pend-filtros");
  conservarFoco(zona, () => zona.replaceChildren(...(g.length > 2 ? [filtrosDe("Filtrar pendientes", g.map(([k, t, l]) => [k, t, l.length]), ui.pend, (k) => { ui.pend = k; dibujarPendientes(); })] : [])));
  $("pend-lista").replaceChildren(...(falloMaestros ? [avisoMaestros(() => pintarPendientes())] : []), ...(ver.length ? ver.map((x) => { const f = x.j ? filaPendiente(x.j) : filaBloqueada(x.b); f.dataset.id = x.id; return f; }) : [h("div", { class: "vacio" }, h("b", {}, "No hay pendientes"), "Todas las marcas están en orden.")]),
    ...(pend.length >= 480 ? [h("p", { class: "detalle tope" }, "Se muestran las 500 marcas más recientes. Al resolverlas aparecen las anteriores.")] : []));
}
// Lo que necesita a Programación hoy (para Inicio y los contadores del menú).
function tareas() {
  return casos().map((x) => {
    const filtrar = () => { ui.pend = x.tipo; }, ruta = "pendiente=" + x.id;
    if (x.b) return { k: "pendientes", e: x.e, titulo: x.b.nombre, detalle: "Cuenta bloqueada tras 5 intentos de PIN", accion: x.accion, ruta, filtrar };
    const ent = x.j.marcas.find((m) => m.tipo === "entrada");
    return { k: "pendientes", e: x.e, titulo: empleadaPorId(x.j.empleada_id)?.nombre || "Sin nombre", detalle: `${centroDe(x.j)?.nombre || "Sin centro"} · ${fmtDia(horaEfectiva(ent) || x.j.fecha + "T12:00:00-05:00")}${ent ? ", " + fmtHora(horaEfectiva(ent)) : ""}`, accion: x.accion, ruta, filtrar };
  });
}
function buscables() {
  return [...datos.empleadas.map((e) => ({ g: "Empleadas", t: e.nombre, d: [centroPorId(e.centro_habitual_id)?.nombre, textoAcceso(e)].filter(Boolean).join(" · "), k: e.cedula, run: () => { Intranet.ir("empleadas"); abrirFormEmpleada(e); } })),
    ...datos.centros.map((c) => ({ g: "Centros", t: c.nombre, d: clientePorId(c.cliente_id)?.nombre || "", k: c.direccion, run: () => { Intranet.ir("centros"); abrirFormCentro(c); } }))];
}

function filaBloqueada(e) {
  const cont = h("div", { class: "pend" },
    estadoChip("amarillo", "PIN bloqueado"),
    h("div", { class: "quien" }, h("b", {}, e.nombre), h("small", {}, `C.C. ${e.cedula}`)),
    h("div", { class: "por" }, "Cuenta bloqueada tras 5 intentos de PIN. Confirme con ella por WhatsApp antes de entregarle un código nuevo."),
  );
  const acc = h("div", { class: "acc" }, h("button", { class: "btn chico", type: "button", onclick: () => generarCodigo(e, acc) }, "Generar código nuevo"));
  cont.append(acc);
  return cont;
}

const porWhatsApp = (j) => j.marcas.some((m) => m.wa_evidencias);
function origenDe(j) {
  const fotos = j.marcas.map((m) => m.wa_evidencias?.foto_origen).filter(Boolean);
  if (!fotos.length) return null;
  return "WhatsApp · " + (fotos.every((f) => f === "camara") ? "selfie tomada en vivo" : fotos.every((f) => f === "chat") ? "foto enviada por el chat" : "una selfie en vivo y una foto por el chat");
}
function filaPendiente(j) {
  const e = empleadaPorId(j.empleada_id);
  const c = centroDe(j);
  const ent = j.marcas.find((m) => m.tipo === "entrada");
  const sal = j.marcas.find((m) => m.tipo === "salida");
  const abiertaVieja = sinSalida(j);

  const { e: tipo, t: etiqueta } = clasificar(j); let explica;
  const ubicadas = [ent, sal].filter((m) => m && esNum(m.lat)), conGps = ubicadas[0];
  const dudosas = ubicadas.filter((m) => m.validacion !== "verde"), aVer = dudosas.length ? dudosas : ubicadas.slice(0, 1);   // el mapa abre la marca que se está revisando
  if (abiertaVieja) { explica = `No marcó la salida el ${fmtDia(j.fecha + "T12:00:00-05:00")}. Ciérrela con la hora que confirme con ella o con el cliente.`; }
  else if (!c && porWhatsApp(j)) { explica = conGps ? "No había un centro cerca. Tiene ubicación." : "No había un centro cerca, sin ubicación."; }
  else if (!c) { explica = conGps ? 'Marcó "Mi centro no aparece". Tiene ubicación.' : 'Marcó "Mi centro no aparece", sin ubicación.'; }
  else if (!c.sinCargar && !esNum(c.lat)) { explica = `${c.nombre} aún no tiene coordenadas.${conGps ? " Puede usar la ubicación de esta marca para el centro." : ""}`; }
  else {
    const partes = [];
    for (const m of [ent, sal]) {
      if (!m) continue;
      const q = m.tipo === "entrada" ? "Entrada" : "Salida";
      if (m.declarada) partes.push(`${q} declarada (sin foto) a las ${fmtHora(m.hora_declarada)}`);
      else if (!esNum(m.lat)) partes.push(`${q} sin ubicación`);
      else if (m.distancia_m == null && !c.sinCargar) {
        // Al marcar no había con qué comparar. Se calcula ahora y se dice de dónde sale; lo guardado no cambia.
        const x = metros(m, c), pr = Math.round(m.precision_m || 0), justa = x > c.radio_m && x <= c.radio_m + Math.min(pr, 100);   // mismo margen que usa la base al marcar
        partes.push(Math.abs(m.lat - c.lat) < 1e-6 && Math.abs(m.lng - c.lng) < 1e-6 ? `${q}: la ubicación de ${c.nombre} se tomó de esta misma marca, así que no sirve para comprobarla`
          : `${q} a ${enM(x)} m de ${c.nombre}, ${justa ? `fuera del radio de ${c.radio_m} m, pero dentro del margen del GPS (±${pr} m)` : `${x <= c.radio_m ? "dentro" : "fuera"} del radio de ${c.radio_m} m (precisión ±${pr} m)`}. Distancia calculada con la ubicación actual del centro`);
      }
      else if (m.validacion === "rojo") partes.push(`${q} a ${enM(m.distancia_m)} m de ${c.nombre} (precisión ±${Math.round(m.precision_m || 0)} m)`);
      else if (m.validacion === "amarillo") partes.push(`${q} en ${c.nombre}, que no estaba en su programación`);
    }
    explica = partes.length ? partes.map((p) => p.endsWith(".") ? p : p + ".").join(" ") : "Revise la marca.";
  }
  if (j.minutos_adicionales > 0) explica += ` Tiempo adicional: ${j.minutos_adicionales}\u00a0min ("${j.motivo_adicional}").`;

  const cont = h("div", { class: "pend" },
    estadoChip(tipo, etiqueta),
    h("div", { class: "quien" }, h("b", {}, e ? e.nombre : "—"),
      h("small", {}, `${fmtDia(horaEfectiva(ent) || j.fecha)} · ${fmtHora(horaEfectiva(ent))} – ${sal ? fmtHora(horaEfectiva(sal)) + (otroDia(ent, sal) ? ` (${fmtDia(horaEfectiva(sal))})` : "") : "…"}`),
      h("small", {}, c ? c.nombre : "Sin centro"), origenDe(j) ? h("small", {}, origenDe(j)) : null),
    h("div", { class: "por" }, explica, aVer.map((m) => h("span", { class: "mapa" }, enlaceMapa(m, c, `Ver la ${m.tipo}${c && !c.sinCargar && esNum(c.lat) ? " y el centro" : ""} en el mapa`)))),
  );
  const fotos = h("div", { class: "fotos" }); fotos.hidden = true;
  const zonaForm = h("div", { class: "form-inline" }); zonaForm.hidden = true;
  const acc = h("div", { class: "acc" });

  const conSelfie = j.marcas.filter((m) => m.selfie_path);
  if (conSelfie.length) acc.append(h("button", { class: "enlace chico", type: "button", onclick: async (ev) => {
    if (!fotos.hidden) { fotos.hidden = true; return; }
    ocupado(ev.currentTarget, true);
    const figs = [];
    for (const m of conSelfie) {
      const { data } = await sb.storage.from("selfies").createSignedUrl(m.selfie_path, 300);
      if (data) figs.push(h("figure", {}, h("img", { src: data.signedUrl, alt: `Selfie de ${m.tipo}` }), h("figcaption", {}, `${m.tipo} · ${fmtHora(m.registrada_en)}`)));
    }
    fotos.replaceChildren(...figs); fotos.hidden = false; ocupado(ev.currentTarget, false);
  } }, "Ver fotos"));

  const formMotivo = (label, accion, extra) => {
    zonaForm.replaceChildren();
    const inp = h("input", { placeholder: "Motivo (queda en el registro)", maxlength: "200" });
    const ok = h("button", { class: "btn chico", type: "button", onclick: async () => {
      const motivo = inp.value.trim();
      if (!motivo) { inp.focus(); toast("Escriba el motivo.", "error"); return; }
      ocupado(ok, true);
      try { await accion(motivo); toast("Listo."); await cargarMaestros(); pintarPendientes(); }
      catch (err) { toast(errorTexto(err), "error"); ocupado(ok, false); }
    } }, label);
    zonaForm.append(...(extra || []), inp, ok, h("button", { class: "btn sec chico", type: "button", onclick: () => { zonaForm.hidden = true; } }, "Cancelar"));
    zonaForm.hidden = false; (extra && extra[0] ? extra[0] : inp).focus();
  };
  const rpc = async (fn, args) => { const { error } = await sb.rpc(fn, args); if (error) throw error; };

  if (abiertaVieja) {
    acc.append(h("button", { class: "btn chico", type: "button", onclick: () => {
      const prevista = horarioDeJornada(j)?.hora_fin.slice(0, 5) || "";
      const hora = h("input", { type: "time", value: prevista, "aria-label": "Hora de salida" });
      const dia = h("span", { class: "dia-salida", "aria-live": "polite" });
      const leer = () => Turnos.salidaDeclarada(j.fecha, hora.value, horaEfectiva(ent));
      const pintar = () => {
        if (!hora.value) { dia.textContent = prevista ? "Escriba la hora confirmada." : "No tiene horario ese día. Escriba la hora confirmada."; return; }
        const { salida, error } = leer(), horas = ent && !error ? (new Date(salida) - new Date(horaEfectiva(ent))) / 3600000 : 0;
        dia.textContent = `Salida: ${fmtDia(salida)}.${horas > 0 ? ` Serían ${fmtDuracion(horas)}.` : ""}${hora.value === prevista ? " Es la hora de su horario: cámbiela si salió a otra." : ""}`;
      };
      hora.addEventListener("input", pintar); pintar();
      formMotivo("Cerrar jornada", async (motivo) => {
        if (!hora.value) { setTimeout(() => hora.focus()); throw aviso("Escriba la hora de salida."); }
        const { salida, error } = leer();
        if (error) throw aviso(error);
        await rpc("cerrar_jornada", { p_jornada_id: j.id, p_hora: salida.toISOString(), p_motivo: motivo });
      }, [hora, dia]);
    } }, "Cerrar con hora"));
  }
  if (!c) {
    acc.append(h("button", { class: "btn chico", type: "button", onclick: () => {
      const sel = h("select", { "aria-label": "Centro" }, h("option", { value: "" }, "Elija el centro…"), ...datos.centros.filter((x) => x.activo).map((x) => h("option", { value: x.id }, x.nombre)));
      formMotivo("Asignar", async (motivo) => { if (!sel.value) throw aviso("Elija un centro."); await rpc("asignar_centro", { p_jornada_id: j.id, p_centro_id: sel.value, p_motivo: motivo }); }, [sel]);
    } }, "Asignar un centro"));
    if (conGps) acc.append(h("button", { class: "btn sec chico", type: "button", onclick: () => { abrirFormCentro(null, { lat: conGps.lat, lng: conGps.lng }); } }, "Crear centro aquí"));
  } else if (!c.sinCargar && !esNum(c.lat) && conGps) {
    acc.append(h("button", { class: "btn chico", type: "button", onclick: async (ev) => {
      ocupado(ev.currentTarget, true);
      const { error } = await sb.from("centros").update({ lat: conGps.lat, lng: conGps.lng, coordenadas_confirmadas: true }).eq("id", c.id);
      if (error) { toast(errorTexto(error), "error"); ocupado(ev.currentTarget, false); return; }
      toast(`${c.nombre} quedó ubicado con esta marca.`); await cargarMaestros(); pintarPendientes();
    } }, "Usar esta ubicación para el centro"));
  }
  if (!abiertaVieja) acc.append(h("button", { class: "btn sec chico", type: "button", onclick: () => formMotivo("Marcar revisada", (motivo) => rpc("revisar_jornada", { p_jornada_id: j.id, p_motivo: motivo })) }, "Marcar como revisada"));

  cont.append(acc, zonaForm, fotos);
  return cont;
}

/* ───────── Jornadas ───────── */
$("j-fecha").addEventListener("change", pintarJornadas);
const moverDia = (n) => { const d = new Date($("j-fecha").value + "T12:00:00-05:00"); d.setDate(d.getDate() + n); $("j-fecha").value = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d); pintarJornadas(); };
$("j-ant").addEventListener("click", () => moverDia(-1));
$("j-sig").addEventListener("click", () => moverDia(1));
$("j-hoy").addEventListener("click", () => { $("j-fecha").value = hoyISO(); pintarJornadas(); });
let turnoJ = 0, jorn = [], diaJ = "";
const enTabla = (cols, x) => h("tr", { class: "fila-aviso" }, h("td", { colspan: String(cols) }, x));
async function pintarJornadas() {
  const cuerpo = $("j-cuerpo"), dia = $("j-fecha").value, yo = ++turnoJ; $("j-hoy").disabled = dia === hoyISO();
  if (!dia) { diaJ = ""; $("j-filtros").replaceChildren(); cuerpo.replaceChildren(enTabla(7, h("div", { class: "vacio" }, h("b", {}, "Elija una fecha"), "Aquí aparecen las entradas y salidas de ese día."))); return; }
  // Nunca quedan a la vista las jornadas de un día con la fecha de otro.
  if (dia !== diaJ) { $("j-filtros").replaceChildren(); cuerpo.replaceChildren(enTabla(7, huesos(4))); }
  const { data, error } = await sb.from("jornadas")
    .select("id,empleada_id,centro_id,fecha,estado,validacion,minutos_adicionales,motivo_adicional,nota_revision,revisada_en,marcas(tipo,registrada_en,hora_declarada,declarada,wa_evidencias(foto_origen))")
    .eq("fecha", dia).order("creado_en");
  if (yo !== turnoJ) return;
  if (error) { diaJ = ""; $("j-filtros").replaceChildren(); if (await revisarSesion()) cuerpo.replaceChildren(enTabla(7, falloCarga("las jornadas", pintarJornadas))); return; }
  diaJ = dia; jorn = data; dibujarJornadas();
}
// En qué va una jornada, con los mismos nombres de Pendientes.
function estadoJornada(j) {
  if (j.validacion === "verde" && !sinSalida(j)) return j.estado === "abierta" ? ["abierta", "abierta", "Abierta"] : ["orden", "verde", "En orden"];
  if (j.revisada_en) return ["orden", "verde", "Revisada"];
  if (j.estado === "abierta" && !sinSalida(j)) return ["abierta", "abierta", "Abierta"];
  const c = clasificar(j); return ["resolver", c.e, c.t];
}
function dibujarJornadas() {
  const cuerpo = $("j-cuerpo"), zona = $("j-filtros"), con = jorn.map((j) => [j, ...estadoJornada(j)]), G = [["", "Todas"], ["resolver", "Pendientes"], ["abierta", "Abiertas"], ["orden", "En orden"]].map(([k, t]) => [k, t, con.filter((x) => !k || x[1] === k)]);
  conservarFoco(zona, () => zona.replaceChildren(...(jorn.length ? [filtrosDe("Filtrar jornadas", G.map(([k, t, l]) => [k, t, l.length]), ui.jor, (k) => { ui.jor = k; dibujarJornadas(); })] : [])));
  const ver = G.find(([k]) => k === ui.jor)[2];
  if (!ver.length) { cuerpo.replaceChildren(enTabla(7, h("div", { class: "vacio" }, h("b", {}, jorn.length ? "Ninguna con este filtro" : "No hay jornadas ese día"), jorn.length ? "Elija otro filtro." : "Cambie la fecha para ver otro día."))); return; }
  cuerpo.replaceChildren(...(falloMaestros ? [enTabla(7, avisoMaestros(pintarJornadas))] : []), ...ver.map(([j, , e, t]) => {
    const ent = j.marcas.find((m) => m.tipo === "entrada"), sal = j.marcas.find((m) => m.tipo === "salida");
    const horas = ent && sal ? ((new Date(horaEfectiva(sal)) - new Date(horaEfectiva(ent))) / 3600000) : null;
    const notas = [origenDe(j), j.minutos_adicionales ? `+${j.minutos_adicionales} min: ${j.motivo_adicional}` : "", sal?.declarada ? "salida declarada" : "", j.nota_revision || ""].filter(Boolean).join(" · ");
    return h("tr", {},
      h("td", {}, empleadaPorId(j.empleada_id)?.nombre || "—"),
      h("td", {}, centroDe(j)?.nombre || "Sin centro"),
      h("td", { class: "h" }, fmtHora(horaEfectiva(ent))),
      h("td", { class: "h" }, sal ? fmtHora(horaEfectiva(sal)) : "—", otroDia(ent, sal) ? h("small", {}, fmtDia(horaEfectiva(sal))) : null),
      h("td", { class: "num h" }, horas != null ? fmtDuracion(horas) : "—"),
      h("td", {}, e !== "verde" && e !== "abierta" && pend.some((x) => x.id === j.id) ? h("a", { href: "#pendiente=" + j.id, class: "estado-enlace", title: "Resolver en Pendientes" }, estadoChip(e, t)) : estadoChip(e, t)),
      h("td", {}, h("small", {}, notas || "")));
  }));
}

/* ───────── Panel lateral: editar sin perder la lista ───────── */
const lat = $("lateral"); let sucio = false;
function abrirPanel(f) {
  for (const x of lat.children) if (x.classList.contains("panel")) x.hidden = x !== f;
  sucio = false; if (!lat.open) lat.showModal(); lat.scrollTop = 0; lat.setAttribute("aria-label", f.querySelector("h2").textContent);
  const t = f.querySelector("h2"); t.tabIndex = -1; t.focus();
}
function cerrarPanel(descartar) {
  const a = lat.querySelector(".panel:not([hidden]) .descartar");
  if (sucio && !descartar && a) { a.hidden = false; a.querySelector(".sec").focus(); return; }
  sucio = false; lat.close();
}
lat.addEventListener("input", () => { sucio = true; });
// En la fase de captura: «Quitar» saca su línea de la pantalla antes de que el clic llegue hasta aquí.
lat.addEventListener("click", (ev) => { if (ev.target.closest(".horarios button")) sucio = true; }, true);
// Antes de cambiar de pantalla: cierra el panel, o pregunta si hay cambios. Devuelve si se puede seguir.
function soltar() { if (lat.open) cerrarPanel(); return !lat.open; }
lat.addEventListener("click", (ev) => {
  const c = lat.getBoundingClientRect(); if (ev.target === lat && ev.clientX && ev.clientX < c.left) cerrarPanel();
});
lat.addEventListener("cancel", (ev) => { ev.preventDefault(); cerrarPanel(); });
const piePanel = (...botones) => h("div", { class: "pie-panel" }, h("div", { class: "descartar", role: "alert", hidden: true }, h("span", {}, "Hay cambios sin guardar."), h("button", { class: "btn peligro chico", type: "button", onclick: () => cerrarPanel(true) }, "Descartar"), h("button", { class: "btn sec chico", type: "button", onclick: (ev) => { ev.currentTarget.parentNode.hidden = true; } }, "Seguir editando")),
  h("button", { class: "btn sec", type: "button", onclick: () => cerrarPanel() }, "Cerrar"), ...botones);

/* ───────── Empleadas ───────── */
const conPausa = (fn) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, 180); }; };
$("emp-buscar").addEventListener("input", conPausa(() => pintarEmpleadas()));
$("b-nueva-emp").addEventListener("click", () => abrirFormEmpleada(null));
function textoAcceso(e) {
  if (!datos.conAccesos) return "Acceso sin cargar";
  const a = datos.accesos.get(e.id);
  if (!a) return "Sin código";
  if (a.bloqueada) return "Bloqueada";
  if (a.activada) return "Activa";
  if (a.codigo_vigente) return "Código entregado";
  return "Código vencido";
}
const PERFIL = { LS: "Lunes a sábado", LV: "Lunes a viernes", DF: "Domingos y festivos", SN: "Supernumeraria" };
const CHIP_ACCESO = { "Acceso sin cargar": "gris", "Sin código": "amarillo", "Código vencido": "amarillo", Bloqueada: "rojo", Activa: "verde", "Código entregado": "abierta" };
const necesitaCodigo = (e) => e.activa && ["Sin código", "Código vencido", "Bloqueada"].includes(textoAcceso(e));
// Lista con filtros y buscador: la usan Empleadas y Centros.
function listaMaestra({ cuerpo, zona, cols, que, todos, grupos, clave, texto, busca, fila, vacio }) {
  const c = $(cuerpo), z = $(zona), pie = c.closest(".tabla-envoltura").nextElementSibling; if (pie?.classList.contains("tarea-mas")) pie.remove();
  const otra = async () => { await cargarMaestros(); Intranet.contadores(); PINTAR[clave === "emp" ? "empleadas" : "centros"](); };
  if (!todos.length) { z.replaceChildren(); c.replaceChildren(enTabla(cols, falloMaestros ? falloCarga(que, otra) : h("div", { class: "vacio" }, h("b", {}, vacio[0]), vacio[1]))); return; }
  const q = $(busca).value.trim(), es = buscaEn(q), base = todos.filter((x) => es(texto(x))), G = grupos.map(([k, t, f]) => [k, t, base.filter(f)]);
  conservarFoco(z, () => z.replaceChildren(filtrosDe("Filtrar " + que, G.filter(([k, , l]) => !k || l.length || k === ui[clave]).map(([k, t, l]) => [k, t, l.length]), ui[clave], (k) => { ui[clave] = k; PINTAR[clave === "emp" ? "empleadas" : "centros"](); })));
  const ver = G.find(([k]) => k === ui[clave])[2]; c.replaceChildren();
  if (falloMaestros) c.append(enTabla(cols, h("p", { class: "nota mal" }, "No se pudo actualizar todo. Puede faltar información. ", h("button", { type: "button", class: "enlace", onclick: otra }, "Reintentar"))));
  if (!ver.length) { c.append(enTabla(cols, h("div", { class: "vacio" }, h("b", {}, "Sin resultados"), q ? "Pruebe con otra palabra o con otro filtro." : "Elija otro filtro."))); return; }
  c.closest(".tabla-envoltura").after(porTandas(c, ver, fila, [clave, ui[clave], q].join("|")));
}
const abreFila = (fn) => (ev) => { if (!ev.target.closest("button,a") && !getSelection().toString()) fn(); };
function pintarEmpleadas() {
  listaMaestra({ cuerpo: "emp-cuerpo", zona: "emp-filtros", cols: 7, que: "las empleadas", todos: datos.empleadas, clave: "emp", busca: "emp-buscar", vacio: ["Aún no hay empleadas", 'Cree la primera con "Nueva empleada".'],
    texto: (e) => [e.nombre, e.cedula, centroPorId(e.centro_habitual_id)?.nombre].join(" "),
    grupos: [["", "Activas", (e) => e.activa], ["codigo", "Necesitan código", necesitaCodigo], ["espera", "Código entregado", (e) => e.activa && textoAcceso(e) === "Código entregado"], ["inactivas", "Inactivas", (e) => !e.activa]],
    fila: (e) => h("tr", { onclick: abreFila(() => abrirFormEmpleada(e)) },
      h("td", {}, h("button", { type: "button", class: "nombre", onclick: () => abrirFormEmpleada(e) }, e.nombre), e.activa ? null : h("small", {}, "Inactiva")),
      h("td", {}, e.cedula), h("td", {}, PERFIL[e.perfil] || e.perfil), h("td", {}, e.puesto === "movil" ? "Móvil" : "Fijo"),
      h("td", {}, centroPorId(e.centro_habitual_id)?.nombre || "—"),
      h("td", {}, estadoChip(CHIP_ACCESO[textoAcceso(e)], textoAcceso(e))),
      h("td", { class: "acciones" }, necesitaCodigo(e) && h("button", { class: "btn sec chico", type: "button", onclick: async () => { await abrirFormEmpleada(e); await generarCodigo(e, $("emp-form")); } }, "Generar código"))) });
}
async function generarCodigo(e, contenedor) {
  const { data, error } = await sb.rpc("generar_codigo", { p_empleada_id: e.id });
  if (error) { toast(errorTexto(error), "error"); return; }
  const nombre = e.nombre.split(" ")[0];
  const mensaje = `Hola, ${nombre}. Este es su acceso a la planilla digital de Action Clean:\n\n1. Abra este enlace en Chrome o Safari (no dentro de WhatsApp): ${URL_APP}\n2. Escriba su cédula y este código: *${data}*\n3. Cree un PIN de 6 números que solo usted conozca.\n\nEl código vence en 7 días.`;
  const caja = h("div", { class: "codigo" },
    h("div", {}, h("div", {}, `Código para ${e.nombre}`), h("b", {}, data), h("small", {}, "Vence en 7 días. Solo se muestra esta vez.")),
    h("button", { class: "btn chico", type: "button", onclick: () => copiarTexto(mensaje, "Mensaje copiado. Péguelo en WhatsApp.") }, "Copiar mensaje para WhatsApp"));
  contenedor.querySelector(".codigo")?.remove();
  const pie = contenedor.querySelector(".pie-panel"); pie ? pie.before(caja) : contenedor.append(caja); caja.scrollIntoView({ block: "nearest" });
  await cargarMaestros();
  // En Pendientes no se repinta: la fila desaparecería con el código antes de copiarlo.
  if (!$("vista-empleadas").hidden) pintarEmpleadas();
}

async function abrirFormEmpleada(e) {
  const f = $("emp-form");
  const opcCentros = (sel) => [h("option", { value: "" }, "—"), ...datos.centros.filter((c) => c.activo).map((c) => h("option", { value: c.id, selected: c.id === sel }, c.nombre))];
  const nombre = h("input", { value: e?.nombre || "", required: true, maxlength: "120" });
  const cedula = h("input", { value: e?.cedula || "", inputmode: "numeric", required: true, maxlength: "12" });
  const perfil = h("select", {}, ...["LS", "LV", "DF", "SN"].map((p) => h("option", { value: p, selected: e?.perfil === p }, { LS: "LS · lunes a sábado", LV: "LV · lunes a viernes", DF: "DF · domingos y festivos", SN: "SN · supernumeraria" }[p])));
  const puesto = h("select", {}, h("option", { value: "fijo", selected: e?.puesto !== "movil" }, "Fijo · aprueba semanal"), h("option", { value: "movil", selected: e?.puesto === "movil" }, "Móvil · aprueba diaria"));
  const habitual = h("select", {}, ...opcCentros(e?.centro_habitual_id));
  const activa = h("select", {}, h("option", { value: "1", selected: e?.activa !== false }, "Activa"), h("option", { value: "0", selected: e?.activa === false }, "Inactiva"));
  const err = h("p", { class: "error", role: "alert", hidden: true });
  const horarios = await bloqueHorarios(e, () => ({ perfil: perfil.value, centro: habitual.value }));
  const guardar = h("button", { class: "btn", type: "button", onclick: async () => {
    err.hidden = true;
    const fila = { nombre: nombre.value.trim(), cedula: cedula.value.replace(/\D/g, ""), perfil: perfil.value, puesto: puesto.value, centro_habitual_id: habitual.value || null, activa: activa.value === "1" };
    if (!fila.nombre || fila.cedula.length < 5) { err.textContent = "Nombre y cédula (solo números) son obligatorios."; err.hidden = false; return; }
    if (!horarios.validar()) return;
    ocupado(guardar, true);
    const r = e ? await sb.from("empleadas").update(fila).eq("id", e.id).select().single() : await sb.from("empleadas").insert(fila).select().single();
    if (r.error) { ocupado(guardar, false); err.textContent = errorTexto(r.error); err.hidden = false; return; }
    const errHorarios = await horarios.guardar(r.data.id);
    ocupado(guardar, false);
    if (errHorarios) {
      toast("La ficha se guardó, pero los horarios no. Revíselos y guarde de nuevo.", "error");
      await cargarMaestros(); pintarEmpleadas(); return abrirFormEmpleada(r.data);
    }
    toast(e ? "Empleada actualizada." : "Empleada creada. Ahora genere su código de acceso.");
    await cargarMaestros(); pintarEmpleadas(); abrirFormEmpleada(r.data);
  } }, e ? "Guardar cambios" : "Crear empleada");

  const partes = [
    h("h2", {}, e ? `Editar · ${e.nombre}` : "Nueva empleada"),
    h("div", { class: "rejilla" },
      h("label", { class: "campo" }, "Nombre completo", nombre),
      h("label", { class: "campo" }, "Cédula", cedula),
      h("label", { class: "campo" }, "Perfil", perfil),
      h("label", { class: "campo" }, "Puesto", puesto),
      h("label", { class: "campo" }, "Centro habitual", habitual, h("span", { class: "ayuda" }, "Opcional. Los horarios de abajo también cuentan.")),
      h("label", { class: "campo" }, "Estado", activa)),
    err,
  ];
  partes.push(horarios.caja);
  // Con acceso vigente se confirma primero: el código nuevo reemplaza al anterior.
  // Se mira en el momento del clic: el acceso pudo cambiar con el panel abierto.
  const YA = { Activa: "Ya tiene acceso. Genere otro código solo si olvidó su PIN o cambió de celular.", "Código entregado": "Ya tiene un código sin usar. Si genera otro, el anterior deja de servir.", "Acceso sin cargar": "No se pudo comprobar si ya tiene acceso. Si genera un código, el anterior deja de servir." };
  const porque = h("span"), generar = async () => { ocupado(bCodigo, true); await generarCodigo(e, f); ocupado(bCodigo, false); };
  const bCodigo = h("button", { class: "btn sec", type: "button", onclick: () => { const ya = YA[textoAcceso(e)]; if (!ya) return generar(); porque.textContent = ya; confirma.hidden = false; confirma.scrollIntoView({ block: "nearest" }); confirma.querySelector("button").focus(); } }, "Generar código");
  const confirma = h("div", { class: "nota rev confirma", role: "alert", hidden: true }, porque,
    h("button", { class: "btn chico", type: "button", onclick: () => { confirma.hidden = true; generar(); } }, "Generar otro"), h("button", { class: "btn sec chico", type: "button", onclick: () => { confirma.hidden = true; } }, "Cancelar"));
  partes.push(confirma, piePanel(e?.activa && bCodigo, guardar));
  f.replaceChildren(...partes); abrirPanel(f);
}

const DIAS = [[1, "L"], [2, "M"], [3, "X"], [4, "J"], [5, "V"], [6, "S"], [7, "D"]];
const DIAS_PERFIL = { LS: [1, 2, 3, 4, 5, 6], LV: [1, 2, 3, 4, 5], DF: [7], SN: [1, 2, 3, 4, 5] };
const NOMBRE_DIA = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
/* Una línea por horario (p. ej. L–V 6:00–14:30 y S 6:00–12:00). Se guardan con «Guardar cambios».
   Cambiar una línea termina la anterior ayer y crea otra desde hoy: la historia no se reescribe. */
async function bloqueHorarios(e, ficha) {
  const lineas = [];
  const originales = new Map();
  const lista = h("div", { class: "horarios-lista" });
  const err = h("p", { class: "error", role: "alert", hidden: true });
  const agregar = h("button", { class: "btn sec chico", type: "button", onclick: () => {
    const { perfil, centro } = ficha();
    const usados = new Set(lineas.flatMap((l) => l.leer().dias));
    const libres = (DIAS_PERFIL[perfil] || []).filter((d) => !usados.has(d));
    // El sábado suele ir aparte: la primera línea propone lunes a viernes y la segunda, lo que falta.
    const dias = libres.length > 1 ? libres.filter((d) => d !== 6) : libres;
    const ultima = lineas.at(-1)?.leer();
    const l = linea({ centro_id: ultima?.centro_id || centro, dias, hora_inicio: ultima?.hora_inicio || "06:00", hora_fin: ultima?.hora_fin || "14:30" });
    pintar(); l.el.querySelector(l.leer().centro_id ? "input[type=time]" : "select").focus();
  } });
  const caja = h("div", { class: "horarios" }, h("h3", {}, "Centros y horarios"),
    h("p", { class: "sub" }, "Agregue una línea por cada horario distinto; por ejemplo, una de lunes a viernes y otra para el sábado. Sin horario igual puede marcar, pero le llega a usted en amarillo."),
    lista, err, agregar);

  function linea(x) {
    const opciones = datos.centros.filter((c) => c.activo || c.id === x.centro_id);
    const centro = h("select", { "aria-label": "Centro" }, h("option", { value: "" }, "Centro…"), ...opciones.map((c) => h("option", { value: c.id, selected: c.id === x.centro_id }, c.nombre)));
    const dias = h("div", { class: "dias", role: "group", "aria-label": "Días" }, ...DIAS.map(([n, l]) => h("label", {}, h("input", { type: "checkbox", value: String(n), checked: x.dias.includes(n), "aria-label": NOMBRE_DIA[n] }), h("span", {}, l))));
    const ini = h("input", { type: "time", value: x.hora_inicio.slice(0, 5), "aria-label": "Hora de inicio" });
    const fin = h("input", { type: "time", value: x.hora_fin.slice(0, 5), "aria-label": "Hora de fin" });
    const noche = h("span", { class: "noche" }, "Termina al día siguiente");
    const l = { id: x.id, leer: () => ({ centro_id: centro.value, dias: [...dias.querySelectorAll("input:checked")].map((i) => Number(i.value)), hora_inicio: ini.value, hora_fin: fin.value }) };
    const revisar = () => { noche.hidden = !(ini.value && fin.value && Turnos.cruzaMedianoche(ini.value, fin.value)); err.hidden = true; };
    l.el = h("div", { class: "horario", oninput: revisar }, centro, dias, h("div", { class: "horas" }, ini, h("span", {}, "a"), fin), noche,
      h("button", { class: "enlace rojo chico", type: "button", onclick: () => { lineas.splice(lineas.indexOf(l), 1); err.hidden = true; pintar(); agregar.focus(); } }, "Quitar"));
    revisar();
    lineas.push(l);
    return l;
  }
  function pintar() {
    for (const el of [...lista.children]) if (!lineas.some((l) => l.el === el)) el.remove();
    for (const l of lineas) if (!l.el.isConnected || l.el.parentNode !== lista) lista.append(l.el);
    agregar.textContent = lineas.length ? "Agregar otro horario" : "Agregar horario";
  }
  const clave = (x) => JSON.stringify([x.centro_id, [...x.dias].sort(), x.hora_inicio.slice(0, 5), x.hora_fin.slice(0, 5)]);

  if (e) {
    const { data, error } = await sb.from("horarios_habituales").select("id,centro_id,dias,hora_inicio,hora_fin,vigente_hasta").eq("empleada_id", e.id).order("hora_inicio");
    if (error) {
      caja.replaceChildren(h("h3", {}, "Centros y horarios"), h("p", { class: "error" }, "No se pudieron cargar los horarios. Cierre la ficha y ábrala de nuevo."));
      return { caja, validar: () => true, guardar: async () => null };
    }
    const hoy = hoyISO();
    const vigentes = data.filter((x) => !x.vigente_hasta || x.vigente_hasta >= hoy).sort((a, b) => Math.min(...a.dias) - Math.min(...b.dias));
    for (const x of vigentes) { originales.set(x.id, clave(x)); linea(x); }
  }
  pintar();

  function validar() {
    const falla = (t) => { err.textContent = t; err.hidden = false; err.scrollIntoView({ block: "nearest" }); return false; };
    const vistos = new Set();
    for (const l of lineas) {
      const x = l.leer();
      if (!x.centro_id || !x.dias.length) return falla("Cada horario necesita un centro y al menos un día.");
      if (!x.hora_inicio || !x.hora_fin || x.hora_inicio === x.hora_fin) return falla("Cada horario necesita una hora de inicio y una de fin distintas.");
      for (const d of x.dias) {
        const k = `${x.centro_id}|${d}`;
        if (vistos.has(k)) return falla(`El ${NOMBRE_DIA[d]} está en dos horarios de ${centroPorId(x.centro_id)?.nombre || "ese centro"}. Déjelo en uno solo.`);
        vistos.add(k);
      }
    }
    return true;
  }
  async function guardar(empleadaId) {
    const iguales = new Set(lineas.filter((l) => l.id && originales.get(l.id) === clave(l.leer())).map((l) => l.id));
    const nuevas = lineas.filter((l) => !iguales.has(l.id)).map((l) => ({ empleada_id: empleadaId, ...l.leer(), vigente_desde: hoyISO() }));
    const terminar = [...originales.keys()].filter((id) => !iguales.has(id));
    // Primero lo nuevo: si falla, los horarios anteriores siguen vigentes.
    if (nuevas.length) { const { error } = await sb.from("horarios_habituales").insert(nuevas); if (error) return error; }
    if (terminar.length) {
      const ayer = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() - 86400000));
      const { error } = await sb.from("horarios_habituales").update({ vigente_hasta: ayer }).in("id", terminar);
      if (error) return error;
    }
    return null;
  }
  return { caja, validar, guardar };
}

/* ───────── Centros ───────── */
$("centro-buscar").addEventListener("input", conPausa(() => pintarCentros()));
$("b-nuevo-centro").addEventListener("click", () => abrirFormCentro(null));
function pintarCentros() {
  listaMaestra({ cuerpo: "centro-cuerpo", zona: "centro-filtros", cols: 6, que: "los centros", todos: datos.centros, clave: "centro", busca: "centro-buscar", vacio: ["Aún no hay centros", 'Cree el primero con "Nuevo centro".'],
    texto: (c) => [c.nombre, clientePorId(c.cliente_id)?.nombre, c.direccion].join(" "),
    grupos: [["", "Activos", (c) => c.activo], ["ubicar", "Sin ubicación", (c) => c.activo && !esNum(c.lat)], ["inactivos", "Inactivos", (c) => !c.activo]],
    fila: (c) => h("tr", { onclick: abreFila(() => abrirFormCentro(c)) },
      h("td", {}, h("button", { type: "button", class: "nombre", onclick: () => abrirFormCentro(c) }, c.nombre), c.activo ? null : h("small", {}, "Inactivo")),
      h("td", {}, clientePorId(c.cliente_id)?.nombre || "—"),
      h("td", {}, c.direccion || "—"),
      h("td", {}, esNum(c.lat) ? estadoChip("verde", c.coordenadas_confirmadas ? "Confirmada" : "Registrada") : estadoChip("amarillo", "Sin ubicación")),
      h("td", { class: "num" }, `${c.radio_m} m`), h("td", { class: "acciones" }, icono("sigue", "ico flecha"))) });
}
function abrirFormCentro(c, coordsIniciales) {
  const f = $("centro-form");
  const cliente = h("input", { list: "lista-clientes", value: clientePorId(c?.cliente_id)?.nombre || "", required: true, maxlength: "120", placeholder: "Escriba o elija" });
  const listaCl = h("datalist", { id: "lista-clientes" }, ...datos.clientes.map((x) => h("option", { value: x.nombre })));
  const nombre = h("input", { value: c?.nombre || "", required: true, maxlength: "120" });
  const direccion = h("input", { value: c?.direccion || "", maxlength: "200" });
  const ini = coordsIniciales || (c && esNum(c.lat) ? { lat: c.lat, lng: c.lng } : null);
  const ubic = h("input", { value: ini ? `${ini.lat}, ${ini.lng}` : "", placeholder: 'Enlace de Google Maps o "6.2442, -75.5812"' });
  const lectura = h("span", { class: "ayuda" }, ini ? "Ubicación lista." : 'Abra el sitio en Google Maps en el computador y copie la dirección de la barra del navegador, o escriba "latitud, longitud".');
  ubic.addEventListener("input", () => { const k = coordenadasDe(ubic.value); lectura.textContent = k ? `Ubicación leída: ${k.lat.toFixed(5)}, ${k.lng.toFixed(5)}` : ubic.value ? "No se reconoce una ubicación en ese texto." : ""; });
  const radio = h("input", { type: "number", min: "30", max: "2000", step: "10", value: String(c?.radio_m || 150) });
  const activo = h("select", {}, h("option", { value: "1", selected: c?.activo !== false }, "Activo"), h("option", { value: "0", selected: c?.activo === false }, "Inactivo"));
  const err = h("p", { class: "error", role: "alert", hidden: true });
  const guardar = h("button", { class: "btn", type: "button", onclick: async () => {
    err.hidden = true;
    const nomCliente = cliente.value.trim();
    if (!nomCliente || !nombre.value.trim()) { err.textContent = "Cliente y nombre del centro son obligatorios."; err.hidden = false; return; }
    const k = ubic.value.trim() ? coordenadasDe(ubic.value) : null;
    if (ubic.value.trim() && !k) { err.textContent = "No se reconoce la ubicación. Pegue el enlace de Google Maps o las coordenadas."; err.hidden = false; return; }
    ocupado(guardar, true);
    let cl = datos.clientes.find((x) => x.nombre.toLowerCase() === nomCliente.toLowerCase());
    if (!cl) {
      const r = await sb.from("clientes").insert({ nombre: nomCliente }).select().single();
      if (r.error) { ocupado(guardar, false); err.textContent = errorTexto(r.error); err.hidden = false; return; }
      cl = r.data;
    }
    const fila = { cliente_id: cl.id, nombre: nombre.value.trim(), direccion: direccion.value.trim() || null, radio_m: Math.max(30, Math.min(2000, Number(radio.value) || 150)), activo: activo.value === "1", lat: k ? k.lat : null, lng: k ? k.lng : null };
    if (k && (!c || c.lat !== k.lat || c.lng !== k.lng)) fila.coordenadas_confirmadas = !!coordsIniciales;
    const r = c ? await sb.from("centros").update(fila).eq("id", c.id) : await sb.from("centros").insert(fila);
    ocupado(guardar, false);
    if (r.error) { err.textContent = errorTexto(r.error); err.hidden = false; return; }
    toast(c ? "Centro actualizado." : "Centro creado. Ya aparece en la app de las empleadas.");
    cerrarPanel(true); await cargarMaestros(); pintarCentros(); if (!$("vista-pendientes").hidden) pintarPendientes();
  } }, c ? "Guardar cambios" : "Crear centro");
  f.replaceChildren(
    h("h2", {}, c ? `Editar · ${c.nombre}` : "Nuevo centro"), listaCl,
    h("div", { class: "rejilla" },
      h("label", { class: "campo" }, "Cliente", cliente),
      h("label", { class: "campo" }, "Nombre del centro", nombre),
      h("label", { class: "campo" }, "Dirección", direccion),
      h("label", { class: "campo" }, "Ubicación", ubic, lectura),
      h("label", { class: "campo" }, "Radio (metros)", radio, h("span", { class: "ayuda" }, "Distancia aceptada. 150 m por defecto; más en edificios grandes.")),
      h("label", { class: "campo" }, "Estado", activo)),
    err,
    piePanel(guardar));
  abrirPanel(f);
}

return { cargar: async () => { await cargarMaestros(); await cargarPendientes(); }, pintar: (v, r) => PINTAR[v](r), tareas, buscables, soltar, abrirPanel, piePanel, general: () => { ui.pend = ""; }, fallo: () => falloMaestros || falloPend, olvidar: () => { Object.assign(datos, { conAccesos: false, centros: [], clientes: [], empleadas: [], horarios: [], accesos: new Map() }); pend = []; bloqueadas = []; jorn = []; diaJ = ""; Object.assign(ui, { pend: "", jor: "", emp: "", centro: "" }); }, alEntrar: () => { $("j-fecha").value = hoyISO(); } };
})();

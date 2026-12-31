/* Planilla digital · Action Clean · administración (Paula)
   Toda escritura sensible va por funciones con motivo (revisar_jornada, asignar_centro, cerrar_jornada,
   generar_codigo). Nunca innerHTML con datos: el DOM se arma con h(). */
"use strict";

const VERSION = "v0.3.1";
const ENTORNOS = {
  staging: { nombre: "Pruebas", url: "https://yunevkubrndtccgocwfg.supabase.co", llave: "sb_publishable_zkDa9TL99nHBMzTDPW4FRA_m7fEx2cq" },
  produccion: null,
};
const ES_STAGING = location.pathname.includes("/staging") || ["localhost", "127.0.0.1"].includes(location.hostname);
const ENT = ENTORNOS[ES_STAGING ? "staging" : "produccion"];
const TZ = "America/Bogota";
const URL_APP = location.href.replace(/admin\.html.*$/, "");

const $ = (id) => document.getElementById(id);
const esNum = (v) => typeof v === "number" && Number.isFinite(v);
let sb = null;
const datos = { centros: [], clientes: [], empleadas: [], horarios: [], accesos: new Map() };

/* ───────── Utilidades ───────── */
function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of hijos.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const fmtHora = (d) => d ? new Intl.DateTimeFormat("es-CO", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d)).replace(/\s/g, "\u00a0") : "—";
const fmtDuracion = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}\u00a0h ${String(m % 60).padStart(2, "0")}\u00a0min`; };
const mapa = (lat, lng) => h("a", { href: `https://www.google.com/maps?q=${lat},${lng}`, target: "_blank", rel: "noopener noreferrer" }, "ver en el mapa");
const fmtDia = (d) => new Intl.DateTimeFormat("es-CO", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
const hoyISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const horaEfectiva = (m) => m && (m.hora_declarada || m.registrada_en);
function toast(texto, tipo) {
  const t = $("toast");
  t.textContent = texto; t.dataset.tipo = tipo || ""; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500);
}
const ERRORES = {
  motivo_requerido: "Escriba el motivo.", solo_admin: "Su cuenta no es de administración.",
  hora_invalida: "La hora debe ser después de la entrada y no en el futuro.", jornada_no_abierta: "Esa jornada ya está cerrada.",
  duplicate: "Ya existe un registro con esos datos.",
};
function errorTexto(e) {
  const m = (e && (e.message || e.details)) || "";
  for (const [k, v] of Object.entries(ERRORES)) if (m.includes(k)) return v;
  if (m.includes("cedula_check")) return "La cédula debe tener solo números (5 a 12).";
  return "No se pudo guardar. " + m;
}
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

/* ───────── Arranque y sesión ───────── */
async function iniciar() {
  $("pie-entorno").textContent = `${VERSION}${ES_STAGING ? " · " + ENT.nombre : ""}`;
  if (!ENT) { document.body.append(h("p", { class: "vacio" }, "Esta versión aún no está disponible.")); return; }
  // Sesión propia: no se mezcla con la de la app de la empleada aunque estén en el mismo dominio.
  sb = window.supabase.createClient(ENT.url, ENT.llave, { auth: { persistSession: true, autoRefreshToken: true, storageKey: `ac-planilla-admin-${ES_STAGING ? "staging" : "prod"}` } });
  sb.auth.onAuthStateChange((evento) => { if (evento === "SIGNED_OUT") volverAlIngreso("Su sesión se cerró. Entre de nuevo."); });
  const { data } = await sb.auth.getSession();
  if (data.session && await esAdmin()) return entrar();
  $("v-login").hidden = false;
}
function volverAlIngreso(texto) {
  $("v-app").hidden = true; $("v-login").hidden = false;
  if (texto) { $("l-error").textContent = texto; $("l-error").hidden = false; }
}
// Si una consulta falla, confirmar que la sesión sigue siendo de administración.
async function revisarSesion() {
  if (!await esAdmin()) { await sb.auth.signOut(); volverAlIngreso("Su sesión venció o cambió. Entre de nuevo."); return false; }
  return true;
}
async function esAdmin() {
  const { data } = await sb.rpc("es_admin");
  return data === true;
}
$("f-login").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = ev.submitter; ocupado(btn, true);
  $("l-error").hidden = true;
  const { error } = await sb.auth.signInWithPassword({ email: $("l-correo").value.trim(), password: $("l-clave").value });
  if (error) { $("l-error").textContent = "Correo o contraseña incorrectos."; $("l-error").hidden = false; ocupado(btn, false); return; }
  if (!await esAdmin()) { await sb.auth.signOut(); $("l-error").textContent = "Esta cuenta no tiene permisos de administración."; $("l-error").hidden = false; ocupado(btn, false); return; }
  ocupado(btn, false);
  entrar();
});
$("b-salir").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });

/* ───────── Menú del usuario (abajo a la izquierda) ───────── */
function menuUsuario(abrir) {
  const b = $("b-usuario"), m = $("menu-usuario");
  if (abrir === undefined) abrir = m.hidden;
  m.hidden = !abrir;
  b.setAttribute("aria-expanded", String(abrir));
  if (abrir) $("b-salir").focus();
}
$("b-usuario").addEventListener("click", () => menuUsuario());
document.addEventListener("click", (ev) => { if (!$("menu-usuario").hidden && !ev.target.closest(".usuario")) menuUsuario(false); });
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && !$("menu-usuario").hidden) { menuUsuario(false); $("b-usuario").focus(); }
});

/* ───────── Grupos de área (plegables; se recuerda el estado) ───────── */
document.querySelectorAll(".grupo-cab").forEach((b) => {
  const clave = `ac_admin_grupo_${b.closest(".grupo").dataset.grupo}`;
  if (localStorage.getItem(clave) === "0") b.setAttribute("aria-expanded", "false");
  b.addEventListener("click", () => {
    const abierto = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", String(abierto));
    localStorage.setItem(clave, abierto ? "1" : "0");
  });
});

async function pintarUsuario() {
  const { data: { session } } = await sb.auth.getSession();
  const correo = session?.user?.email || "";
  let nombre = "";
  if (session) {
    const { data } = await sb.from("admins").select("nombre").eq("user_id", session.user.id).maybeSingle();
    nombre = data?.nombre || "";
  }
  const visible = nombre || correo.split("@")[0] || "Administración";
  $("u-nombre").textContent = visible;
  $("u-correo").textContent = correo;
  $("u-correo-menu").textContent = correo;
  $("u-iniciales").textContent = visible.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
}

async function entrar() {
  $("v-login").hidden = true; $("v-app").hidden = false;
  $("j-fecha").value = hoyISO();
  pintarUsuario();
  await cargarMaestros();
  irA(location.hash.slice(1) || "pendientes");
}
async function cargarMaestros() {
  const [c, cl, e, a, hs] = await Promise.all([
    sb.from("centros").select("id,cliente_id,nombre,direccion,lat,lng,radio_m,activo,coordenadas_confirmadas").order("nombre"),
    sb.from("clientes").select("id,nombre").order("nombre"),
    sb.from("empleadas").select("id,cedula,nombre,perfil,puesto,centro_habitual_id,activa,user_id").order("nombre"),
    sb.rpc("accesos_admin"),
    sb.from("horarios_habituales").select("empleada_id,centro_id,dias,hora_inicio,hora_fin,vigente_desde,vigente_hasta"),
  ]);
  datos.centros = c.data || []; datos.clientes = cl.data || []; datos.empleadas = e.data || []; datos.horarios = hs.data || [];
  datos.accesos = new Map((a.data || []).map((x) => [x.empleada_id, x]));
}
const centroPorId = (id) => datos.centros.find((c) => c.id === id);
const clientePorId = (id) => datos.clientes.find((c) => c.id === id);
const empleadaPorId = (id) => datos.empleadas.find((e) => e.id === id);

/* ───────── Navegación ───────── */
document.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => irA(b.dataset.vista)));
document.querySelectorAll("[data-recargar]").forEach((b) => b.addEventListener("click", async () => { await cargarMaestros(); pintarPendientes(); }));
function irA(v) {
  if (!["pendientes", "jornadas", "empleadas", "centros"].includes(v)) v = "pendientes";
  document.querySelectorAll("[data-vista]").forEach((b) => { if (b.dataset.vista === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  document.querySelectorAll(".vista").forEach((s) => { s.hidden = s.id !== `vista-${v}`; });
  history.replaceState(null, "", `#${v}`);
  ({ pendientes: pintarPendientes, jornadas: pintarJornadas, empleadas: pintarEmpleadas, centros: pintarCentros })[v]();
}

/* ───────── Pendientes ───────── */
const horarioDeJornada = (j) => Turnos.horarioDe(datos.horarios, j.empleada_id, j.centro_id, j.fecha);
// Abierta de un día anterior y fuera de su turno. Un turno nocturno en curso no es un pendiente.
function sinSalida(j) {
  if (j.estado !== "abierta" || j.fecha >= hoyISO()) return false;
  const ent = horaEfectiva(j.marcas.find((m) => m.tipo === "entrada"));
  return !ent || !Turnos.enCurso(j.fecha, ent, horarioDeJornada(j));
}
const otroDia = (ent, sal) => ent && sal && fmtDia(horaEfectiva(ent)) !== fmtDia(horaEfectiva(sal));
async function pintarPendientes() {
  const lista = $("pend-lista");
  const { data: js, error } = await sb.from("jornadas")
    .select("id,empleada_id,centro_id,fecha,estado,validacion,pendiente_paula,minutos_adicionales,motivo_adicional,marcas(id,tipo,registrada_en,hora_declarada,declarada,lat,lng,precision_m,distancia_m,selfie_path,validacion,wa_evidencias(foto_origen))")
    .is("revisada_en", null).order("creado_en", { ascending: false }).limit(200);
  if (error) { if (await revisarSesion()) lista.replaceChildren(h("p", { class: "vacio" }, "No se pudieron cargar los pendientes. Toque «Actualizar».")); return; }
  const pend = (js || []).filter((j) => j.validacion !== "verde" || sinSalida(j));
  const bloqueadas = datos.empleadas.filter((e) => datos.accesos.get(e.id)?.bloqueada);
  const total = pend.length + bloqueadas.length;
  $("n-pend").textContent = total; $("n-pend").hidden = !total;
  const filas = [...bloqueadas.map(filaBloqueada), ...pend.map(filaPendiente)];
  lista.replaceChildren(...(filas.length ? filas : [h("div", { class: "vacio" }, h("b", {}, "No hay pendientes"), "Todas las marcas están en orden.")]));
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
  const c = centroPorId(j.centro_id);
  const ent = j.marcas.find((m) => m.tipo === "entrada");
  const sal = j.marcas.find((m) => m.tipo === "salida");
  const abiertaVieja = sinSalida(j);

  let tipo = j.validacion, etiqueta, explica;
  const conGps = [ent, sal].find((m) => m && esNum(m.lat));
  if (abiertaVieja) { tipo = "abierta"; etiqueta = "Sin salida"; explica = `No marcó la salida el ${fmtDia(j.fecha + "T12:00:00-05:00")}. Ciérrela con la hora que confirme con ella o con el cliente.`; }
  else if (!c && porWhatsApp(j)) { etiqueta = "Sin centro"; explica = conGps ? "No había un centro cerca. Tiene ubicación:" : "No había un centro cerca, sin ubicación."; }
  else if (!c) { etiqueta = "Sin centro"; explica = conGps ? "Marcó «Mi centro no aparece». Tiene ubicación:" : "Marcó «Mi centro no aparece», sin ubicación."; }
  else if (!esNum(c.lat)) { etiqueta = "Centro sin ubicación"; explica = `${c.nombre} aún no tiene coordenadas.${conGps ? " Puede usar la ubicación de esta marca para el centro." : ""}`; }
  else {
    const partes = [];
    for (const m of [ent, sal]) {
      if (!m) continue;
      const q = m.tipo === "entrada" ? "Entrada" : "Salida";
      if (m.declarada) partes.push(`${q} declarada (sin foto) a las ${fmtHora(m.hora_declarada)}`);
      else if (m.distancia_m == null) partes.push(`${q} sin ubicación`);
      else if (m.validacion === "rojo") partes.push(`${q} a ${m.distancia_m} m de ${c.nombre} (precisión ±${Math.round(m.precision_m || 0)} m)`);
      else if (m.validacion === "amarillo") partes.push(`${q} en ${c.nombre}, que no estaba en su programación`);
    }
    etiqueta = j.validacion === "rojo" ? "Revisar" : "Para revisar";
    explica = partes.length ? partes.map((p) => p.endsWith(".") ? p : p + ".").join(" ") : "Revise la marca.";
  }
  if (j.minutos_adicionales > 0) explica += ` Tiempo adicional: ${j.minutos_adicionales}\u00a0min («${j.motivo_adicional}»).`;

  const cont = h("div", { class: "pend" },
    estadoChip(tipo, etiqueta),
    h("div", { class: "quien" }, h("b", {}, e ? e.nombre : "—"),
      h("small", {}, `${fmtDia(horaEfectiva(ent) || j.fecha)} · ${fmtHora(horaEfectiva(ent))} – ${sal ? fmtHora(horaEfectiva(sal)) + (otroDia(ent, sal) ? ` (${fmtDia(horaEfectiva(sal))})` : "") : "…"}`),
      h("small", {}, c ? c.nombre : "Sin centro"), origenDe(j) ? h("small", {}, origenDe(j)) : null),
    h("div", { class: "por" }, explica, conGps ? [" ", mapa(conGps.lat, conGps.lng), "."] : null),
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
      const hora = h("input", { type: "time", value: horarioDeJornada(j)?.hora_fin.slice(0, 5) || "14:30", "aria-label": "Hora de salida" });
      const dia = h("span", { class: "dia-salida", "aria-live": "polite" });
      const leer = () => Turnos.salidaDeclarada(j.fecha, hora.value, horaEfectiva(ent));
      const pintar = () => { dia.textContent = hora.value ? `Salida: ${fmtDia(leer().salida)}` : ""; };
      hora.addEventListener("input", pintar); pintar();
      formMotivo("Cerrar jornada", async (motivo) => {
        if (!hora.value) throw new Error("Escriba la hora de salida.");
        const { salida, error } = leer();
        if (error) throw new Error(error);
        await rpc("cerrar_jornada", { p_jornada_id: j.id, p_hora: salida.toISOString(), p_motivo: motivo });
      }, [hora, dia]);
    } }, "Cerrar con hora"));
  }
  if (!c) {
    acc.append(h("button", { class: "btn chico", type: "button", onclick: () => {
      const sel = h("select", { "aria-label": "Centro" }, h("option", { value: "" }, "Elija el centro…"), ...datos.centros.filter((x) => x.activo).map((x) => h("option", { value: x.id }, x.nombre)));
      formMotivo("Asignar", async (motivo) => { if (!sel.value) throw new Error("Elija un centro."); await rpc("asignar_centro", { p_jornada_id: j.id, p_centro_id: sel.value, p_motivo: motivo }); }, [sel]);
    } }, "Asignar a un centro"));
    if (conGps) acc.append(h("button", { class: "btn sec chico", type: "button", onclick: () => { irA("centros"); abrirFormCentro(null, { lat: conGps.lat, lng: conGps.lng }); } }, "Crear centro aquí"));
  } else if (!esNum(c.lat) && conGps) {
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
async function pintarJornadas() {
  const cuerpo = $("j-cuerpo");
  const { data, error } = await sb.from("jornadas")
    .select("id,empleada_id,centro_id,fecha,estado,validacion,minutos_adicionales,motivo_adicional,nota_revision,revisada_en,marcas(tipo,registrada_en,hora_declarada,declarada,wa_evidencias(foto_origen))")
    .eq("fecha", $("j-fecha").value).order("creado_en");
  if (error) { if (await revisarSesion()) cuerpo.replaceChildren(h("tr", {}, h("td", { colspan: "7" }, "No se pudieron cargar."))); return; }
  if (!data.length) { cuerpo.replaceChildren(h("tr", {}, h("td", { colspan: "7", class: "vacio" }, "No hay jornadas ese día."))); return; }
  cuerpo.replaceChildren(...data.map((j) => {
    const ent = j.marcas.find((m) => m.tipo === "entrada"), sal = j.marcas.find((m) => m.tipo === "salida");
    const horas = ent && sal ? ((new Date(horaEfectiva(sal)) - new Date(horaEfectiva(ent))) / 3600000) : null;
    const notas = [origenDe(j), j.minutos_adicionales ? `+${j.minutos_adicionales} min: ${j.motivo_adicional}` : "", sal?.declarada ? "salida declarada" : "", j.nota_revision || ""].filter(Boolean).join(" · ");
    return h("tr", {},
      h("td", {}, empleadaPorId(j.empleada_id)?.nombre || "—"),
      h("td", {}, centroPorId(j.centro_id)?.nombre || "Sin centro"),
      h("td", { class: "h" }, fmtHora(horaEfectiva(ent))),
      h("td", { class: "h" }, sal ? fmtHora(horaEfectiva(sal)) : "—", otroDia(ent, sal) ? h("small", {}, fmtDia(horaEfectiva(sal))) : null),
      h("td", { class: "num h" }, horas != null ? fmtDuracion(horas) : "—"),
      h("td", {}, j.estado === "abierta" ? estadoChip("abierta") : estadoChip(j.validacion, j.revisada_en && j.validacion !== "verde" ? "Revisada" : null)),
      h("td", {}, h("small", {}, notas || "")));
  }));
}

/* ───────── Empleadas ───────── */
$("b-nueva-emp").addEventListener("click", () => abrirFormEmpleada(null));
function textoAcceso(e) {
  const a = datos.accesos.get(e.id);
  if (!a) return "Sin código";
  if (a.bloqueada) return "Bloqueada";
  if (a.activada) return "Activa";
  if (a.codigo_vigente) return "Código entregado";
  return "Código vencido";
}
function pintarEmpleadas() {
  const cuerpo = $("emp-cuerpo");
  if (!datos.empleadas.length) { cuerpo.replaceChildren(h("tr", {}, h("td", { colspan: "7", class: "vacio" }, "Aún no hay empleadas. Cree la primera con «Nueva empleada»."))); return; }
  cuerpo.replaceChildren(...datos.empleadas.map((e) => h("tr", {},
    h("td", {}, h("b", {}, e.nombre), e.activa ? null : h("small", {}, "Inactiva")),
    h("td", {}, e.cedula), h("td", {}, e.perfil), h("td", {}, e.puesto === "movil" ? "Móvil" : "Fijo"),
    h("td", {}, centroPorId(e.centro_habitual_id)?.nombre || "—"),
    h("td", {}, textoAcceso(e)),
    h("td", { class: "acciones" },
      h("button", { class: "btn sec chico", type: "button", onclick: () => abrirFormEmpleada(e) }, "Editar"),
      h("button", { class: "btn chico", type: "button", onclick: async () => { await abrirFormEmpleada(e); await generarCodigo(e, $("emp-form")); } }, "Código de acceso")))));
}
async function generarCodigo(e, contenedor) {
  const { data, error } = await sb.rpc("generar_codigo", { p_empleada_id: e.id });
  if (error) { toast(errorTexto(error), "error"); return; }
  const nombre = e.nombre.split(" ")[0];
  const mensaje = `Hola ${nombre}, este es su acceso a la planilla digital de Action Clean:\n\n1. Abra este enlace en Chrome o Safari (no dentro de WhatsApp): ${URL_APP}\n2. Escriba su cédula y este código: *${data}*\n3. Cree un PIN de 6 números que solo usted conozca.\n\nEl código vence en 7 días.`;
  const caja = h("div", { class: "codigo" },
    h("div", {}, h("div", {}, `Código para ${e.nombre}`), h("b", {}, data), h("small", {}, "Vence en 7 días. Solo se muestra esta vez.")),
    h("button", { class: "btn chico", type: "button", onclick: async () => { await navigator.clipboard.writeText(mensaje); toast("Mensaje copiado. Péguelo en WhatsApp."); } }, "Copiar mensaje para WhatsApp"));
  contenedor.querySelector(".codigo")?.remove();
  contenedor.append(caja);
  await cargarMaestros();
  // En Pendientes no se repinta: la fila desaparecería con el código antes de copiarlo.
  if (!$("vista-empleadas").hidden) pintarEmpleadasSinForm();
}
function pintarEmpleadasSinForm() { const f = $("emp-form"); const abierto = !f.hidden; pintarEmpleadas(); f.hidden = !abierto; }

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
  partes.push(h("div", { class: "pie-panel" },
    h("button", { class: "btn sec", type: "button", onclick: () => { f.hidden = true; } }, "Cerrar"),
    e ? h("button", { class: "btn sec", type: "button", onclick: () => generarCodigo(e, f) }, "Generar código de acceso") : null,
    guardar));
  f.replaceChildren(...partes); f.hidden = false;
  f.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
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
$("b-nuevo-centro").addEventListener("click", () => abrirFormCentro(null));
function pintarCentros() {
  const cuerpo = $("centro-cuerpo");
  if (!datos.centros.length) { cuerpo.replaceChildren(h("tr", {}, h("td", { colspan: "6", class: "vacio" }, "Aún no hay centros. Cree el primero con «Nuevo centro»."))); return; }
  cuerpo.replaceChildren(...datos.centros.map((c) => h("tr", {},
    h("td", {}, h("b", {}, c.nombre), c.activo ? null : h("small", {}, "Inactivo")),
    h("td", {}, clientePorId(c.cliente_id)?.nombre || "—"),
    h("td", {}, c.direccion || "—"),
    h("td", {}, esNum(c.lat) ? estadoChip("verde", c.coordenadas_confirmadas ? "Confirmada" : "Registrada") : estadoChip("amarillo", "Sin ubicación")),
    h("td", { class: "num" }, `${c.radio_m} m`),
    h("td", { class: "acciones" }, h("button", { class: "btn sec chico", type: "button", onclick: () => abrirFormCentro(c) }, "Editar")))));
}
function abrirFormCentro(c, coordsIniciales) {
  const f = $("centro-form");
  const cliente = h("input", { list: "lista-clientes", value: clientePorId(c?.cliente_id)?.nombre || "", required: true, maxlength: "120", placeholder: "Escriba o elija" });
  const listaCl = h("datalist", { id: "lista-clientes" }, ...datos.clientes.map((x) => h("option", { value: x.nombre })));
  const nombre = h("input", { value: c?.nombre || "", required: true, maxlength: "120" });
  const direccion = h("input", { value: c?.direccion || "", maxlength: "200" });
  const ini = coordsIniciales || (c && esNum(c.lat) ? { lat: c.lat, lng: c.lng } : null);
  const ubic = h("input", { value: ini ? `${ini.lat}, ${ini.lng}` : "", placeholder: "Enlace de Google Maps o «6.2442, -75.5812»" });
  const lectura = h("span", { class: "ayuda" }, ini ? "Ubicación lista." : "Abra el sitio en Google Maps en el computador y copie la dirección de la barra del navegador, o escriba «latitud, longitud».");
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
    f.hidden = true; await cargarMaestros(); pintarCentros();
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
    h("div", { class: "pie-panel" }, h("button", { class: "btn sec", type: "button", onclick: () => { f.hidden = true; } }, "Cerrar"), guardar));
  f.hidden = false;
  f.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

iniciar();

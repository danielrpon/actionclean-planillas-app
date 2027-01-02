/* Intranet · Action Clean · ingreso, menú, Inicio y buscador.
   El menú muestra solo los módulos de cada perfil, pero quien protege los datos es la base (permisos por fila). */
"use strict";

const Intranet = (() => {
const MODULOS = {
  comercial: { obj: Comercial, vistas: { leads: "Leads de Beto", solicitudes: "Solicitudes" } },
  seleccion: { obj: Seleccion, vistas: { aspirantes: "Aspirantes" } },
  programacion: { obj: Programacion, vistas: { pendientes: "Pendientes", jornadas: "Jornadas", empleadas: "Empleadas", centros: "Centros" } },
};
const ROLES = { admin: "Administración", comercial: "Comercial", operaciones: "Operaciones", rrhh: "Recursos Humanos" };
const AREA = { comercial: "Comercial", programacion: "Programación", seleccion: "Selección" };
const DE_ROL = { admin: ["comercial", "seleccion", "programacion"], comercial: ["comercial"], operaciones: ["programacion"], rrhh: ["seleccion"] };
const NOMBRE = Object.assign({}, ...Object.values(MODULOS).map((m) => m.vistas));
const LLAVE = `ac-intranet-${ES_STAGING ? "staging" : "prod"}`, DESTINO = LLAVE + "-destino";
const TOPE_INICIO = 4, FRESCO = 60000;
const listos = new Set();   // módulos que ya trajeron sus datos
let ultima = null, yo = null, rol = null, mods = [], cargadoEn = 0;

const moduloDe = (v) => Object.keys(MODULOS).find((k) => v in MODULOS[k].vistas);
const vistaDe = (r) => /^lead=\d+$/.test(r) ? "leads" : /^aspirante=[0-9a-f-]{36}$/.test(r) ? "aspirantes" : /^pendiente=[0-9a-f-]{36}$/.test(r) ? "pendientes" : r;
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* navegación privada */ } };

/* ───────── Sesión ───────── */
async function iniciar() {
  $("pie-entorno").textContent = `${VERSION}${ES_STAGING ? " · " + ENT.nombre : ""}`;
  if (!ENT) { $("v-cargando").textContent = "Esta versión aún no está disponible."; return; }
  // Quien ya había entrado a los paneles anteriores no tiene que volver a entrar.
  const viejas = [`ac-planilla-admin-${ES_STAGING ? "staging" : "prod"}`, `ac-intranet-comercial-${ES_STAGING ? "staging" : "prod"}`];
  if (!leer(LLAVE)) { const s = viejas.map(leer).find(Boolean); if (s) guardar(LLAVE, s); }
  viejas.forEach((k) => guardar(k, null));

  const p = new URLSearchParams(location.hash.slice(1)), esIngreso = p.has("access_token") || p.has("error"), errUrl = p.get("error_description") || p.get("error");
  if (!esIngreso && location.hash.length > 1) guardar(DESTINO, location.hash.slice(1));
  sb = window.supabase.createClient(ENT.url, ENT.llave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: LLAVE } });
  sb.auth.onAuthStateChange((evento) => { if (evento === "SIGNED_OUT" && yo) mostrarIngreso("Su sesión se cerró. Entre de nuevo."); });
  const { data } = await sb.auth.getSession();
  if (esIngreso) history.replaceState(null, "", location.pathname + location.search);
  if (data.session) return entrar(data.session);
  mostrarIngreso(errUrl ? (/expired|invalid|denied/i.test(errUrl) ? "El enlace venció o ya se usó. Pida uno nuevo." : "No se pudo entrar con ese enlace. Pida uno nuevo.") : "");
}
function mostrarIngreso(texto) {
  yo = null; mods = []; listos.clear();
  document.body.dataset.sesion = "no"; $("v-cargando").hidden = true; $("v-login").hidden = false;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  Object.values(MODULOS).forEach((m) => m.obj.olvidar?.()); tandas.clear();
  // No dejar datos en pantalla de una sesión que terminó.
  $("vista-dinamica").replaceChildren(); for (const id of ["pend-lista", "j-cuerpo", "emp-cuerpo", "centro-cuerpo", "emp-form", "centro-form"]) $(id).replaceChildren();
  $("emp-form").hidden = $("centro-form").hidden = true;
  $("l-error").textContent = texto || ""; $("l-error").hidden = !texto;
}
const acceso = async () => { const { data, error } = await sb.rpc("mi_acceso"); return error ? null : data; };
async function entrar(session) {
  const a = await acceso();
  if (!a) {
    $("v-cargando").replaceChildren(h("span", {}, "No se pudo abrir la intranet. Revise su conexión. ", h("button", { class: "enlace", type: "button", onclick: () => location.reload() }, "Reintentar")));
    return;
  }
  if (!a.modulos.length) { await sb.auth.signOut({ scope: "local" }); return mostrarIngreso("Esta cuenta no tiene acceso a la intranet. Pídaselo a Administración."); }
  const correo = session.user.email || "";
  yo = { ...a, correo, nombre: a.nombre || correo.split("@")[0] };
  verComo(a.rol);
  $("como-zona").hidden = a.rol !== "admin"; $("como").value = a.rol;
  $("u-nombre").textContent = yo.nombre; $("u-correo-menu").textContent = correo;
  $("u-iniciales").textContent = yo.nombre.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join("");
  if (a.modulos.includes("programacion")) Programacion.alEntrar();
  const carga = cargarTodo();
  $("v-cargando").hidden = true; $("v-login").hidden = true; document.body.dataset.sesion = "si"; abrirNav(false);
  const destino = location.hash.slice(1) || leer(DESTINO) || "inicio"; guardar(DESTINO, null);
  // La pantalla sale de una vez; cada área aparece apenas llegan sus datos.
  ir(destino, true); await carga;
}
// Vista previa del menú de otro perfil (solo Administración). No cambia los permisos de quien mira.
function verComo(r) { rol = r; mods = DE_ROL[r].filter((m) => yo.modulos.includes(m)); $("u-rol").textContent = r === yo.rol ? ROLES[r] : `Viendo como ${ROLES[r]}`; }
async function cargarTodo() {
  cargadoEn = Date.now();
  await Promise.all(yo.modulos.map(async (m) => {
    const nuevo = !listos.has(m); await MODULOS[m].obj.cargar(); if (!yo) return; listos.add(m);
    if (!nuevo) return;
    const v = vistaDe(location.hash.slice(1) || "inicio"); v === "inicio" || moduloDe(v) === m ? pintar() : contadores();
  }));
}
// Si una consulta falla: ¿es la conexión o la persona ya no tiene permiso?
async function revisarSesion() {
  const a = await acceso(); if (!a || a.modulos.length) return true;
  await sb.auth.signOut({ scope: "local" }); mostrarIngreso("Su acceso cambió. Entre de nuevo o hable con Administración."); return false;
}
$("f-login").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const correo = $("l-correo").value.trim().toLowerCase(), err = $("l-error"), zona = $("l-enviado"), btn = $("b-enviar");
  const falla = (t) => { err.textContent = t; err.hidden = false; };
  err.hidden = true; zona.hidden = true;
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(correo)) { falla("Escriba un correo válido, por ejemplo nombre@actionclean.co."); $("l-correo").focus(); return; }
  btn.disabled = true;
  const { error } = await sb.auth.signInWithOtp({ email: correo, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
  btn.disabled = false;
  const m = error?.message || "";
  if (/rate|seconds|security purposes/i.test(m)) return falla("Ya se envió un enlace hace poco. Espere unos minutos y vuelva a pedirlo.");
  // Mismo mensaje exista o no el correo: así nadie averigua quién tiene cuenta.
  if (error && !/signups? not allowed|not found/i.test(m)) return falla("No se pudo enviar el enlace. Intente de nuevo o avise a Administración.");
  zona.replaceChildren(`Si ${correo} tiene acceso, le llega un enlace en unos minutos. Ábralo en este mismo equipo y navegador.`); zona.hidden = false;
});
$("b-salir").addEventListener("click", async () => { yo = null; Seleccion.olvidar(); try { sessionStorage.clear(); } catch { /* sin almacenamiento */ } await sb.auth.signOut({ scope: "local" }); location.replace(location.pathname); });

/* ───────── Navegación ───────── */
history.scrollRestoration = "manual";
const alturas = {};   // por dónde iba cada lista
function ir(r, reemplazar) {
  if (!Programacion.soltar()) return;
  if (ultima) alturas[ultima] = scrollY;
  if (location.hash !== "#" + r) history[reemplazar ? "replaceState" : "pushState"](null, "", "#" + r);
  llegar();
}
// Al volver de una ficha, la lista queda donde estaba y muestra cuál se acaba de ver.
function llegar() {
  const antes = (ultima || "").slice(1), r = location.hash.slice(1) || "inicio", volvio = antes.includes("=") && vistaDe(antes) === r;
  if (!r.includes("=") && !volvio) tandas.clear();
  elToast.hidden = true; abrirNav(false); pintar(); scrollTo(0, volvio ? alturas["#" + r] || 0 : 0); $("main").focus({ preventScroll: true });
  const fila = volvio && document.querySelector(`#vista-dinamica tr[data-id="${antes.split("=")[1]}"]`);
  if (fila) { fila.classList.add("recien"); fila.scrollIntoView({ block: "nearest" }); }
}
$("saltar").addEventListener("click", (ev) => { ev.preventDefault(); $("main").focus(); });
function pintar() {
  if (!yo) return;
  let r = location.hash.slice(1) || "inicio", v = vistaDe(r);
  if (v !== "inicio" && !(v in NOMBRE)) { r = v = "inicio"; history.replaceState(null, "", "#inicio"); }
  ultima = location.hash;
  const m = moduloDe(v), permitido = v === "inicio" || mods.includes(m);
  contadores();
  document.querySelectorAll(".nav-item").forEach((b) => b.dataset.vista === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  const espera = permitido && m && !listos.has(m), fija = permitido && m === "programacion" && !espera;
  document.querySelectorAll(".vista").forEach((s) => { s.hidden = !(fija && s.id === "vista-" + v); });
  const din = $("vista-dinamica"); din.hidden = fija;
  if (fija) { din.replaceChildren(); Programacion.pintar(v, r); }
  else if (espera) din.replaceChildren(h("header", { class: "cab" }, h("h1", {}, NOMBRE[v])), huesos());
  else conservarFoco(din, () => din.replaceChildren(...(!permitido ? vSinAcceso() : v === "inicio" ? vInicio() : MODULOS[m].obj.vista(r)).flat().filter(Boolean)));
  document.title = `${v === "inicio" ? "Inicio" : NOMBRE[v]} · Intranet · Action Clean`;
  din.classList.toggle("en-inicio", v === "inicio");
  if (v === "inicio" && Date.now() - cargadoEn > FRESCO) refrescar();
}
async function refrescar() {
  cargadoEn = Date.now(); await cargarTodo();
  if (yo && (location.hash.slice(1) || "inicio") === "inicio") pintar();
}
const tareas = () => mods.filter((m) => listos.has(m)).flatMap((m) => MODULOS[m].obj.tareas()).sort((a, b) => ORDEN_U[a.e] - ORDEN_U[b.e]);
function contadores() {
  if (!yo) return;
  const ts = tareas();
  document.querySelectorAll(".grupo[data-modulo]").forEach((g) => { g.hidden = !mods.includes(g.dataset.modulo); });
  document.querySelectorAll(".nav-item").forEach((b) => {
    const k = b.dataset.vista, mias = k === "inicio" ? ts : ts.filter((x) => x.k === k);
    let c = b.querySelector(".cnt"); if (!c) { c = h("span", { class: "cnt" }); b.append(c); }
    c.textContent = mias.length; c.hidden = !mias.length; c.classList.toggle("suave", !mias.some((x) => x.e === "rojo"));
    c.setAttribute("aria-label", `${mias.length} ${mias.length === 1 ? "pendiente" : "pendientes"}`);
  });
}
document.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => ir(b.dataset.vista)));
for (const ev of ["hashchange", "popstate"]) addEventListener(ev, () => { if (!yo || location.hash === ultima) return; if (!Programacion.soltar()) return history.pushState(null, "", ultima); if (ultima) alturas[ultima] = scrollY; llegar(); });

/* ───────── Inicio ───────── */
function flecha() {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), q = document.createElementNS("http://www.w3.org/2000/svg", "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ico flecha"); s.setAttribute("aria-hidden", "true"); q.setAttribute("d", "m9 6 6 6-6 6"); s.append(q); return s;
}
const filaTarea = (x) => h("li", {}, h("button", { type: "button", class: "tarea-fila", onclick: () => ir(x.ruta) },
  h("span", { class: "tf-txt" }, h("b", {}, x.titulo), h("span", { class: "tf-det" }, x.detalle)), h("span", { class: "estado", dataset: { e: x.e } }, x.accion), flecha()));
// Cuánto hay de cada tipo de trabajo: tocar un grupo abre la lista ya filtrada.
function grupos(mias, primera) {
  const G = new Map(); for (const x of mias) { const g = G.get(x.accion) || G.set(x.accion, { n: 0, urg: 0, x }).get(x.accion); g.n++; if (x.e === "rojo") g.urg++; }
  return h("div", { class: "tipos" }, [...G].map(([t, g]) => h("button", { type: "button", class: "tipo", onclick: () => { g.x.filtrar?.(); ir(primera); } }, h("b", {}, g.n), h("span", {}, t), g.urg > 0 && h("small", {}, g.urg === g.n ? (g.n === 1 ? "urgente" : "todas urgentes") : plural(g.urg, "urgente", "urgentes")))));
}
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
function vInicio() {
  const hoy = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const ts = tareas(), urg = ts.filter((x) => x.e === "rojo").length, fallos = mods.filter((m) => listos.has(m) && MODULOS[m].obj.fallo());
  return [h("header", { class: "cab" }, h("div", {}, h("h1", {}, "Inicio"), h("p", { class: "sub" }, `${hoy.charAt(0).toUpperCase() + hoy.slice(1)} · ${yo.nombre}`),
    ts.length > 0 && h("p", { class: "sub" }, `${plural(ts.length, "pendiente", "pendientes")}${urg ? `, ${plural(urg, "urgente", "urgentes")}` : ""}. De lo más urgente a lo que puede esperar.`))),
    fallos.length > 0 && h("p", { class: "nota mal" }, `No se pudo cargar ${fallos.map((m) => AREA[m]).join(" ni ")}. `, h("button", { class: "enlace", type: "button", onclick: refrescar }, "Reintentar")),
    // Una lista por área: así los leads no esconden las marcas, ni al revés.
    h("div", { class: "bandejas" }, [...mods].reverse().map((m) => {
      const mias = ts.filter((x) => moduloDe(x.k) === m), t = AREA[m], primera = Object.keys(MODULOS[m].vistas)[0];
      if (!listos.has(m)) return h("section", { class: "bandeja" }, h("div", { class: "bandeja-cab" }, h("h2", {}, t)), huesos(3));
      if (MODULOS[m].obj.fallo()) return null;
      return h("section", { class: "bandeja", "aria-labelledby": "t-" + m }, h("div", { class: "bandeja-cab" }, h("h2", { id: "t-" + m }, t), h("span", { class: "detalle" }, mias.length ? plural(mias.length, "pendiente", "pendientes") : "")),
        mias.length > TOPE_INICIO && grupos(mias, primera),
        h("ol", { class: "tareas-lista" }, mias.length ? mias.slice(0, TOPE_INICIO).map(filaTarea) : h("li", { class: "vacio" }, h("b", {}, "Nada pendiente por ahora"), "Cuando algo necesite su acción, aparece aquí."),
          mias.length > TOPE_INICIO && h("li", {}, h("button", { class: "enlace tarea-mas", type: "button", onclick: () => { MODULOS[m].obj.general(); ir(primera); } }, `Ver los ${mias.length} en ${NOMBRE[primera]}`))));
    }))];
}
function vSinAcceso() { return [h("div", { class: "vacio" }, h("b", {}, "Su perfil no incluye esta sección"), "Si la necesita, pídala a Administración. ", h("a", { href: "#inicio" }, "Volver a Inicio"))]; }

/* ───────── Buscador (Ctrl K o /) ───────── */
const dlg = $("buscador"), q = $("q"), res = $("resultados");
let items = [], activo = 0, fuentes = [];
function armarFuentes() {
  const L = [{ g: "Ir a", t: "Inicio", ruta: "inicio" }];
  for (const m of mods) for (const [v, t] of Object.entries(MODULOS[m].vistas)) L.push({ g: "Ir a", t, d: AREA[m], ruta: v });
  for (const m of mods) L.push(...MODULOS[m].obj.buscables());
  return L.map((x) => ({ ...x, n: norm([x.t, x.d, x.k].join(" ")) }));
}
function marcar(i) {
  if (!items.length) return;
  activo = (i + items.length) % items.length;
  res.querySelectorAll(".res-item").forEach((el) => el.setAttribute("aria-selected", String(el.id === "r" + activo)));
  $("r" + activo).scrollIntoView({ block: "nearest" }); q.setAttribute("aria-activedescendant", "r" + activo);
}
function elegir(i) { const x = items[i]; if (!x) return; dlg.close(); x.run ? x.run() : ir(x.ruta); }
function filtrar() {
  const v = norm(q.value).trim(), palabras = v.split(/\s+/), lista = v ? fuentes.filter((x) => palabras.every((p) => x.n.includes(p))) : fuentes.filter((x) => x.g === "Ir a");
  const grupos = ["Ir a", "Aspirantes", "Empleadas", "Centros", "Leads", "Solicitudes"].map((g) => [g, lista.filter((x) => x.g === g).slice(0, v ? 6 : 10)]).filter(([, l]) => l.length);
  items = grupos.flatMap(([, l]) => l); activo = 0;
  res.replaceChildren(...(items.length ? grupos.map(([g, l]) => h("div", { class: "res-grupo", role: "group", "aria-label": g }, h("p", { class: "res-cab", "aria-hidden": "true" }, g),
    l.map((x) => { const i = items.indexOf(x); return h("div", { class: "res-item", id: "r" + i, role: "option", "aria-selected": String(i === 0), onclick: () => elegir(i), onpointermove: () => { if (activo !== i) marcar(i); } }, h("b", {}, x.t), x.d && h("small", {}, x.d)); })))
    : [h("p", { class: "res-vacio" }, `Nada coincide con "${q.value.trim()}". Pruebe con ${guiaBuscar()}.`)]));
  if (items.length) q.setAttribute("aria-activedescendant", "r0"); else q.removeAttribute("aria-activedescendant");
}
const BUSCA = { comercial: "lead, celular o cotización", seleccion: "aspirante, documento o celular", programacion: "empleada, cédula o centro" };
const guiaBuscar = () => mods.length === 1 ? BUSCA[mods[0]] : "el nombre, el celular o el número de la cotización";
function abrirBuscador() { if (!Programacion.soltar()) return; q.placeholder = mods.length === 1 ? BUSCA[mods[0]].replace(/^./, (x) => x.toUpperCase()) : "Nombre, centro, celular o cotización"; abrirNav(false); menuU(false); fuentes = armarFuentes(); q.value = ""; filtrar(); dlg.showModal(); q.focus(); }
q.addEventListener("input", filtrar);
q.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); marcar(activo + 1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); marcar(activo - 1); }
  else if (e.key === "Enter") { e.preventDefault(); elegir(activo); }
});
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
$("b-cerrar-buscador").addEventListener("click", () => dlg.close());
document.querySelectorAll("[data-buscar]").forEach((b) => b.addEventListener("click", abrirBuscador));
$("atajo").textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

/* ───────── Menú en celular (cajón) y menú del usuario ───────── */
/* Menú plegado: solo íconos, para dar espacio a las listas. Se recuerda en este equipo. */
function plegar(v) {
  document.body.toggleAttribute("data-plegado", v); guardar(LLAVE + "-menu", v ? "1" : null);
  const b = $("b-plegar"); b.setAttribute("aria-pressed", String(v)); b.setAttribute("aria-label", v ? "Abrir el menú completo" : "Plegar el menú"); b.title = b.getAttribute("aria-label");
  document.querySelectorAll(".nav-item").forEach((x) => { x.title = v ? x.querySelector(".txt").textContent : ""; });
}
$("b-plegar").addEventListener("click", () => plegar(!document.body.hasAttribute("data-plegado")));
plegar(leer(LLAVE + "-menu") === "1");
const nav = $("nav"), velo = $("velo"), bMenu = $("b-menu"), bU = $("b-usuario"), mU = $("menu-usuario"), cel = matchMedia("(max-width: 760px)");
function abrirNav(v) {
  nav.toggleAttribute("data-abierto", v); velo.hidden = !v; bMenu.setAttribute("aria-expanded", String(v));
  if (!v && cel.matches && nav.contains(document.activeElement)) bMenu.focus();
  nav.inert = cel.matches && !v;
  if (v) nav.querySelector(".nav-item").focus({ focusVisible: false });
}
function menuU(v) { mU.hidden = !v; bU.setAttribute("aria-expanded", String(v)); }
cel.addEventListener("change", () => abrirNav(false));
bMenu.addEventListener("click", () => abrirNav(!nav.hasAttribute("data-abierto")));
velo.addEventListener("click", () => abrirNav(false));
bU.addEventListener("click", () => menuU(mU.hidden));
$("como").addEventListener("change", (e) => { verComo(e.target.value); menuU(false); ir("inicio"); toast(rol === yo.rol ? "De vuelta en su perfil." : `Así ve el menú ${ROLES[rol]}.`); });
document.addEventListener("click", (e) => { if (!mU.hidden && !mU.contains(e.target) && !bU.contains(e.target)) menuU(false); });
document.addEventListener("keydown", (e) => {
  if (!yo) return;
  const escribe = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); dlg.open ? dlg.close() : abrirBuscador(); }
  else if (e.key === "/" && !escribe && !dlg.open) { e.preventDefault(); abrirBuscador(); }
  else if (e.key === "Escape" && !dlg.open) { if (!mU.hidden) { menuU(false); bU.focus(); } else if (nav.hasAttribute("data-abierto")) abrirNav(false); }
});

return { iniciar, ir, pintar, contadores, revisarSesion };
})();
Intranet.iniciar();

/* Planilla digital · Action Clean · reglas de turno compartidas por la app y la administración.
   La fecha de una jornada es la de su ENTRADA; un turno nocturno termina al día siguiente.
   Colombia no tiene horario de verano: el desfase siempre es -05:00. */
"use strict";

const Turnos = (() => {
  const HORA = 3600000;
  const MARGEN_CON_HORARIO = 4 * HORA;   // después de la hora de fin, aún puede marcar la salida en vivo
  const MAXIMO_SIN_HORARIO = 14 * HORA;  // sin horario, hasta aquí se asume que sigue trabajando
  const MAXIMO_DECLARADO = 16 * HORA;    // una salida declarada más larga suele ser un error de a. m./p. m.

  const instante = (fecha, hora) => new Date(`${fecha}T${hora.slice(0, 5)}:00-05:00`);
  const masUnDia = (d) => new Date(d.getTime() + 24 * HORA);
  const diaSemana = (fecha) => new Date(`${fecha}T12:00:00Z`).getUTCDay() || 7; // ISO: 1 = lunes … 7 = domingo
  const cruzaMedianoche = (ini, fin) => fin.slice(0, 5) < ini.slice(0, 5);

  // Horario que aplica a una jornada: el del día en que ENTRÓ, no el de hoy.
  function horarioDe(horarios, empleadaId, centroId, fecha) {
    const dia = diaSemana(fecha);
    return (horarios || []).find((h) => h.empleada_id === empleadaId && h.centro_id === centroId && h.dias.includes(dia)
      && h.vigente_desde <= fecha && (!h.vigente_hasta || h.vigente_hasta >= fecha)) || null;
  }
  function finDe(fecha, h) {
    const f = instante(fecha, h.hora_fin);
    return cruzaMedianoche(h.hora_inicio, h.hora_fin) ? masUnDia(f) : f;
  }
  // ¿Sigue trabajando, o se le olvidó marcar la salida?
  function enCurso(fecha, entrada, h, ahora = new Date()) {
    const ent = new Date(entrada);
    const fin = h && finDe(fecha, h);
    const limite = fin && ent < fin ? fin.getTime() + MARGEN_CON_HORARIO : ent.getTime() + MAXIMO_SIN_HORARIO;
    return ahora.getTime() <= limite;
  }
  // Hora de salida dicha de memoria: si no es posterior a la entrada, es del día siguiente.
  function salidaDeclarada(fecha, hora, entrada, ahora = new Date()) {
    const ent = new Date(entrada);
    let sal = instante(fecha, hora);
    if (sal <= ent) sal = masUnDia(sal);
    let error = "";
    if (sal - ent > MAXIMO_DECLARADO) error = `Revise la hora: serían ${Math.floor((sal - ent) / HORA)} horas de trabajo.`;
    else if (sal > ahora) error = "Esa hora todavía no ha pasado.";
    return { salida: sal, error };
  }
  return { horarioDe, finDe, enCurso, salidaDeclarada, cruzaMedianoche };
})();
if (typeof module !== "undefined") module.exports = Turnos;

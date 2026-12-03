const estado = document.getElementById('estado');
const formulario = document.getElementById('formulario');
const entrada = document.getElementById('entrada');
const boton = document.getElementById('boton');
const botonPrueba = document.getElementById('prueba');
const errorPregunta = document.getElementById('error-pregunta');
const selectOpenai = document.getElementById('perfilOpenai');
const selectMistral = document.getElementById('perfilMistral');
const chat = document.getElementById('chat');
const errorDebate = document.getElementById('error-debate');
const zonaSintesis = document.getElementById('zona-sintesis');
const sintesis = document.getElementById('sintesis');
const contador = document.getElementById('contador');
const anterior = document.getElementById('anterior');
const siguiente = document.getElementById('siguiente');
const reproducir = document.getElementById('reproducir');
const pausar = document.getElementById('pausar');
const radiosFiltro = document.querySelectorAll('input[name="filtro"]');

const TURNOS = 5;
const PASO = 3000; //ms entre turnos al reproducir
const NOMBRES = { openai: 'Toretto', mistral: 'Brian', deepseek: 'Mia' };

let perfilesPorId = {}; //id -> { nombre, descripcion }
let ultimaPeticion = null; //para reintentar con la misma pregunta y personalidades
let debate = null; //respuesta de /api/debate o debate de prueba
let posicion = 0; //intervenciones visibles que se muestran
let filtro = 'todos';
let temporizador = null;
let ocupado = false;

//---avatares---

//identidad de cada avatar: la skin va en el html, la redondez de cabeza aqui
const ROBOTS = {
  openai: { redondez: 25 },
  mistral: { redondez: 95 },
  deepseek: { redondez: 60 }
};
const estrecha = window.matchMedia('(max-width: 560px)');
const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');

//mismo tamano para los tres, mas pequenos en pantalla estrecha
function ajustarRobots() {
  for (const id of Object.keys(ROBOTS)) {
    const robot = document.getElementById('robot-' + id);
    robot.setAttribute('size', estrecha.matches ? '60' : '96');
    robot.setAttribute('motion', sinMovimiento.matches ? 'reduce' : 'auto');
  }
  //al cambiar el ancho el turno actual sigue a la vista
  chat.scrollTop = chat.scrollHeight;
}

//lo llama el script module cuando boopface ya esta definido
window.prepararRobots = function () {
  for (const [id, config] of Object.entries(ROBOTS)) {
    const robot = document.getElementById('robot-' + id);
    if (typeof robot.setHeadRoundness === 'function') robot.setHeadRoundness(config.redondez);
  }
  ajustarRobots();
};
estrecha.addEventListener('change', ajustarRobots);
sinMovimiento.addEventListener('change', ajustarRobots);

//resalta el avatar del turno visible y atenua los demas; null quita el resaltado
function resaltar(activo) {
  for (const id of Object.keys(ROBOTS)) {
    const figura = document.getElementById('fig-' + id);
    figura.classList.toggle('activo', id === activo);
    figura.classList.toggle('atenuado', !!activo && id !== activo);
  }
}

//accion sobre un avatar; si boopface no ha cargado no pasa nada
function gesto(id, accion, opciones) {
  const robot = document.getElementById('robot-' + id);
  if (!robot || typeof robot.play !== 'function') return;
  try {
    let resultado;
    if (accion === 'esperar') resultado = robot.startWaiting(opciones);
    else if (accion === 'parar') resultado = robot.stopWaiting();
    else if (accion === 'reposo') resultado = robot.reset();
    else resultado = robot.play(accion);
    Promise.resolve(resultado).catch(() => {});
  } catch {
    //una animacion fallida no debe romper el debate
  }
}

//---textos---

function nombrePerfil(id) {
  if (id === 'moderadora') return 'Moderadora';
  return (perfilesPorId[id] && perfilesPorId[id].nombre) || id;
}

//descripcion bajo cada select y personalidad bajo cada avatar
function actualizarPerfiles() {
  document.getElementById('desc-openai').textContent = perfilesPorId[selectOpenai.value]?.descripcion || '';
  document.getElementById('desc-mistral').textContent = perfilesPorId[selectMistral.value]?.descripcion || '';
  document.getElementById('cap-openai').textContent = nombrePerfil(selectOpenai.value);
  document.getElementById('cap-mistral').textContent = nombrePerfil(selectMistral.value);
}

//parrafo de texto, textContent evita que se ejecute html
function parrafo(clase, texto) {
  const p = document.createElement('p');
  if (clase) p.className = clase;
  p.textContent = texto;
  return p;
}

//indicador de carga con tres puntos
function cargando(texto) {
  const caja = document.createElement('div');
  caja.className = 'puntos';
  caja.append(parrafo('', texto));
  for (let i = 0; i < 3; i++) caja.append(document.createElement('span'));
  return caja;
}

//---navegacion: la misma para el debate real y el modo prueba---

function visibles() {
  if (!debate) return [];
  return filtro === 'todos' ? debate.turnos : debate.turnos.filter((item) => item.modelo === filtro);
}

//burbuja de una intervencion: quien habla, personalidad, turno y expresion
function crearIntervencion(item, actual) {
  const mensaje = document.createElement('article');
  mensaje.className = 'mensaje ' + item.modelo + (actual ? ' actual' : '');

  const info = document.createElement('div');
  info.className = 'info';
  const autor = document.createElement('span');
  autor.textContent = NOMBRES[item.modelo] + ' · ' + nombrePerfil(item.personalidad);
  const numero = document.createElement('span');
  numero.textContent = 'turno ' + item.turno + '/' + debate.total + ' · ' + item.expresion;
  info.append(autor, numero);

  mensaje.append(info, parrafo('', item.texto));
  return mensaje;
}

//muestra el turno de la posicion actual y su avatar hace la expresion de ese turno
function mostrarTurno() {
  const lista = visibles();
  posicion = Math.min(Math.max(posicion, lista.length ? 1 : 0), lista.length);

  if (!lista.length) {
    chat.replaceChildren(parrafo('vacio', debate ? 'No hay intervenciones con este filtro.' : 'Aún no hay intervenciones.'));
  } else {
    chat.replaceChildren(...lista.slice(0, posicion).map((item, i) => crearIntervencion(item, i === posicion - 1)));
    chat.scrollTop = chat.scrollHeight;
  }

  contador.textContent = 'Turno ' + posicion + ' de ' + lista.length;
  const actual = lista[posicion - 1];
  resaltar(actual ? actual.modelo : null);

  if (actual) {
    //lo oye el lector de pantalla, no se ve
    const oculto = document.createElement('span');
    oculto.className = 'solo-lector';
    oculto.textContent = ': ' + NOMBRES[actual.modelo] + ', ' + nombrePerfil(actual.personalidad);
    contador.append(oculto);
    //siempre la expresion del turno que se ve, tambien al retroceder
    gesto(actual.modelo, actual.expresion);
  }
  actualizarControles();
}

function irA(nueva) {
  posicion = nueva;
  mostrarTurno();
}

function avanzar() {
  if (posicion < visibles().length) irA(posicion + 1);
  if (posicion >= visibles().length) pararReproduccion();
}

function retroceder() {
  if (posicion > 1) irA(posicion - 1);
}

function empezarReproduccion() {
  if (!debate || temporizador) return;
  //si ya estaba al final empieza desde el principio
  if (posicion >= visibles().length) irA(1);
  temporizador = setInterval(avanzar, PASO);
  actualizarControles();
}

function pararReproduccion() {
  clearInterval(temporizador);
  temporizador = null;
  actualizarControles();
}

//el coche del fondo se levanta y enciende las luces mientras hay debate (fondo.js)
function marcarDebate() {
  document.body.classList.toggle('debatiendo', ocupado || !!temporizador);
}

//botones activos o no segun el estado; el foco nunca se queda en un boton desactivado
function actualizarControles() {
  marcarDebate();
  const total = visibles().length;
  anterior.disabled = !debate || posicion <= 1;
  siguiente.disabled = !debate || posicion >= total;
  reproducir.disabled = !debate || !!temporizador || total === 0;
  pausar.disabled = !temporizador;
  radiosFiltro.forEach((radio) => { radio.disabled = !debate; });

  const enfocado = document.activeElement;
  if (enfocado && enfocado.disabled) {
    const alternativa = [pausar, reproducir, siguiente, anterior].find((b) => !b.disabled);
    (alternativa || chat).focus();
  }
}

//al cambiar el filtro se mantiene el punto del debate en el que se estaba
function cambiarFiltro(nuevo) {
  const actual = visibles()[posicion - 1];
  const indice = actual ? debate.turnos.indexOf(actual) : 0;
  filtro = nuevo;
  posicion = visibles().filter((item) => debate.turnos.indexOf(item) <= indice).length || 1;
  mostrarTurno();
}

//---peticiones al servidor---

//devuelve { ok, datos }; los fallos de red tambien llevan la fase
async function pedir(url, body, fase) {
  try {
    const respuesta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const datos = await respuesta.json().catch(() => ({
      error: 'respuesta no válida del servidor (HTTP ' + respuesta.status + ')',
      detalle: respuesta.status === 504 ? 'el servidor ha tardado demasiado' : '',
      fase: fase
    }));
    return { ok: respuesta.ok, datos: datos };
  } catch {
    return { ok: false, datos: { error: 'no se puede conectar con el servidor', fase: fase } };
  }
}

//mensaje de error con la fase que fallo y boton reintentar
function mostrarError(contenedor, datos, reintentar) {
  const caja = document.createElement('div');
  caja.className = 'error';

  let titulo = 'Error en la fase de ' + (datos.fase === 'moderacion' ? 'moderación' : 'debate');
  if (datos.proveedor) titulo += ' · ' + datos.proveedor;
  if (datos.turno) titulo += ' · turno ' + datos.turno;
  const cabecera = document.createElement('strong');
  cabecera.textContent = titulo;

  const texto = datos.detalle ? datos.error + ': ' + datos.detalle : datos.error;
  const repetir = document.createElement('button');
  repetir.type = 'button';
  repetir.className = 'boton';
  repetir.textContent = 'Reintentar';
  repetir.addEventListener('click', () => {
    contenedor.replaceChildren();
    reintentar();
  });

  caja.append(cabecera, parrafo('', texto), repetir);
  contenedor.replaceChildren(caja);
  repetir.focus();
}

function bloquear(valor) {
  ocupado = valor;
  entrada.disabled = valor;
  boton.disabled = valor;
  botonPrueba.disabled = valor;
  selectOpenai.disabled = valor;
  selectMistral.disabled = valor;
  formulario.setAttribute('aria-busy', String(valor));
  marcarDebate();
}

//apartado con titulo y lista dentro de la sintesis
function apartado(titulo, elementos) {
  const seccion = document.createElement('section');
  const cabecera = document.createElement('h3');
  cabecera.textContent = titulo;
  seccion.append(cabecera);

  if (Array.isArray(elementos)) {
    const lista = document.createElement('ul');
    for (const texto of elementos.length ? elementos : ['(ninguno)']) {
      const item = document.createElement('li');
      item.textContent = texto;
      lista.append(item);
    }
    seccion.append(lista);
  } else {
    seccion.append(parrafo('', elementos || '(sin cuestión abierta)'));
  }
  return seccion;
}

function pintarSintesis(moderacion) {
  if (moderacion.textoBruto) {
    //no llego json valido, se muestra tal cual
    sintesis.replaceChildren(apartado('Síntesis (texto sin formato)', moderacion.textoBruto));
    return;
  }
  sintesis.replaceChildren(
    apartado('Acuerdos', moderacion.acuerdos || []),
    apartado('Desacuerdos', moderacion.desacuerdos || []),
    apartado('Cuestión abierta', moderacion.cuestionAbierta)
  );
}

//lleva la vista a la conclusion; sin animacion si el sistema pide movimiento reducido
function irASintesis() {
  zonaSintesis.scrollIntoView({ behavior: sinMovimiento.matches ? 'auto' : 'smooth', block: 'start' });
}

//todo a cero antes de otro debate: turno, filtro, reproduccion y avatares
function reiniciar() {
  pararReproduccion();
  debate = null;
  posicion = 0;
  filtro = 'todos';
  radiosFiltro.forEach((radio) => { radio.checked = radio.value === 'todos'; });
  errorDebate.replaceChildren();
  sintesis.replaceChildren(parrafo('vacio', 'La conclusión aparecerá cuando termine el debate.'));
  //ningun avatar se queda esperando de un debate anterior
  for (const id of Object.keys(ROBOTS)) gesto(id, 'reposo');
  mostrarTurno();
}

//fase 1: debate entre openai y mistral
async function iniciarDebate(peticion) {
  reiniciar();
  ultimaPeticion = peticion;
  bloquear(true);
  estado.textContent = 'Generando el debate: Toretto y Brian intervienen 5 veces cada uno...';
  chat.replaceChildren(cargando('debatiendo...'));
  gesto('openai', 'esperar');
  gesto('mistral', 'esperar');

  const { ok, datos } = await pedir('/api/debate', peticion, 'debate');
  gesto('openai', 'parar');
  gesto('mistral', 'parar');

  if (!ok) {
    if (datos.proveedor) gesto(datos.proveedor, 'failure');
    mostrarTurno();
    estado.textContent = 'Error en la fase de debate';
    bloquear(false);
    mostrarError(errorDebate, { fase: 'debate', ...datos }, () => iniciarDebate(ultimaPeticion));
    return;
  }

  debate = { ...datos, total: TURNOS };
  irA(1);
  empezarReproduccion();
  await moderar();
}

//log en la consola con el mismo formato que el del servidor
function log(proveedor, fase, estadoLog, inicio) {
  const hora = new Date().toTimeString().slice(0, 8);
  const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
  console.log('[' + hora + '] ' + proveedor.padEnd(7) + ' ' + fase + ' ' + estadoLog + ' ' + segundos + 's');
}

//fase 2: sintesis de deepseek; el navegador llama directo a ollama
//se puede repetir sola sin rehacer el debate
async function moderar() {
  bloquear(true);
  estado.textContent = 'Mia está preparando la conclusión...';
  const aviso = cargando('Mia está preparando la conclusión...');
  sintesis.replaceChildren(aviso);
  gesto('deepseek', 'esperar');

  const nombres = { openai: nombrePerfil(debate.perfiles.openai), mistral: nombrePerfil(debate.perfiles.mistral) };
  const mensajes = Moderacion.crearMensajes(debate.pregunta, debate.turnos, nombres);
  const inicio = Date.now();
  let bruto = '';

  try {
    for await (const trozo of streamReply('ollama', mensajes)) {
      bruto += trozo;
      //se ve que avanza mientras escribe
      aviso.firstChild.textContent = 'Mia está escribiendo... (' + bruto.length + ' caracteres)';
    }
    if (!Moderacion.quitarThink(bruto)) throw { error: 'fallo en ollama', detalle: 'deepseek ha devuelto una respuesta vacía' };
  } catch (error) {
    log('ollama', 'moderacion', 'ERROR', inicio);
    bloquear(false);
    gesto('deepseek', 'parar');
    gesto('deepseek', 'failure');
    estado.textContent = 'Error en la fase de moderación';
    mostrarError(sintesis, {
      fase: 'moderacion',
      proveedor: 'ollama',
      error: error.error || 'fallo en ollama',
      detalle: error.detalle || error.message
    }, moderar);
    return;
  }

  const moderacion = Moderacion.parsearModeracion(bruto);
  log('ollama', 'moderacion', moderacion.textoBruto ? 'ok texto-bruto' : 'ok ' + moderacion.expresion, inicio);
  bloquear(false);
  gesto('deepseek', 'parar');
  pintarSintesis(moderacion);
  gesto('deepseek', moderacion.expresion);
  estado.textContent = 'Debate terminado';
  irASintesis();
}

//---modo prueba: 28 turnos, uno por expresion, sin llamar a ninguna api---

function crearDebatePrueba() {
  const modelos = ['openai', 'mistral', 'deepseek'];
  const turnos = Catalogo.CATALOGO.map((expresion, i) => {
    const modelo = modelos[i % modelos.length];
    let personalidad = 'moderadora';
    if (modelo === 'openai') personalidad = selectOpenai.value;
    if (modelo === 'mistral') personalidad = selectMistral.value;
    return {
      turno: i + 1,
      modelo: modelo,
      personalidad: personalidad,
      texto: 'Expresión «' + expresion + '»: ' + Catalogo.GUIA[expresion] + '.',
      expresion: expresion
    };
  });
  return { pregunta: 'Modo prueba de los 28 estados', turnos: turnos, total: turnos.length };
}

function iniciarPrueba() {
  if (ocupado) return;
  reiniciar();
  debate = crearDebatePrueba();
  estado.textContent = 'Modo prueba: 28 estados, sin llamadas a la API';
  sintesis.replaceChildren(parrafo('vacio', 'En el modo prueba no hay síntesis.'));
  irA(1);
  empezarReproduccion();
}

//---eventos---

formulario.addEventListener('submit', (evento) => {
  evento.preventDefault();
  if (ocupado) return;

  //pregunta vacia o solo espacios: no se hace peticion
  const pregunta = entrada.value.trim();
  if (!pregunta) {
    errorPregunta.textContent = 'Escribe una pregunta: no puede estar vacía ni ser solo espacios.';
    entrada.setAttribute('aria-invalid', 'true');
    entrada.focus();
    return;
  }
  errorPregunta.textContent = '';
  entrada.removeAttribute('aria-invalid');

  iniciarDebate({ pregunta: pregunta, perfilOpenai: selectOpenai.value, perfilMistral: selectMistral.value });
});

entrada.addEventListener('input', () => {
  errorPregunta.textContent = '';
  entrada.removeAttribute('aria-invalid');
});

selectOpenai.addEventListener('change', actualizarPerfiles);
selectMistral.addEventListener('change', actualizarPerfiles);
botonPrueba.addEventListener('click', iniciarPrueba);

anterior.addEventListener('click', () => { pararReproduccion(); retroceder(); });
siguiente.addEventListener('click', () => { pararReproduccion(); avanzar(); });
reproducir.addEventListener('click', empezarReproduccion);
pausar.addEventListener('click', pararReproduccion);
radiosFiltro.forEach((radio) => radio.addEventListener('change', () => cambiarFiltro(radio.value)));

//atajos dentro de la zona de intervenciones
chat.addEventListener('keydown', (evento) => {
  if (!debate) return;
  if (evento.key === 'ArrowRight') { evento.preventDefault(); pararReproduccion(); avanzar(); }
  if (evento.key === 'ArrowLeft') { evento.preventDefault(); pararReproduccion(); retroceder(); }
});

//rellena los dos select desde el servidor
async function cargarPerfiles() {
  bloquear(true);
  try {
    const respuesta = await fetch('/api/perfiles');
    if (!respuesta.ok) throw new Error();
    const lista = await respuesta.json();

    for (const perfil of lista) {
      perfilesPorId[perfil.id] = perfil;
      selectOpenai.append(new Option(perfil.nombre, perfil.id));
      selectMistral.append(new Option(perfil.nombre, perfil.id));
    }
    //por defecto personalidades distintas
    if (lista.length > 1) selectMistral.value = lista[1].id;
    actualizarPerfiles();
    bloquear(false);
    estado.textContent = 'Escribe una pregunta para empezar';
  } catch {
    estado.textContent = 'No se han podido cargar las personalidades: comprueba que el servidor está arrancado.';
  }
}

cargarPerfiles();

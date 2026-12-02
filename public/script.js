const chat = document.getElementById('chat');
const estado = document.getElementById('estado');
const formulario = document.getElementById('formulario');
const entrada = document.getElementById('entrada');
const boton = document.getElementById('boton');
const selectOpenai = document.getElementById('perfilOpenai');
const selectMistral = document.getElementById('perfilMistral');

const TURNOS = 5;
const PAUSA = 700; //ms entre turnos al pintarlos

const NOMBRES = { openai: 'OpenAI', mistral: 'Mistral' };

//nombre de cada perfil por su id
let nombrePerfil = {};

//en local modera el servidor; desplegada (vercel) modera el navegador contra el ollama del usuario
const MODERA_NAVEGADOR = !['localhost', '127.0.0.1'].includes(location.hostname);

function bajarScroll() {
  chat.scrollTop = chat.scrollHeight;
}

function esperar(ms) {
  return new Promise((resolver) => setTimeout(resolver, ms));
}

//crea una burbuja, textContent evita que se ejecute html
function pintarMensaje(clase, nombre, texto, contador) {
  const mensaje = document.createElement('article');
  mensaje.className = 'mensaje ' + clase;

  const info = document.createElement('div');
  info.className = 'info';

  const autor = document.createElement('span');
  autor.textContent = nombre;
  info.append(autor);

  if (contador) {
    const numero = document.createElement('span');
    numero.textContent = contador;
    info.append(numero);
  }

  const parrafo = document.createElement('p');
  parrafo.textContent = texto;

  mensaje.append(info, parrafo);
  chat.append(mensaje);
  bajarScroll();
}

//muestra los tres puntos y devuelve el elemento
function pintarEscribiendo(texto) {
  const mensaje = document.createElement('div');
  mensaje.className = 'mensaje tema';
  mensaje.innerHTML = '<div class="puntos"><b></b><span></span><span></span><span></span></div>';
  mensaje.querySelector('b').textContent = texto;
  chat.append(mensaje);
  bajarScroll();
  return mensaje;
}

//apartado con titulo y lista dentro del bloque del moderador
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
    const parrafo = document.createElement('p');
    parrafo.textContent = elementos || '(sin cuestión abierta)';
    seccion.append(parrafo);
  }
  return seccion;
}

//bloque centrado de deepseek
function pintarModeracion(moderacion) {
  const bloque = document.createElement('article');
  bloque.className = 'mensaje deepseek';

  const info = document.createElement('div');
  info.className = 'info';
  info.textContent = 'DeepSeek · moderador';
  bloque.append(info);

  if (moderacion.textoBruto) {
    //no llego json valido, se muestra tal cual
    bloque.append(apartado('Síntesis (texto sin formato)', moderacion.textoBruto));
  } else {
    bloque.append(
      apartado('Acuerdos', moderacion.acuerdos || []),
      apartado('Desacuerdos', moderacion.desacuerdos || []),
      apartado('Cuestión abierta', moderacion.cuestionAbierta)
    );
  }
  chat.append(bloque);
  bajarScroll();
}

//error del servidor con la fase que ha fallado
function pintarError(datos) {
  let titulo = 'Error';
  if (datos.fase) titulo += ' · fase ' + datos.fase;
  if (datos.turno) titulo += ' · turno ' + datos.turno;
  const texto = datos.detalle ? datos.error + ': ' + datos.detalle : datos.error;
  pintarMensaje('error', titulo, texto, '');
}

function bloquear(bloqueado) {
  entrada.disabled = bloqueado;
  boton.disabled = bloqueado;
  selectOpenai.disabled = bloqueado;
  selectMistral.disabled = bloqueado;
}

//moderacion en el navegador: pinta el texto según llega y al final lo formatea
async function moderarEnNavegador(datos) {
  estado.textContent = 'DeepSeek modera en tu ordenador...';
  const config = await fetch('/api/config').then((r) => r.json());
  const peticion = Moderacion.crearPeticion(datos.pregunta, datos.turnos, datos.nombresPerfil, config.ollamaModel, true);

  const bloque = document.createElement('article');
  bloque.className = 'mensaje deepseek';
  bloque.innerHTML = '<div class="info">DeepSeek · moderando...</div><p></p>';
  const parrafo = bloque.querySelector('p');
  chat.append(bloque);

  let bruto = '';
  try {
    for await (const trozo of streamOllama(config.ollamaUrl, peticion)) {
      bruto += trozo;
      parrafo.textContent = Moderacion.quitarThink(bruto);
      bajarScroll();
    }
  } finally {
    bloque.remove();
  }

  if (!Moderacion.quitarThink(bruto)) throw new Error('deepseek ha devuelto una respuesta vacía');
  return Moderacion.parsearModeracion(bruto);
}

//rellena los dos select desde el servidor
async function cargarPerfiles() {
  bloquear(true);
  try {
    const respuesta = await fetch('/api/perfiles');
    if (!respuesta.ok) throw new Error();
    const lista = await respuesta.json();

    for (const perfil of lista) {
      nombrePerfil[perfil.id] = perfil.nombre;
      selectOpenai.append(new Option(perfil.nombre, perfil.id));
      selectMistral.append(new Option(perfil.nombre, perfil.id));
    }
    //por defecto perfiles distintos
    if (lista.length > 1) selectMistral.value = lista[1].id;
    bloquear(false);
  } catch {
    pintarError({ error: 'no se han podido cargar los perfiles', detalle: 'comprueba que el servidor está arrancado' });
    estado.textContent = 'Sin perfiles';
  }
}

//boton o enter
formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const pregunta = entrada.value.trim();
  if (!pregunta) return;

  bloquear(true);
  entrada.value = '';
  chat.replaceChildren();
  pintarMensaje('tema', 'Pregunta', pregunta, '');
  estado.textContent = 'debatiendo...';
  const espera = pintarEscribiendo(MODERA_NAVEGADOR
    ? 'debatiendo... después DeepSeek moderará usando el Ollama de tu ordenador'
    : 'debatiendo... la moderación de DeepSeek puede tardar un par de minutos');

  try {
    let datos;
    let ok = false;
    try {
      const respuesta = await fetch('/api/debate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pregunta: pregunta,
          perfilOpenai: selectOpenai.value,
          perfilMistral: selectMistral.value,
          moderacion: MODERA_NAVEGADOR ? 'navegador' : 'servidor'
        })
      });
      ok = respuesta.ok;
      datos = await respuesta.json();
    } catch {
      //fetch y json fallan si el servidor no responde
      datos = { error: 'no se puede conectar con el servidor' };
    } finally {
      espera.remove();
    }

    if (!ok) {
      pintarError(datos);
      estado.textContent = 'Interrumpido por un error';
      return;
    }

    //turnos uno a uno
    for (const item of datos.turnos) {
      estado.textContent = 'Turno ' + item.turno + '/' + TURNOS;
      const nombre = NOMBRES[item.participante] + ' · ' + (nombrePerfil[item.perfil] || item.perfil);
      pintarMensaje(item.participante, nombre, item.texto, item.turno + '/' + TURNOS);
      await esperar(PAUSA);
    }

    if (!datos.moderacion) {
      try {
        datos.moderacion = await moderarEnNavegador(datos);
      } catch (error) {
        pintarError({ error: 'fallo en ollama', detalle: error.message, fase: 'moderacion' });
        estado.textContent = 'Debate sin moderación';
        return;
      }
    }

    pintarModeracion(datos.moderacion);
    estado.textContent = 'Debate terminado';
  } finally {
    bloquear(false);
    entrada.focus();
  }
});

cargarPerfiles();

const chat = document.getElementById('chat');
const estado = document.getElementById('estado');
const formulario = document.getElementById('formulario');
const entrada = document.getElementById('entrada');
const boton = document.getElementById('boton');

const RONDAS = 5;
const RONDA_MEDIACION = 3;

const NORMAS = ' Responde en español, con 2 o 3 frases como máximo, sin listas y sin poner tu nombre delante.';

//las tres personas
const personas = {
  deepseek: {
    nombre: 'El Optimista (DeepSeek)',
    system: 'Eres El Optimista en un debate con El Escéptico. Eres entusiasta y provocador, ' +
      'y siempre estás a favor del tema. Contesta a lo último que haya dicho tu rival.' + NORMAS
  },
  openai: {
    nombre: 'El Escéptico (OpenAI)',
    system: 'Eres El Escéptico en un debate con El Optimista. Eres sarcástico y crítico, ' +
      'siempre estás en contra del tema y pides pruebas. Contesta a lo último que haya dicho tu rival.' + NORMAS
  },
  mistral: {
    nombre: 'La Mediadora (Mistral)',
    system: 'Eres La Mediadora de un debate entre El Optimista y El Escéptico. ' +
      'Eres diplomática y calmada, y buscas puntos en común.' + NORMAS
  },
  ollama: {
    nombre: 'Ollama (local)',
    system: 'Eres un asistente amable.' + NORMAS
  }
};

const ULTIMA = ' Esta es tu última intervención: da tu opinión final a modo de epílogo.';
const MEDIAR = ' Ahora media entre los dos: señala en qué coinciden y propón cómo seguir el debate.';
const CONCLUIR = ' El debate ha terminado: da una conclusión que resuma las dos posturas.';

//mensajes del debate actual
let tema = '';
let historial = [];

function bajarScroll() {
  chat.scrollTop = chat.scrollHeight;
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
function pintarEscribiendo(id) {
  const mensaje = document.createElement('div');
  mensaje.className = 'mensaje ' + id;
  mensaje.innerHTML = '<div class="info"></div>' +
    '<div class="puntos">escribiendo<span></span><span></span><span></span></div>';
  mensaje.querySelector('.info').textContent = personas[id].nombre;
  chat.append(mensaje);
  bajarScroll();
  return mensaje;
}

//llama a un endpoint del servidor
async function pedirRespuesta(id, system, messages) {
  const escribiendo = pintarEscribiendo(id);

  try {
    const respuesta = await fetch('/api/' + id, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ system: system, messages: messages })
    });
    const datos = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(datos.error);
    }
    return datos.reply.trim();
  } catch (error) {
    //fetch y json dan estos errores si el servidor falla
    if (error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error('No se puede conectar con el servidor.');
    }
    throw error;
  } finally {
    escribiendo.remove();
  }
}

//prepara el historial visto por una persona
function crearMensajes(id) {
  const mensajes = [{ role: 'user', content: 'Tema del debate: ' + tema }];

  for (const item of historial) {
    if (item.id === id) {
      //lo que dijo ella misma
      mensajes.push({ role: 'assistant', content: item.texto });
      continue;
    }

    //lo que dijeron los demas, unido si van seguidos
    const texto = personas[item.id].nombre + ' dice: ' + item.texto;
    const anterior = mensajes[mensajes.length - 1];
    if (anterior.role === 'user') {
      anterior.content += '\n\n' + texto;
    } else {
      mensajes.push({ role: 'user', content: texto });
    }
  }
  return mensajes;
}

//turno de una persona
async function turno(id, ronda, instruccion) {
  const system = personas[id].system + instruccion;
  const texto = await pedirRespuesta(id, system, crearMensajes(id));
  historial.push({ id: id, texto: texto });
  pintarMensaje(id, personas[id].nombre, texto, ronda + '/' + RONDAS);
}

//debate completo
async function debatir() {
  for (let ronda = 1; ronda <= RONDAS; ronda++) {
    estado.textContent = 'Ronda ' + ronda + '/' + RONDAS;
    const instruccion = ronda === RONDAS ? ULTIMA : '';

    await turno('deepseek', ronda, instruccion);
    await turno('openai', ronda, instruccion);

    if (ronda === RONDA_MEDIACION) {
      estado.textContent = 'Mistral media...';
      await turno('mistral', ronda, MEDIAR);
    }
  }

  estado.textContent = 'Mistral concluye...';
  await turno('mistral', RONDAS, CONCLUIR);
  estado.textContent = 'Debate terminado';
}

//prueba de un solo modelo, por ejemplo: /openai hola
async function probar(id, texto) {
  estado.textContent = 'Prueba de ' + id;
  const system = 'Eres un asistente amable.' + NORMAS;
  const reply = await pedirRespuesta(id, system, [{ role: 'user', content: texto }]);
  pintarMensaje(id, personas[id].nombre, reply, '');
  estado.textContent = 'Prueba correcta';
}

function bloquear(bloqueado) {
  entrada.disabled = bloqueado;
  boton.disabled = bloqueado;
}

//boton o enter
formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const texto = entrada.value.trim();
  if (!texto) return;

  bloquear(true);
  entrada.value = '';
  chat.replaceChildren();
  historial = [];
  tema = texto;
  pintarMensaje('tema', 'Tema', texto, '');

  try {
    const prueba = texto.match(/^\/(deepseek|openai|mistral|ollama)\s+(.+)$/);
    if (prueba) {
      await probar(prueba[1], prueba[2]);
    } else {
      await debatir();
    }
  } catch (error) {
    pintarMensaje('error', 'Error', error.message, '');
    estado.textContent = 'Interrumpido por un error';
  } finally {
    bloquear(false);
    entrada.focus();
  }
});

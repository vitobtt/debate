require('dotenv').config({ quiet: true });
const express = require('express');
const path = require('path');
const { perfiles, buscarPerfil } = require('./perfiles');

const app = express();
const PUERTO = 3000;
const TIEMPO_API = 30000; //openai y mistral
const TIEMPO_OLLAMA = 120000; //r1:8b es lento
const TURNOS = 5;

const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/+$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'deepseek-r1:8b';

//los dos que debaten, la key se lee del .env al llamar
const PROVEEDORES = {
  openai: {
    id: 'openai',
    nombre: 'OpenAI',
    url: 'https://api.openai.com/v1/chat/completions',
    env: 'OPENAI_API_KEY',
    modelo: 'gpt-4o-mini'
  },
  mistral: {
    id: 'mistral',
    nombre: 'Mistral',
    url: 'https://api.mistral.ai/v1/chat/completions',
    env: 'MISTRAL_API_KEY',
    modelo: 'mistral-small-latest'
  }
};

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

//comprueba los datos que manda el frontend
function datosValidos(body) {
  return body && typeof body.system === 'string' &&
    Array.isArray(body.messages) && body.messages.length > 0;
}

//traduce el error de la api a un mensaje claro
function mensajeError(nombre, status, datos) {
  const error = (datos && datos.error) || {};
  const detalle = error.message || (datos && datos.message) || '';

  if (status === 401) return nombre + ': la API key no es válida.';
  if (status === 402 || error.code === 'insufficient_quota') return nombre + ': la cuenta no tiene saldo.';
  if (status === 403) return nombre + ': la API key no tiene permiso para usar este modelo.';
  if (status === 404) return nombre + ': no se encuentra el modelo. ' + detalle;
  if (status === 429) return nombre + ': demasiadas peticiones, espera un momento.';
  if (status >= 500) return nombre + ': el servicio no está disponible ahora mismo.';
  return nombre + ': error ' + status + '. ' + detalle;
}

//error de conexion o de tiempo agotado
function errorConexion(res, nombre, error) {
  console.error(nombre, error.message);
  if (error.name === 'TimeoutError') {
    return res.status(504).json({ error: nombre + ': ha tardado demasiado en responder.' });
  }
  res.status(502).json({ error: nombre + ': no se ha podido conectar.' });
}

//quita el razonamiento, aunque venga sin cerrar
function quitarThink(texto) {
  return texto.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
}

//borra cualquier rastro de una key en un texto
function limpiar(texto) {
  let limpio = String(texto || '').replace(/sk-[\w*-]+/g, '***');
  for (const proveedor of Object.values(PROVEEDORES)) {
    const key = process.env[proveedor.env];
    if (key) limpio = limpio.split(key).join('***');
  }
  return limpio;
}

//una linea por llamada, sin keys ni cabeceras
function log(proveedor, fase, estado, inicio) {
  const hora = new Date().toTimeString().slice(0, 8);
  const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
  console.log('[' + hora + '] ' + proveedor.padEnd(7) + ' ' + fase + ' ' + estado + ' ' + segundos + 's');
}

//error con estado http y codigo corto para el log
function fallo(status, codigo, detalle) {
  return Object.assign(new Error(detalle), { status: status, codigo: codigo, detalle: limpiar(detalle) });
}

//codigo de red que fetch esconde dentro de cause
function codigoRed(error) {
  const causa = error.cause || {};
  return causa.code || (causa.errors && causa.errors[0] && causa.errors[0].code) || 'CONEXION';
}

//convierte cualquier excepcion en un fallo controlado
function clasificar(error, segundos) {
  if (error.status) return error;
  if (error.name === 'TimeoutError') {
    return fallo(504, 'TIMEOUT', 'ha tardado más de ' + segundos + ' s en responder');
  }
  if (error instanceof TypeError) {
    const codigo = codigoRed(error);
    return fallo(502, codigo, 'no se ha podido conectar (' + codigo + ')');
  }
  return fallo(502, 'ERROR', error.message);
}

//llama a una api con formato openai y devuelve el texto
async function consultar(config, mensajes, fase) {
  const inicio = Date.now();
  try {
    const key = process.env[config.env];
    if (!key) throw fallo(500, 'SIN_KEY', 'falta ' + config.env + ' en el archivo .env');

    const respuesta = await fetch(config.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
      body: JSON.stringify({ model: config.modelo, messages: mensajes, max_tokens: 300 }),
      signal: AbortSignal.timeout(TIEMPO_API)
    });

    //si no llega un json se deja en null
    const datos = await respuesta.json().catch(() => null);

    if (!respuesta.ok) {
      throw fallo(502, 'HTTP ' + respuesta.status, mensajeError(config.nombre, respuesta.status, datos));
    }

    const texto = quitarThink(datos?.choices?.[0]?.message?.content || '');
    if (!texto) throw fallo(502, 'VACIA', config.nombre + ': ha devuelto una respuesta vacía.');

    log(config.id, fase, 'ok', inicio);
    return texto;
  } catch (error) {
    const controlado = clasificar(error, TIEMPO_API / 1000);
    log(config.id, fase, 'ERROR ' + controlado.codigo, inicio);
    throw controlado;
  }
}

//endpoints de prueba de un solo modelo
async function llamarApi(req, res, config) {
  if (!datosValidos(req.body)) {
    return res.status(400).json({ error: 'Faltan system o messages.' });
  }
  try {
    const mensajes = [{ role: 'system', content: req.body.system }, ...req.body.messages];
    res.json({ reply: await consultar(config, mensajes, 'prueba') });
  } catch (error) {
    res.status(error.status).json({ error: error.detalle });
  }
}

app.post('/api/openai', (req, res) => llamarApi(req, res, PROVEEDORES.openai));
app.post('/api/mistral', (req, res) => llamarApi(req, res, PROVEEDORES.mistral));

//solo id y nombre, el system prompt se queda en el servidor
app.get('/api/perfiles', (req, res) => {
  res.json(perfiles.map((perfil) => ({ id: perfil.id, nombre: perfil.nombre })));
});

//system de cada turno: perfil + normas del debate
function crearSystem(perfil, turno) {
  let system = perfil.system +
    ' Estás en un debate con otra IA sobre la pregunta del usuario. Contesta a lo último que haya dicho tu rival,' +
    ' en español, con 2 o 3 frases como máximo, sin listas y sin poner tu nombre delante.' +
    ' Esta es tu intervención ' + turno + ' de ' + TURNOS + '.';
  if (turno === TURNOS) {
    system += ' Es la última: da tu opinión final sobre la pregunta.';
  }
  return system;
}

//historial visto por un participante: lo suyo es assistant y lo del rival user
function crearMensajes(id, system, pregunta, turnos) {
  const mensajes = [
    { role: 'system', content: system },
    { role: 'user', content: 'Pregunta del debate: ' + pregunta }
  ];

  for (const item of turnos) {
    if (item.participante === id) {
      mensajes.push({ role: 'assistant', content: item.texto });
      continue;
    }
    const texto = 'Tu rival dice: ' + item.texto;
    const anterior = mensajes[mensajes.length - 1];
    if (anterior.role === 'user') {
      anterior.content += '\n\n' + texto;
    } else {
      mensajes.push({ role: 'user', content: texto });
    }
  }
  return mensajes;
}

const SYSTEM_MODERADOR = 'Eres DeepSeek, el moderador neutral de un debate entre OpenAI y Mistral. ' +
  'Lee el diálogo completo y responde SOLO con un objeto JSON válido, sin texto antes ni después y sin markdown, ' +
  'con esta forma exacta: {"acuerdos": ["..."], "desacuerdos": ["..."], "cuestionAbierta": "..."}. ' +
  'acuerdos son ideas que aceptan los DOS participantes; desacuerdos son puntos en los que discrepan, ' +
  'indicando qué defiende cada uno. Como máximo 3 frases cortas en español en cada lista, sin repetir ' +
  'una misma idea en las dos. cuestionAbierta es una sola pregunta que el debate deja sin resolver.';

//busca el primer objeto { ... } equilibrado dentro del texto
function primerObjeto(texto) {
  const inicio = texto.indexOf('{');
  if (inicio === -1) return null;
  const abiertos = [];
  let enCadena = false;
  for (let i = inicio; i < texto.length; i++) {
    const c = texto[i];
    if (enCadena) {
      if (c === '\\') i++;
      else if (c === '"') enCadena = false;
    } else if (c === '"') enCadena = true;
    else if (c === '{' || c === '[') abiertos.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') {
      abiertos.pop();
      if (!abiertos.length) return texto.slice(inicio, i + 1);
    }
  }
  //r1 a veces corta el final: se cierra lo que quede abierto
  return texto.slice(inicio) + (enCadena ? '"' : '') + abiertos.reverse().join('');
}

//de la respuesta de r1 al objeto de moderacion
function parsearModeracion(bruto) {
  const texto = quitarThink(bruto).replace(/```(?:json)?/gi, '').trim();
  let datos = null;
  try {
    datos = JSON.parse(texto);
  } catch {
    try {
      datos = JSON.parse(primerObjeto(texto));
    } catch {
      datos = null;
    }
  }

  if (!datos || typeof datos !== 'object') {
    return { participante: 'deepseek', textoBruto: texto || bruto };
  }
  const lista = (valor) => (Array.isArray(valor) ? valor.map(String) : valor ? [String(valor)] : []);
  return {
    participante: 'deepseek',
    acuerdos: lista(datos.acuerdos),
    desacuerdos: lista(datos.desacuerdos),
    cuestionAbierta: String(datos.cuestionAbierta || '')
  };
}

//envia el dialogo completo a deepseek por ollama
async function moderar(pregunta, turnos, nombres) {
  const dialogo = 'Pregunta: ' + pregunta + '\n\n' + turnos.map((item) =>
    'Turno ' + item.turno + ' - ' + PROVEEDORES[item.participante].nombre +
    ' (' + nombres[item.participante] + '): ' + item.texto).join('\n');

  const inicio = Date.now();
  try {
    const respuesta = await fetch(OLLAMA_URL + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        stream: false,
        keep_alive: '30m', //sigue cargado para el siguiente debate
        options: { num_predict: 2048 }, //corta razonamientos eternos antes de los 120 s
        messages: [
          { role: 'system', content: SYSTEM_MODERADOR },
          { role: 'user', content: dialogo },
          //think vacio: r1 se salta el razonamiento, que a veces pasa de 120 s
          { role: 'assistant', content: '<think>\n\n</think>\n\n' }
        ]
      }),
      signal: AbortSignal.timeout(TIEMPO_OLLAMA)
    });

    const datos = await respuesta.json().catch(() => null);

    if (!respuesta.ok) {
      const detalle = (datos && datos.error) || 'error ' + respuesta.status;
      throw fallo(502, 'HTTP ' + respuesta.status, detalle +
        (respuesta.status === 404 ? ' (ejecuta ollama pull ' + OLLAMA_MODEL + ')' : ''));
    }

    const bruto = datos?.message?.content || '';
    if (!quitarThink(bruto)) throw fallo(502, 'VACIA', 'deepseek ha devuelto una respuesta vacía');

    log('ollama', 'moderacion', 'ok', inicio);
    return parsearModeracion(bruto);
  } catch (error) {
    const controlado = clasificar(error, TIEMPO_OLLAMA / 1000);
    log('ollama', 'moderacion', 'ERROR ' + controlado.codigo, inicio);
    throw controlado;
  }
}

//debate completo: 5 turnos de cada uno y despues la moderacion
app.post('/api/debate', async (req, res) => {
  const body = req.body || {};
  const pregunta = typeof body.pregunta === 'string' ? body.pregunta.trim() : '';

  //validacion antes de llamar a ningun modelo
  if (!pregunta) {
    return res.status(400).json({ error: 'la pregunta no puede estar vacía' });
  }
  const elegidos = { openai: body.perfilOpenai, mistral: body.perfilMistral };
  const perfilDe = {};
  for (const id of Object.keys(elegidos)) {
    perfilDe[id] = buscarPerfil(elegidos[id]);
    if (!perfilDe[id]) {
      return res.status(400).json({ error: 'perfil desconocido: ' + elegidos[id] });
    }
  }

  const turnos = [];
  let fase = 'debate';
  let turno = 0;
  let parte = '';

  try {
    for (turno = 1; turno <= TURNOS; turno++) {
      for (const id of ['openai', 'mistral']) {
        parte = id;
        const perfil = perfilDe[id];
        const mensajes = crearMensajes(id, crearSystem(perfil, turno), pregunta, turnos);
        const texto = await consultar(PROVEEDORES[id], mensajes, 'turno ' + turno);
        turnos.push({ turno: turno, participante: id, perfil: perfil.id, texto: texto });
      }
    }

    fase = 'moderacion';
    parte = 'ollama';
    const nombres = { openai: perfilDe.openai.nombre, mistral: perfilDe.mistral.nombre };
    const moderacion = await moderar(pregunta, turnos, nombres);

    res.json({
      pregunta: pregunta,
      perfiles: { openai: perfilDe.openai.id, mistral: perfilDe.mistral.id },
      turnos: turnos,
      moderacion: moderacion
    });
  } catch (error) {
    if (fase === 'moderacion' && error.codigo === 'ECONNREFUSED') {
      return res.status(503).json({ error: 'ollama no disponible', detalle: 'ejecuta ollama serve', fase: fase });
    }
    const respuesta = { error: 'fallo en ' + parte, detalle: error.detalle, fase: fase };
    if (fase === 'debate') respuesta.turno = turno;
    res.status(error.status === 504 ? 504 : 502).json(respuesta);
  }
});

//ollama local para pruebas, no usa key
app.post('/api/ollama', async (req, res) => {
  if (!datosValidos(req.body)) {
    return res.status(400).json({ error: 'Faltan system o messages.' });
  }

  try {
    const respuesta = await fetch(OLLAMA_URL + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [{ role: 'system', content: req.body.system }, ...req.body.messages],
        stream: false
      }),
      signal: AbortSignal.timeout(TIEMPO_OLLAMA)
    });

    const datos = await respuesta.json().catch(() => null);

    if (!respuesta.ok) {
      const detalle = (datos && datos.error) || 'error ' + respuesta.status;
      return res.status(502).json({ error: 'Ollama: ' + detalle });
    }

    const reply = quitarThink(datos?.message?.content || '');
    if (!reply) {
      return res.status(502).json({ error: 'Ollama: ha devuelto una respuesta vacía.' });
    }
    res.json({ reply: reply });
  } catch (error) {
    errorConexion(res, 'Ollama', error);
  }
});

//carga el modelo al arrancar, en frio tarda mas de 120 s
function precargarOllama() {
  const inicio = Date.now();
  fetch(OLLAMA_URL + '/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: OLLAMA_MODEL, keep_alive: '30m' }),
    signal: AbortSignal.timeout(300000)
  })
    .then((respuesta) => log('ollama', 'precarga', respuesta.ok ? 'ok' : 'ERROR HTTP ' + respuesta.status, inicio))
    .catch((error) => log('ollama', 'precarga', 'ERROR ' + clasificar(error, 300).codigo, inicio));
}

//errores de express, por ejemplo un json mal escrito
app.use((error, req, res, next) => {
  res.status(error.status || 500).json({ error: 'La petición no es correcta.' });
});

//solo accesible desde este ordenador
app.listen(PUERTO, '127.0.0.1', (error) => {
  if (error) {
    console.error('No se puede arrancar el servidor: ' + error.message);
    process.exit(1);
  }
  console.log('Servidor en http://localhost:' + PUERTO);
  precargarOllama();
});

//vercel usa la app exportada
module.exports = app;

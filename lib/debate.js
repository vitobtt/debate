//logica comun: la usan las funciones de /api (vercel) y server.js (local)
const { perfiles, buscarPerfil } = require('../perfiles');
const { quitarThink, crearPeticion, leerJson, parsearModeracion } = require('./moderacion');
const { DEBATE, instrucciones, validarExpresion } = require('../public/catalogo');

const TIEMPO_API = 30000; //openai y mistral
const TIEMPO_OLLAMA = 120000; //r1:8b es lento
const TURNOS = 5;
const MAX_PREGUNTA = 500;
const MAX_TEXTO = 2000;

//los dos que debaten, la key solo se lee de process.env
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

//errores de red que significan que ollama o su tunel no estan
const CAIDAS = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'EHOSTUNREACH', 'ETIMEDOUT', 'TUNEL'];

function ollamaUrl() {
  return (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/+$/, '');
}

function ollamaModelo() {
  return process.env.OLLAMA_MODEL || 'deepseek-r1:8b';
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

//borra cualquier rastro de una key en un texto
function limpiar(texto) {
  let limpio = String(texto || '').replace(/sk-[\w*-]+/g, '***');
  for (const proveedor of Object.values(PROVEEDORES)) {
    const key = process.env[proveedor.env];
    if (key) limpio = limpio.split(key).join('***');
  }
  return limpio;
}

//una linea por llamada: hora, proveedor, fase o turno, estado y duracion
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

//respuesta json { texto, expresion }; si no es json se usa el texto en bruto y la expresion por defecto
function leerIntervencion(bruto) {
  const { datos, texto } = leerJson(bruto);
  if (datos && typeof datos.texto === 'string' && datos.texto.trim()) {
    return { texto: datos.texto.trim(), expresion: validarExpresion(datos.expresion), enBruto: false };
  }
  return { texto: texto, expresion: validarExpresion(''), enBruto: true };
}

//llama a una api con formato openai; con json:true pide json y devuelve { texto, expresion }
async function consultar(config, mensajes, fase, json) {
  const inicio = Date.now();
  try {
    const key = process.env[config.env];
    if (!key) throw fallo(500, 'SIN_KEY', 'falta la variable de entorno ' + config.env);

    const peticion = { model: config.modelo, messages: mensajes, max_tokens: 300 };
    //openai y mistral aceptan el mismo modo json
    if (json) peticion.response_format = { type: 'json_object' };

    const respuesta = await fetch(config.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
      body: JSON.stringify(peticion),
      signal: AbortSignal.timeout(TIEMPO_API)
    });

    //si no llega un json se deja en null
    const datos = await respuesta.json().catch(() => null);

    if (!respuesta.ok) {
      throw fallo(502, 'HTTP ' + respuesta.status, mensajeError(config.nombre, respuesta.status, datos));
    }

    const texto = quitarThink(datos?.choices?.[0]?.message?.content || '');
    if (!texto) throw fallo(502, 'VACIA', config.nombre + ': ha devuelto una respuesta vacía.');

    if (!json) {
      log(config.id, fase, 'ok', inicio);
      return texto;
    }
    const intervencion = leerIntervencion(texto);
    //en el log se ve si el modelo no respeto el json
    log(config.id, fase, intervencion.enBruto ? 'ok texto-bruto' : 'ok ' + intervencion.expresion, inicio);
    return { texto: intervencion.texto, expresion: intervencion.expresion };
  } catch (error) {
    const controlado = clasificar(error, TIEMPO_API / 1000);
    log(config.id, fase, 'ERROR ' + controlado.codigo, inicio);
    throw controlado;
  }
}

//para el frontend: sin system prompt
function listarPerfiles() {
  return perfiles.map((perfil) => ({ id: perfil.id, nombre: perfil.nombre, descripcion: perfil.descripcion }));
}

//system de cada turno: perfil + normas del debate
function crearSystem(perfil, turno) {
  let system = perfil.system +
    ' Estás en un debate con otra IA sobre la pregunta del usuario. Contesta a lo último que haya dicho tu rival,' +
    ' sin listas y sin poner tu nombre delante.' +
    ' Esta es tu intervención ' + turno + ' de ' + TURNOS + '.';
  if (turno === TURNOS) {
    system += ' Es la última: da tu opinión final sobre la pregunta.';
  }
  //formato de salida y gesto del avatar
  system += '\n\nResponde SOLO con un objeto JSON válido, sin texto fuera de él: ' +
    '{"texto": "tu intervención", "expresion": "gesto"}. ' +
    'expresion es el gesto de tu avatar mientras hablas y debe ser exactamente uno de estos valores:\n' +
    instrucciones(DEBATE);
  return system;
}

//historial visto por un modelo: lo suyo es assistant y lo del rival user
function crearMensajes(id, system, pregunta, turnos) {
  const mensajes = [
    { role: 'system', content: system },
    { role: 'user', content: 'Pregunta del debate: ' + pregunta }
  ];

  for (const item of turnos) {
    if (item.modelo === id) {
      //lo suyo en el mismo json que se le pide, para que no cambie de formato
      mensajes.push({ role: 'assistant', content: JSON.stringify({ texto: item.texto, expresion: item.expresion }) });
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

//pregunta sin espacios, vacia si no es texto
function leerPregunta(body) {
  return typeof body.pregunta === 'string' ? body.pregunta.trim() : '';
}

//post /api/debate: 5 turnos alternos de openai y mistral
async function debatir(body) {
  body = body && typeof body === 'object' ? body : {};
  const pregunta = leerPregunta(body);

  //validacion antes de llamar a ningun modelo
  if (!pregunta) {
    return { status: 400, body: { error: 'la pregunta no puede estar vacía' } };
  }
  if (pregunta.length > MAX_PREGUNTA) {
    return { status: 400, body: { error: 'la pregunta no puede pasar de ' + MAX_PREGUNTA + ' caracteres' } };
  }
  const elegidos = { openai: body.perfilOpenai, mistral: body.perfilMistral };
  const perfilDe = {};
  for (const id of Object.keys(elegidos)) {
    perfilDe[id] = buscarPerfil(elegidos[id]);
    if (!perfilDe[id]) {
      return { status: 400, body: { error: 'perfil desconocido: ' + elegidos[id] } };
    }
  }

  const turnos = [];
  let turno = 0;
  let parte = '';

  try {
    for (turno = 1; turno <= TURNOS; turno++) {
      for (const id of ['openai', 'mistral']) {
        parte = id;
        const perfil = perfilDe[id];
        const mensajes = crearMensajes(id, crearSystem(perfil, turno), pregunta, turnos);
        const { texto, expresion } = await consultar(PROVEEDORES[id], mensajes, 'turno ' + turno, true);
        //modelo y personalidad los pone el servidor, nunca el modelo
        turnos.push({ turno: turno, modelo: id, personalidad: perfil.id, texto: texto, expresion: expresion });
      }
    }
  } catch (error) {
    return {
      status: error.status === 504 ? 504 : 502,
      body: { error: 'fallo en ' + parte, detalle: error.detalle, fase: 'debate', proveedor: parte, turno: turno }
    };
  }

  return {
    status: 200,
    body: {
      pregunta: pregunta,
      perfiles: { openai: perfilDe.openai.id, mistral: perfilDe.mistral.id },
      turnos: turnos
    }
  };
}

//comprueba los turnos que llegan a /api/moderacion
function validarTurnos(turnos) {
  if (!Array.isArray(turnos) || !turnos.length) return 'no hay turnos que moderar';
  if (turnos.length > TURNOS * 2) return 'como máximo ' + TURNOS * 2 + ' turnos';
  for (const item of turnos) {
    if (!item || !PROVEEDORES[item.modelo]) return 'modelo desconocido en los turnos';
    if (typeof item.texto !== 'string' || !item.texto.trim()) return 'hay un turno sin texto';
    if (item.texto.length > MAX_TEXTO) return 'hay un turno demasiado largo';
  }
  return null;
}

//pista segun donde deberia estar ollama
function pistaOllama(codigo) {
  if (process.env.VERCEL && !process.env.OLLAMA_URL) {
    return 'configura OLLAMA_URL en Vercel con la url pública del túnel';
  }
  if (codigo === 'TUNEL') return 'el túnel no llega a ollama: comprueba que ollama y el túnel están abiertos';
  if (/localhost|127\.0\.0\.1/.test(ollamaUrl())) return 'ejecuta ollama serve';
  return 'comprueba que el túnel de OLLAMA_URL está abierto y que ollama está en marcha';
}

//post /api/moderacion: deepseek resume el debate
async function moderar(body) {
  body = body && typeof body === 'object' ? body : {};
  const pregunta = leerPregunta(body);

  if (!pregunta) {
    return { status: 400, body: { error: 'la pregunta no puede estar vacía' } };
  }
  const problema = validarTurnos(body.turnos);
  if (problema) {
    return { status: 400, body: { error: problema } };
  }

  const turnos = body.turnos.map((item) => ({
    turno: Number(item.turno) || 0,
    modelo: item.modelo,
    texto: item.texto.trim(),
    personalidad: item.personalidad
  }));
  //nombre de la personalidad de cada modelo
  const nombres = {};
  for (const item of turnos) {
    const perfil = buscarPerfil(item.personalidad);
    nombres[item.modelo] = perfil ? perfil.nombre : 'sin personalidad';
  }

  const inicio = Date.now();
  try {
    const respuesta = await fetch(ollamaUrl() + '/api/chat', {
      method: 'POST',
      //la cabecera de ngrok evita su pagina de aviso
      headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': '1' },
      body: JSON.stringify(crearPeticion(pregunta, turnos, nombres, ollamaModelo())),
      signal: AbortSignal.timeout(TIEMPO_OLLAMA)
    });

    const texto = await respuesta.text();
    let datos = null;
    try {
      datos = JSON.parse(texto);
    } catch {
      datos = null;
    }

    if (!respuesta.ok) {
      //con ollama apagado responde el tunel, y no con el json de ollama
      const delTunel = respuesta.headers.get('ngrok-error-code') ||
        [502, 503, 504, 530].includes(respuesta.status) || !datos;
      if (delTunel) throw fallo(503, 'TUNEL', 'el túnel ha respondido HTTP ' + respuesta.status);

      const detalle = (datos && datos.error) || 'error ' + respuesta.status;
      throw fallo(502, 'HTTP ' + respuesta.status, detalle +
        (respuesta.status === 404 ? ' (ejecuta ollama pull ' + ollamaModelo() + ')' : ''));
    }

    const bruto = datos?.message?.content || '';
    if (!quitarThink(bruto)) throw fallo(502, 'VACIA', 'deepseek ha devuelto una respuesta vacía');

    const moderacion = parsearModeracion(bruto);
    log('ollama', 'moderacion', moderacion.textoBruto ? 'ok texto-bruto' : 'ok ' + moderacion.expresion, inicio);
    return { status: 200, body: { moderacion: moderacion } };
  } catch (error) {
    const controlado = clasificar(error, TIEMPO_OLLAMA / 1000);
    log('ollama', 'moderacion', 'ERROR ' + controlado.codigo, inicio);

    if (CAIDAS.includes(controlado.codigo)) {
      return {
        status: 503,
        body: { error: 'ollama no disponible', detalle: pistaOllama(controlado.codigo), fase: 'moderacion', proveedor: 'ollama' }
      };
    }
    return {
      status: controlado.status === 504 ? 504 : 502,
      body: { error: 'fallo en ollama', detalle: controlado.detalle, fase: 'moderacion', proveedor: 'ollama' }
    };
  }
}

//handler valido para vercel y para express: los dos tienen res.status().json()
function manejador(metodo, accion) {
  return async (req, res) => {
    if (req.method !== metodo) {
      res.setHeader('Allow', metodo);
      return res.status(405).json({ error: 'método no permitido, usa ' + metodo });
    }
    let body = {};
    try {
      body = req.body;
    } catch {
      //vercel lanza al leer un json mal escrito
      return res.status(400).json({ error: 'el body no es un json válido' });
    }
    try {
      const resultado = await accion(body);
      res.status(resultado.status).json(resultado.body);
    } catch (error) {
      console.error('error inesperado:', limpiar(error.message));
      res.status(500).json({ error: 'error interno del servidor' });
    }
  };
}

//carga el modelo en local para que la primera moderacion no tarde
function precargarOllama() {
  const inicio = Date.now();
  fetch(ollamaUrl() + '/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: ollamaModelo(), keep_alive: '30m' }),
    signal: AbortSignal.timeout(300000)
  })
    .then((respuesta) => log('ollama', 'precarga', respuesta.ok ? 'ok' : 'ERROR HTTP ' + respuesta.status, inicio))
    .catch((error) => log('ollama', 'precarga', 'ERROR ' + clasificar(error, 300).codigo, inicio));
}

module.exports = {
  PROVEEDORES, consultar, listarPerfiles, debatir, moderar, manejador, precargarOllama
};

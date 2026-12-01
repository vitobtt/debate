require('dotenv').config({ quiet: true });
const express = require('express');
const path = require('path');

const app = express();
const PUERTO = 3000;
const TIEMPO_MAXIMO = 60000;
const TIEMPO_LOCAL = 180000; //un modelo local puede ser lento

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

//funcion reutilizable para las apis con formato openai
async function llamarApi(req, res, config) {
  if (!datosValidos(req.body)) {
    return res.status(400).json({ error: 'Faltan system o messages.' });
  }
  if (!config.key && !config.local) {
    return res.status(500).json({ error: config.nombre + ': falta la API key en el archivo .env.' });
  }

  //los modelos locales no usan key
  const headers = { 'Content-Type': 'application/json' };
  if (config.key) {
    headers['Authorization'] = 'Bearer ' + config.key;
  }

  try {
    const respuesta = await fetch(config.url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        model: config.modelo,
        messages: [{ role: 'system', content: req.body.system }, ...req.body.messages],
        max_tokens: 300
      }),
      signal: AbortSignal.timeout(config.local ? TIEMPO_LOCAL : TIEMPO_MAXIMO)
    });

    //si no llega un json se deja en null
    const datos = await respuesta.json().catch(() => null);

    if (!respuesta.ok) {
      return res.status(502).json({ error: mensajeError(config.nombre, respuesta.status, datos) });
    }

    const reply = quitarThink(datos?.choices?.[0]?.message?.content || '');
    if (!reply) {
      return res.status(502).json({ error: config.nombre + ': ha devuelto una respuesta vacía.' });
    }
    res.json({ reply: reply });
  } catch (error) {
    //fetch lanza TypeError si no puede conectar
    if (config.local && error instanceof TypeError) {
      return res.status(502).json({ error: 'ollama no esta activo, ejecuta ollama serve' });
    }
    errorConexion(res, config.nombre, error);
  }
}

//persona 1, deepseek en local con ollama
app.post('/api/deepseek', (req, res) => llamarApi(req, res, {
  nombre: 'DeepSeek',
  url: 'http://localhost:11434/v1/chat/completions',
  modelo: 'deepseek-llm:7b',
  local: true
}));

//persona 2
app.post('/api/openai', (req, res) => llamarApi(req, res, {
  nombre: 'OpenAI',
  url: 'https://api.openai.com/v1/chat/completions',
  key: process.env.OPENAI_API_KEY,
  modelo: 'gpt-4o-mini'
}));

//persona 3
app.post('/api/mistral', (req, res) => llamarApi(req, res, {
  nombre: 'Mistral',
  url: 'https://api.mistral.ai/v1/chat/completions',
  key: process.env.MISTRAL_API_KEY,
  modelo: 'mistral-small-latest'
}));

//ollama local para pruebas, no usa key
app.post('/api/ollama', async (req, res) => {
  if (!datosValidos(req.body)) {
    return res.status(400).json({ error: 'Faltan system o messages.' });
  }

  try {
    const respuesta = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama3.2', //cambiar por el modelo instalado
        messages: [{ role: 'system', content: req.body.system }, ...req.body.messages],
        stream: false
      }),
      signal: AbortSignal.timeout(TIEMPO_MAXIMO)
    });

    const datos = await respuesta.json().catch(() => null);

    if (!respuesta.ok) {
      const detalle = (datos && datos.error) || 'error ' + respuesta.status;
      return res.status(502).json({ error: 'Ollama: ' + detalle });
    }

    const reply = datos?.message?.content;
    if (!reply) {
      return res.status(502).json({ error: 'Ollama: ha devuelto una respuesta vacía.' });
    }
    res.json({ reply: reply });
  } catch (error) {
    errorConexion(res, 'Ollama', error);
  }
});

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
});

//servidor local con express: monta los mismos handlers que vercel en /api
try {
  //dotenv solo en local; si no hay .env no pasa nada
  require('dotenv').config({ quiet: true });
} catch {
  //sin dotenv se usan las variables del sistema
}

const express = require('express');
const path = require('path');
const { PROVEEDORES, consultar, precargarOllama } = require('./lib/debate');

const app = express();
const PUERTO = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

//mismas funciones que en vercel
app.all('/api/perfiles', require('./api/perfiles'));
app.all('/api/debate', require('./api/debate'));
app.all('/api/config', require('./api/config'));
//la moderacion no pasa por aqui: el navegador llama directo a ollama

//endpoints de prueba de un solo modelo, solo en local (los usa test.js)
async function probarModelo(req, res, config) {
  const body = req.body || {};
  if (typeof body.system !== 'string' || !Array.isArray(body.messages) || !body.messages.length) {
    return res.status(400).json({ error: 'Faltan system o messages.' });
  }
  try {
    const mensajes = [{ role: 'system', content: body.system }, ...body.messages];
    res.json({ reply: await consultar(config, mensajes, 'prueba') });
  } catch (error) {
    res.status(error.status).json({ error: error.detalle });
  }
}

app.post('/api/openai', (req, res) => probarModelo(req, res, PROVEEDORES.openai));
app.post('/api/mistral', (req, res) => probarModelo(req, res, PROVEEDORES.mistral));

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

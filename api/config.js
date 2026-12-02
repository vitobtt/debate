//funcion serverless: get /api/config (url y modelo de ollama, sin keys)
const { manejador, leerConfig } = require('../lib/debate');

module.exports = manejador('GET', leerConfig);

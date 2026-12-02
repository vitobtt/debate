//funcion serverless: post /api/moderacion
const { manejador, moderar } = require('../lib/debate');

module.exports = manejador('POST', moderar);

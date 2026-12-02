//funcion serverless: post /api/debate
const { manejador, debatir } = require('../lib/debate');

module.exports = manejador('POST', debatir);

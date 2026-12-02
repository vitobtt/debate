//funcion serverless: get /api/perfiles
const { manejador, listarPerfiles } = require('../lib/debate');

module.exports = manejador('GET', async () => ({ status: 200, body: listarPerfiles() }));

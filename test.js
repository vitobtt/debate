//prueba los endpoints de openai y mistral, el servidor tiene que estar arrancado
const URL_BASE = 'http://localhost:3000';
const endpoints = ['openai', 'mistral'];

async function probar(id) {
  try {
    const respuesta = await fetch(URL_BASE + '/api/' + id, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system: 'Responde en español con una sola frase corta.',
        messages: [{ role: 'user', content: 'Hola, preséntate.' }]
      })
    });
    const datos = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(datos.error);
    }
    console.log('OK    ' + id + ': ' + datos.reply);
    return true;
  } catch (error) {
    //fetch lanza TypeError si no puede conectar
    const servidorCaido = error instanceof TypeError;
    const mensaje = servidorCaido ? 'el servidor no responde, ejecuta node server.js' : error.message;
    console.log('ERROR ' + id + ': ' + mensaje);
    return false;
  }
}

async function main() {
  let correctos = 0;

  for (const id of endpoints) {
    if (await probar(id)) correctos++;
  }

  console.log('\n' + correctos + ' de ' + endpoints.length + ' funcionan');
  //codigo de salida 1 si alguno falla
  if (correctos < endpoints.length) process.exitCode = 1;
}

main();

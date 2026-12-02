//cliente de ollama para el navegador: la llamada sale del ordenador del usuario, no de vercel
const TIEMPO_OLLAMA = 120000;

//devuelve el texto de /api/chat a trozos, leyendo el ndjson (un json por linea)
async function* streamOllama(url, peticion, signal) {
  let respuesta;
  try {
    respuesta = await fetch(url + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...peticion, stream: true }),
      signal: AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(TIEMPO_OLLAMA)])
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('ollama ha tardado más de 120 s');
    //fetch no distingue cors de conexion rechazada: se explica todo lo que hay que revisar
    throw new Error('no se puede conectar con ' + url + '. Revisa que ollama está abierto (ollama serve), ' +
      'que OLLAMA_ORIGINS incluye ' + location.origin + ' y que el navegador permite el acceso a la red local');
  }

  if (!respuesta.ok) {
    const datos = await respuesta.json().catch(() => null);
    const detalle = (datos && datos.error) || 'error ' + respuesta.status;
    throw new Error(detalle + (respuesta.status === 404 ? ' (ejecuta ollama pull ' + peticion.model + ')' : ''));
  }

  const lector = respuesta.body.getReader();
  const decodificador = new TextDecoder();
  let pendiente = '';

  try {
    while (true) {
      const { value, done } = await lector.read();
      if (done) break;
      pendiente += decodificador.decode(value, { stream: true });

      //solo se procesan las lineas completas, la ultima puede venir a medias
      const lineas = pendiente.split('\n');
      pendiente = lineas.pop();
      for (const linea of lineas) {
        if (!linea.trim()) continue;
        const trozo = JSON.parse(linea);
        if (trozo.error) throw new Error(trozo.error);
        if (trozo.message && trozo.message.content) yield trozo.message.content;
      }
    }
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('ollama ha tardado más de 120 s');
    throw error;
  }
}

//respuestas en streaming de los modelos que se llaman desde el navegador
//solo ollama: openai y mistral van por /api/debate porque sus keys no pueden llegar al navegador
(function (global) {
  const TIEMPO_OLLAMA = 120000; //r1:8b es lento

  //url y modelo de ollama; /api/config los lee de OLLAMA_URL y OLLAMA_MODEL (no son secretos)
  let config = null;
  async function leerConfig() {
    if (config) return config;
    config = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'deepseek-r1:8b' };
    try {
      const respuesta = await fetch('/api/config');
      if (respuesta.ok) Object.assign(config, await respuesta.json());
    } catch {
      //sin servidor se usan los valores por defecto
    }
    config.ollamaUrl = config.ollamaUrl.replace(/\/+$/, '');
    return config;
  }

  //error con los mismos campos que los del servidor
  function fallo(error, detalle) {
    return Object.assign(new Error(error), { error: error, detalle: detalle, fase: 'moderacion', proveedor: 'ollama' });
  }

  //va devolviendo los trozos de texto segun llegan
  async function* streamReply(provider, messages, signal) {
    if (provider !== 'ollama') {
      throw fallo('proveedor no disponible en el navegador', provider + ' se llama desde el servidor (/api/debate)');
    }
    const { ollamaUrl, ollamaModel } = await leerConfig();
    //se corta si se cancela o si pasa el tiempo maximo
    const senales = [AbortSignal.timeout(TIEMPO_OLLAMA)];
    if (signal) senales.push(signal);

    let respuesta;
    try {
      respuesta = await fetch(ollamaUrl + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: ollamaModel,
          messages: messages,
          stream: true,
          keep_alive: '30m', //sigue cargado para el siguiente debate
          options: { num_predict: 2048 } //corta razonamientos eternos
        }),
        signal: AbortSignal.any(senales)
      });
    } catch (error) {
      if (error.name === 'TimeoutError') throw fallo('ollama tarda demasiado', 'más de ' + TIEMPO_OLLAMA / 1000 + ' s sin responder');
      if (error.name === 'AbortError') throw error;
      //cors, ollama apagado o red local bloqueada: el navegador no dice cual
      throw fallo('no se puede conectar con ollama en ' + ollamaUrl,
        'comprueba que ollama está abierto (ollama serve), que OLLAMA_ORIGINS incluye ' + location.origin +
        ' y que el navegador permite el acceso a la red local');
    }

    if (!respuesta.ok) {
      const datos = await respuesta.json().catch(() => ({}));
      if (respuesta.status === 404) throw fallo('ollama no tiene el modelo ' + ollamaModel, 'ejecuta ollama pull ' + ollamaModel);
      if (respuesta.status === 403) throw fallo('ollama rechaza este origen', 'añade ' + location.origin + ' a OLLAMA_ORIGINS y reinicia ollama');
      throw fallo('fallo en ollama', datos.error || 'error HTTP ' + respuesta.status);
    }

    //ndjson: un objeto json por linea
    const lector = respuesta.body.pipeThrough(new TextDecoderStream()).getReader();
    let resto = '';
    try {
      while (true) {
        const { value, done } = await lector.read();
        if (done) break;
        resto += value;
        const lineas = resto.split('\n');
        resto = lineas.pop(); //la ultima puede venir a medias
        for (const linea of lineas) {
          if (!linea.trim()) continue;
          const datos = JSON.parse(linea);
          if (datos.error) throw fallo('fallo en ollama', datos.error);
          if (datos.message && datos.message.content) yield datos.message.content;
        }
      }
    } catch (error) {
      if (error.name === 'TimeoutError') throw fallo('ollama tarda demasiado', 'más de ' + TIEMPO_OLLAMA / 1000 + ' s sin terminar');
      throw error;
    }
  }

  global.streamReply = streamReply;
})(window);

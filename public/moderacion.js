//codigo de la moderacion compartido entre el servidor (require) y el navegador (window.Moderacion)
(function (exportar) {
  const SYSTEM_MODERADOR = 'Eres DeepSeek, el moderador neutral de un debate entre OpenAI y Mistral. ' +
    'Lee el diálogo completo y responde SOLO con un objeto JSON válido, sin texto antes ni después y sin markdown, ' +
    'con esta forma exacta: {"acuerdos": ["..."], "desacuerdos": ["..."], "cuestionAbierta": "..."}. ' +
    'acuerdos son ideas que aceptan los DOS participantes; desacuerdos son puntos en los que discrepan, ' +
    'indicando qué defiende cada uno. Como máximo 3 frases cortas en español en cada lista, sin repetir ' +
    'una misma idea en las dos. cuestionAbierta es una sola pregunta que el debate deja sin resolver.';

  const NOMBRES = { openai: 'OpenAI', mistral: 'Mistral' };

  //quita el razonamiento, aunque venga sin cerrar
  function quitarThink(texto) {
    return String(texto || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  }

  //body de /api/chat de ollama para moderar el dialogo
  function crearPeticion(pregunta, turnos, nombresPerfil, modelo, stream) {
    const dialogo = 'Pregunta: ' + pregunta + '\n\n' + turnos.map((item) =>
      'Turno ' + item.turno + ' - ' + NOMBRES[item.participante] +
      ' (' + nombresPerfil[item.participante] + '): ' + item.texto).join('\n');

    return {
      model: modelo,
      stream: stream,
      keep_alive: '30m', //sigue cargado para el siguiente debate
      options: { num_predict: 2048 }, //corta razonamientos eternos antes de los 120 s
      messages: [
        { role: 'system', content: SYSTEM_MODERADOR },
        { role: 'user', content: dialogo },
        //think vacio: r1 se salta el razonamiento, que a veces pasa de 120 s
        { role: 'assistant', content: '<think>\n\n</think>\n\n' }
      ]
    };
  }

  //busca el primer objeto { ... } equilibrado dentro del texto
  function primerObjeto(texto) {
    const inicio = texto.indexOf('{');
    if (inicio === -1) return null;
    const abiertos = [];
    let enCadena = false;
    for (let i = inicio; i < texto.length; i++) {
      const c = texto[i];
      if (enCadena) {
        if (c === '\\') i++;
        else if (c === '"') enCadena = false;
      } else if (c === '"') enCadena = true;
      else if (c === '{' || c === '[') abiertos.push(c === '{' ? '}' : ']');
      else if (c === '}' || c === ']') {
        abiertos.pop();
        if (!abiertos.length) return texto.slice(inicio, i + 1);
      }
    }
    //r1 a veces corta el final: se cierra lo que quede abierto
    return texto.slice(inicio) + (enCadena ? '"' : '') + abiertos.reverse().join('');
  }

  //de la respuesta de r1 al objeto de moderacion
  function parsearModeracion(bruto) {
    const texto = quitarThink(bruto).replace(/```(?:json)?/gi, '').trim();
    let datos = null;
    try {
      datos = JSON.parse(texto);
    } catch {
      try {
        datos = JSON.parse(primerObjeto(texto));
      } catch {
        datos = null;
      }
    }

    if (!datos || typeof datos !== 'object') {
      return { participante: 'deepseek', textoBruto: texto || bruto };
    }
    const lista = (valor) => (Array.isArray(valor) ? valor.map(String) : valor ? [String(valor)] : []);
    return {
      participante: 'deepseek',
      acuerdos: lista(datos.acuerdos),
      desacuerdos: lista(datos.desacuerdos),
      cuestionAbierta: String(datos.cuestionAbierta || '')
    };
  }

  exportar({ quitarThink, crearPeticion, parsearModeracion });
})(typeof module === 'object' && module.exports
  ? (api) => { module.exports = api; }
  : (api) => { window.Moderacion = api; });

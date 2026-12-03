//prompt y parseo de la moderacion de deepseek
//se usa en el servidor (require) y en el navegador (window.Moderacion)
(function (global) {
  const Catalogo = typeof require === 'function' ? require('./catalogo') : global.Catalogo;
  const { MODERADORA, instrucciones, validarExpresion } = Catalogo;

  const SYSTEM_MODERADOR = 'Eres Mia Toretto, hermana de Dominic Toretto, y moderas de forma neutral un debate entre tu hermano Toretto y Brian. ' +
    'Aunque uno sea tu hermano, no tomas partido. ' +
    'Lee el diálogo completo y responde SOLO con un objeto JSON válido, sin texto antes ni después y sin markdown, ' +
    'con esta forma exacta: {"acuerdos": ["..."], "desacuerdos": ["..."], "cuestionAbierta": "...", "expresion": "..."}. ' +
    'acuerdos son ideas que aceptan los DOS participantes; desacuerdos son puntos en los que discrepan, ' +
    'indicando qué defiende cada uno. Como máximo 3 frases cortas en español en cada lista, sin repetir ' +
    'una misma idea en las dos. cuestionAbierta es una sola pregunta que el debate deja sin resolver. ' +
    'expresion es el gesto de tu avatar al presentar la síntesis; usa exactamente uno de estos valores:\n' +
    instrucciones(MODERADORA);

  const NOMBRES = { openai: 'Toretto', mistral: 'Brian' };

  //quita el razonamiento, aunque venga sin cerrar
  function quitarThink(texto) {
    return String(texto || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  }

  //mensajes para /api/chat de ollama
  function crearMensajes(pregunta, turnos, nombresPerfil) {
    const dialogo = 'Pregunta: ' + pregunta + '\n\n' + turnos.map((item) =>
      'Turno ' + item.turno + ' - ' + NOMBRES[item.modelo] +
      ' (' + nombresPerfil[item.modelo] + '): ' + item.texto).join('\n');

    return [
      { role: 'system', content: SYSTEM_MODERADOR },
      { role: 'user', content: dialogo },
      //think vacio: r1 se salta el razonamiento, que a veces pasa de 120 s
      { role: 'assistant', content: '<think>\n\n</think>\n\n' }
    ];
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

  //saca el objeto json de la respuesta de cualquier modelo: { datos, texto } con datos null si no hay json
  function leerJson(bruto) {
    const texto = quitarThink(bruto).replace(/```(?:json)?/gi, '').trim();
    for (const candidato of [texto, primerObjeto(texto)]) {
      try {
        const datos = JSON.parse(candidato);
        if (datos && typeof datos === 'object' && !Array.isArray(datos)) return { datos: datos, texto: texto };
      } catch {
        //se prueba el siguiente candidato
      }
    }
    return { datos: null, texto: texto };
  }

  //de la respuesta de r1 al objeto de moderacion
  function parsearModeracion(bruto) {
    const { datos, texto } = leerJson(bruto);

    if (!datos) {
      return { modelo: 'deepseek', textoBruto: texto || bruto, expresion: validarExpresion('') };
    }
    const lista = (valor) => (Array.isArray(valor) ? valor.map(String) : valor ? [String(valor)] : []);
    return {
      modelo: 'deepseek',
      acuerdos: lista(datos.acuerdos),
      desacuerdos: lista(datos.desacuerdos),
      cuestionAbierta: String(datos.cuestionAbierta || ''),
      expresion: validarExpresion(datos.expresion)
    };
  }

  const Moderacion = { quitarThink, crearMensajes, leerJson, parsearModeracion };
  if (typeof module === 'object' && module.exports) module.exports = Moderacion;
  else global.Moderacion = Moderacion;
})(typeof window !== 'undefined' ? window : globalThis);

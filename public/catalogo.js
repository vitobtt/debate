//catalogo de expresiones de boopface 0.9.2 (los 28 estados, comprobados con play() en el navegador)
//un unico archivo: el servidor lo carga con require y el navegador como window.Catalogo
(function (exportar) {
  const CATALOGO = [
    'idle', 'bored', 'waiting-spin', 'waiting-wrap', 'waiting-wave', 'input', 'affirm', 'success',
    'failure', 'wary', 'inspect', 'observe', 'think', 'ponder', 'bow', 'angry', 'refuse', 'shake',
    'surprise', 'love', 'wink', 'smug', 'bounce', 'smug-bounce', 'dizzy', 'random', 'sleep', 'wake'
  ];

  //cuando usar cada una
  const GUIA = {
    'idle': 'neutral, sin una emoción marcada',
    'bored': 'aburrimiento, no pasa nada desde hace rato',
    'waiting-spin': 'espera con los ojos girando',
    'waiting-wrap': 'espera con los ojos saliendo por un lado',
    'waiting-wave': 'espera con los ojos subiendo y bajando',
    'input': 'el usuario está escribiendo',
    'affirm': 'el rival aporta una evidencia o un argumento convincente',
    'success': 'se llega a una conclusión clara o a un acuerdo',
    'failure': 'algo ha fallado',
    'wary': 'dudas de una afirmación del rival',
    'inspect': 'examinas con lupa un dato o una cifra',
    'observe': 'te fijas con atención en un detalle que merece mirarse de cerca',
    'think': 'necesitas pensar antes de responder',
    'ponder': 'reflexionas sopesando pros y contras',
    'bow': 'te despides o agradeces, útil en la intervención final',
    'angry': 'algo te parece inaceptable',
    'refuse': 'rechazas una propuesta del rival',
    'shake': 'discrepas con firmeza',
    'surprise': 'el rival dice algo inesperado',
    'love': 'gratitud o un acuerdo profundo con el rival',
    'wink': 'ironía o broma amable',
    'smug': 'estás satisfecho con tu argumento',
    'bounce': 'entusiasmo por una idea',
    'smug-bounce': 'acabas de ganar un punto y lo celebras un poco',
    'dizzy': 'el argumento del rival es enrevesado o confuso',
    'random': 'momento de azar o de juego',
    'sleep': 'sin actividad durante mucho tiempo',
    'wake': 'vuelve la actividad'
  };

  //subconjuntos para los prompts: sin waiting-*, input, sleep, wake ni otros estados de la interfaz
  const DEBATE = ['idle', 'affirm', 'wary', 'inspect', 'observe', 'think', 'ponder', 'bow', 'refuse', 'shake',
    'surprise', 'wink', 'smug', 'smug-bounce', 'bounce', 'success', 'dizzy', 'angry', 'love'];
  const MODERADORA = ['idle', 'think', 'ponder', 'inspect', 'observe', 'affirm', 'success', 'bow', 'wary', 'surprise'];

  const POR_DEFECTO = 'idle';

  //lista para el prompt: "- wary: dudas de una afirmacion"
  function instrucciones(permitidas) {
    return permitidas.map((nombre) => '- ' + nombre + ': ' + GUIA[nombre]).join('\n');
  }

  //si falta o no esta en el catalogo, idle
  function validarExpresion(valor) {
    const limpia = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
    return CATALOGO.includes(limpia) ? limpia : POR_DEFECTO;
  }

  exportar({ CATALOGO, GUIA, DEBATE, MODERADORA, POR_DEFECTO, instrucciones, validarExpresion });
})(typeof module === 'object' && module.exports
  ? (api) => { module.exports = api; }
  : (api) => { window.Catalogo = api; });

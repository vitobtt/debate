//la x del fondo en svg: una sola silueta (union de los dos brazos) con bisel cromado
//escalonado y una cara lacada que iluminan los faros de los coches al encenderse
//la geometria es la misma que usa fondo.js para apoyar el coche: no cambiar sin cambiarla alli
(function () {
  const svg = document.querySelector('.x-svg');
  if (!svg) return;
  const NS = 'http://www.w3.org/2000/svg';

  //brazos en fracciones de la pantalla (los mismos que tenia el css)
  //brazo 1 baja hacia la derecha, brazo 2 sube hacia la derecha
  const BRAZO_1 = [[0.06, 0], [0.30, 0], [0.94, 1], [0.70, 1]];
  const BRAZO_2 = [[0.70, 0], [0.94, 0], [0.30, 1], [0.06, 1]];

  //corte de las rectas p1-p2 y p3-p4
  function corte(p1, p2, p3, p4) {
    const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
    const a = p1[0] * p2[1] - p1[1] * p2[0];
    const b = p3[0] * p4[1] - p3[1] * p4[0];
    return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
  }

  //contorno de la x completa: 12 vertices, con las cuatro muescas del cruce
  function contorno(ancho, alto) {
    const e = (p) => [p[0] * ancho, p[1] * alto];
    const [A, B, C, D] = BRAZO_1.map(e);
    const [E, F, G, H] = BRAZO_2.map(e);
    const arriba = corte(B, C, H, E);
    const derecha = corte(F, G, B, C);
    const abajo = corte(D, A, G, F);
    const izquierda = corte(H, E, A, D);
    return [A, B, arriba, E, F, derecha, C, D, abajo, G, H, izquierda];
  }

  function nodo(tipo, atributos, padre) {
    const el = document.createElementNS(NS, tipo);
    for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
    if (padre) padre.appendChild(el);
    return el;
  }

  function dibujar() {
    const ancho = document.documentElement.clientWidth;
    const alto = document.documentElement.clientHeight;
    svg.setAttribute('viewBox', '0 0 ' + ancho + ' ' + alto);
    svg.replaceChildren();

    const puntos = contorno(ancho, alto).map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    //ancho del bisel segun el tamano de la pantalla
    const bisel = Math.max(9, Math.min(ancho, alto) * 0.02);

    const defs = nodo('defs', {}, svg);
    const recorte = nodo('clipPath', { id: 'x-recorte' }, defs);
    nodo('polygon', { points: puntos }, recorte);

    //cromo: bandas de luz repetidas en diagonal, como metal pulido
    const cromo = nodo('linearGradient', {
      id: 'x-cromo', gradientUnits: 'userSpaceOnUse', spreadMethod: 'reflect',
      x1: 0, y1: 0, x2: ancho * 0.12, y2: alto * 0.16
    }, defs);
    [[0, '#f2f5f9'], [0.3, '#8c95a3'], [0.48, '#3a404a'], [0.62, '#c9d0da'], [0.85, '#6b7380'], [1, '#e9edf2']]
      .forEach(([o, c]) => nodo('stop', { offset: o, 'stop-color': c }, cromo));

    //filo brillante del borde, mas claro arriba a la izquierda (luz neumorfica)
    const filo = nodo('linearGradient', { id: 'x-filo', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: ancho, y2: alto }, defs);
    [[0, '#ffffff'], [0.5, '#b9c1cc'], [1, '#5b636f']].forEach(([o, c]) => nodo('stop', { offset: o, 'stop-color': c }, filo));

    //cara lacada en reposo
    const laca = nodo('linearGradient', { id: 'x-laca', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: ancho, y2: alto }, defs);
    [[0, '#2a2e36'], [0.5, '#1e2127'], [1, '#15171b']].forEach(([o, c]) => nodo('stop', { offset: o, 'stop-color': c }, laca));

    //luz de los faros sobre la cara: un degradado por coche que nace en su faro
    //fondo.js mueve cada degradado (gradientTransform) para seguir al coche
    for (const id of ['x-luz-izq', 'x-luz-der']) {
      const luz = nodo('radialGradient', { id: id, gradientUnits: 'userSpaceOnUse', cx: 0, cy: 0, r: 1, fx: -0.55, fy: 0 }, defs);
      [[0, 'rgba(255, 244, 222, 0.62)'], [0.25, 'rgba(255, 236, 205, 0.34)'], [0.55, 'rgba(255, 226, 190, 0.12)'], [1, 'rgba(255, 220, 180, 0)']]
        .forEach(([o, c]) => nodo('stop', { offset: o, 'stop-color': c }, luz));
    }

    //cara: acero cepillado (textura.js) con el sombreado de la laca por encima
    const tex = window.TEXTURAS && window.TEXTURAS.acero;
    if (tex) {
      const acero = nodo('pattern', { id: 'x-acero', patternUnits: 'userSpaceOnUse', width: 512, height: 512 }, defs);
      nodo('image', { href: tex, width: 512, height: 512 }, acero);
      nodo('polygon', { class: 'x-cara', points: puntos, fill: 'url(#x-acero)' }, svg);
      nodo('polygon', { points: puntos, fill: 'url(#x-laca)', opacity: 0.55 }, svg);
    } else {
      nodo('polygon', { class: 'x-cara', points: puntos, fill: 'url(#x-laca)' }, svg);
    }
    //solo ilumina la cara de la x, nunca el fondo
    const encendida = nodo('g', { class: 'x-retroiluminada', 'clip-path': 'url(#x-recorte)' }, svg);
    nodo('polygon', { points: puntos, fill: 'url(#x-luz-izq)' }, encendida);
    nodo('polygon', { points: puntos, fill: 'url(#x-luz-der)' }, encendida);

    //bisel: trazos centrados en el borde y recortados por dentro, del mas ancho al mas fino
    //de fuera a dentro: filo brillante, ranura oscura, banda de cromo y sombra que separa la cara
    const marco = nodo('g', { class: 'x-bisel', 'clip-path': 'url(#x-recorte)', fill: 'none', 'stroke-linejoin': 'miter', 'stroke-miterlimit': 8 }, svg);
    nodo('polygon', { points: puntos, stroke: 'rgba(0,0,0,0.75)', 'stroke-width': (bisel + 3) * 2 }, marco);
    nodo('polygon', { points: puntos, stroke: 'url(#x-cromo)', 'stroke-width': bisel * 2 }, marco);
    nodo('polygon', { points: puntos, stroke: '#0c0d10', 'stroke-width': bisel * 0.62 * 2 }, marco);
    nodo('polygon', { class: 'x-filo', points: puntos, stroke: 'url(#x-filo)', 'stroke-width': bisel * 0.3 * 2 }, marco);
  }

  let espera = null;
  dibujar();
  window.addEventListener('resize', () => {
    clearTimeout(espera);
    espera = setTimeout(dibujar, 100);
  });
})();

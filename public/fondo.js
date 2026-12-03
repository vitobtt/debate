//dos chargers 3d, uno en cada brazo de la x, con la misma inclinacion que el brazo que pisan
//al hacer scroll o mientras las ias debaten levantan el morro (caballito), encienden las luces
//y sus faros alumbran la cara de la x (degradados de x.js)
(function () {
  //inclinacion visual del coche en el .glb: linea entre los centros de las ruedas,
  //medida en el render (las ruedas traseras son mas grandes que las delanteras)
  const INCLINACION_MODELO = 16.4;
  //los brazos de la x (x.js) avanzan 0,64 del ancho de abajo arriba
  const AVANCE = 0.64;
  //punto de apoyo de la rueda trasera dentro del recuadro del visor (vista 2:1 de 6,4 m x 3,2 m)
  const APOYO_X = 0.302;
  const APOYO_Y = 0.878;
  //cuanto sube por la rampa sobre la carretera, en proporcion al alto del visor:
  //lo justo para que el parachoques trasero no se hunda en el asfalto
  const SUBIDA = 0.11;
  //tiempo sin scroll antes de bajar el morro y apagar las luces
  const PAUSA_SCROLL = 900;
  //el neumatico se hunde unos pixeles en el borde: apoyado, no tangente
  const HUNDIR = 3;
  //en reposo la rueda pisa el asfalto a esta altura de la carretera (0 = borde de abajo, 1 = borde de arriba)
  const EN_CARRETERA = 0.55;

  //cada coche: lado, de donde sale su brazo (abajo) y hacia donde sube
  //izquierda: brazo que sube hacia la derecha, de (6%, abajo) a (70%, arriba)
  //derecha: brazo que sube hacia la izquierda, de (94%, abajo) a (30%, arriba); camara por el otro costado
  const LADOS = {
    izquierda: { inicio: 0.06, direccion: 1, apoyoX: APOYO_X, luz: 'x-luz-izq' },
    derecha: { inicio: 0.94, direccion: -1, apoyoX: 1 - APOYO_X, luz: 'x-luz-der' }
  };

  const carretera = document.querySelector('.carretera');
  const fondo = document.querySelector('.fondo');
  const coches = [...document.querySelectorAll('.coche-3d')].map((el) => {
    const lado = LADOS[el.dataset.lado];
    return {
      el: el,
      lado: lado,
      faro: el.querySelector('.faro'),
      haz: document.querySelector('.haz[data-coche="' + el.dataset.lado + '"]'),
      destello: document.querySelector('.destello[data-coche="' + el.dataset.lado + '"]'),
      pilotos: null
    };
  });
  if (!coches.length) return;
  let anguloX = 0;

  function colocar() {
    //la x ocupa el area visible sin la barra de scroll
    const ancho = document.documentElement.clientWidth;
    const alto = document.documentElement.clientHeight;
    anguloX = Math.atan2(alto, AVANCE * ancho) * 180 / Math.PI;
    for (const c of coches) {
      const altura = (carretera ? carretera.offsetHeight : 0) + SUBIDA * c.el.offsetHeight;
      const d = c.lado.direccion;
      //el giro que falta para igualar el brazo: antihorario a la izquierda, horario a la derecha
      //en la rampa: el giro que falta para igualar el brazo; en la carretera: el que deja el coche plano
      c.el.style.setProperty('--giro-rampa', (d * (INCLINACION_MODELO - anguloX)).toFixed(2) + 'deg');
      c.el.style.setProperty('--giro-reposo', (d * INCLINACION_MODELO).toFixed(2) + 'deg');
      c.el.style.setProperty('--sentido', -d);
      c.el.style.setProperty('--inclinacion-modelo', (d * INCLINACION_MODELO) + 'deg');
      c.el.style.transformOrigin = (c.lado.apoyoX * 100).toFixed(1) + '% ' + (APOYO_Y * 100).toFixed(1) + '%';

      //punto del borde del brazo a la altura de la carretera: ahi apoya la rueda trasera
      const y = alto - altura;
      const rad = anguloX * Math.PI / 180;
      const x = c.lado.inicio * ancho + d * (altura / alto) * AVANCE * ancho + d * HUNDIR * Math.sin(rad);
      const yApoyo = y + HUNDIR * Math.cos(rad);
      c.el.style.left = (x - c.lado.apoyoX * c.el.offsetWidth).toFixed(1) + 'px';
      c.el.style.top = (yApoyo - APOYO_Y * c.el.offsetHeight).toFixed(1) + 'px';

      //reposo: rueda trasera sobre el asfalto, en el pie de su brazo, lista para subir
      const alturaReposo = (carretera ? carretera.offsetHeight : 0) * EN_CARRETERA;
      const xReposo = c.lado.inicio * ancho + d * (alturaReposo / alto) * AVANCE * ancho;
      c.el.style.setProperty('--dx-reposo', (xReposo - x).toFixed(1) + 'px');
      c.el.style.setProperty('--dy-reposo', ((alto - alturaReposo) - yApoyo).toFixed(1) + 'px');
    }
  }

  //pilotos traseros: su material es solo suyo, se encienden en el propio modelo
  for (const c of coches) {
    c.el.addEventListener('load', () => {
      c.pilotos = c.el.model && c.el.model.getMaterialByName('PaletteMaterial005');
      aplicar();
    });
  }

  function luces(c, encender) {
    if (!c.pilotos) return;
    try {
      c.pilotos.setEmissiveFactor(encender ? [1, 0.08, 0.05] : [0.18, 0.0016, 0.0016]);
      if (typeof c.pilotos.setEmissiveStrength === 'function') c.pilotos.setEmissiveStrength(encender ? 6 : 1);
    } catch {
      //sin luces en el modelo; los haces siguen funcionando
    }
  }

  let scrollActivo = false;
  let temporizador = null;

  function aplicar() {
    const activo = scrollActivo || document.body.classList.contains('debatiendo');
    for (const c of coches) {
      c.el.classList.toggle('encendido', activo);
      if (c.haz) c.haz.classList.toggle('encendido', activo);
      if (c.destello) c.destello.classList.toggle('encendido', activo);
      luces(c, activo);
    }
    //la x se enciende a la vez que los coches
    if (fondo) fondo.classList.toggle('luces', activo);
    moviendoHasta = performance.now() + 1000;
    vigilar();
  }

  //coloca un degradado de x.js: nace en (x, y), apunta al angulo dado y se abre como un cono suave
  function alumbrar(id, x, y, angulo, largo) {
    const luz = document.getElementById(id);
    if (!luz) return;
    luz.setAttribute('gradientTransform',
      'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + angulo.toFixed(2) + ') ' +
      'translate(' + (largo * 0.55).toFixed(1) + ' 0) scale(' + largo.toFixed(1) + ' ' + (largo * 0.42).toFixed(1) + ')');
  }

  //haces y luz sobre la x siguen a los faros en cada fotograma mientras haya luz o movimiento
  let siguiendo = false;
  //tras subir o bajar se sigue un rato mas: la transicion de la rampa dura menos de un segundo
  let moviendoHasta = 0;
  function seguir() {
    const largo = document.documentElement.clientWidth * 0.5;
    let moviendo = false;
    for (const c of coches) {
      if (!c.faro) continue;
      const caja = c.faro.getBoundingClientRect();
      const estilo = getComputedStyle(c.el);
      const levante = parseFloat(estilo.getPropertyValue('--levante')) || 0;
      const giro = parseFloat(estilo.getPropertyValue('--giro')) || 0;
      if (levante > 0.05 || performance.now() < moviendoHasta) moviendo = true;
      const fx = caja.left + caja.width / 2;
      const fy = caja.top + caja.height / 2;
      //hacia donde apunta el morro en pantalla: la pendiente del brazo mas el caballito
      const pendiente = INCLINACION_MODELO - c.lado.direccion * giro + levante;
      const angulo = c.lado.direccion > 0 ? -pendiente : 180 + pendiente;
      if (c.haz) {
        c.haz.style.left = fx + 'px';
        c.haz.style.top = fy + 'px';
        c.haz.style.transform = 'translateY(-50%) rotate(' + angulo.toFixed(2) + 'deg)';
      }
      if (c.destello) {
        c.destello.style.left = fx + 'px';
        c.destello.style.top = fy + 'px';
      }
      alumbrar(c.lado.luz, fx, fy, angulo, largo);
    }
    const encendido = coches[0].el.classList.contains('encendido');
    if (encendido || moviendo) requestAnimationFrame(seguir);
    else siguiendo = false;
  }

  function vigilar() {
    if (siguiendo) return;
    siguiendo = true;
    requestAnimationFrame(seguir);
  }

  window.addEventListener('scroll', () => {
    scrollActivo = true;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { scrollActivo = false; aplicar(); }, PAUSA_SCROLL);
    aplicar();
  }, { passive: true });

  //script.js pone la clase debatiendo en el body mientras se genera o se reproduce el debate
  new MutationObserver(aplicar).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  colocar();
  window.addEventListener('resize', colocar);
})();

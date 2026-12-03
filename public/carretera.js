//asfalto desgastado generado por codigo en un canvas: relieve, grietas, parches,
//manchas de aceite, marcas de goma, piedrecitas y la linea central gastada
//semilla fija: la carretera sale siempre igual
(function () {
  const lienzo = document.querySelector('.carretera-lienzo');
  if (!lienzo) return;
  const SEMILLA = 1970;

  //---azar y ruido---

  //generador con semilla (mulberry32)
  function azar(semilla) {
    let a = semilla >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  //valor pseudoaleatorio fijo para cada punto de la rejilla
  function hash(x, y, s) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  //ruido de valor suavizado
  function ruido(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s);
    const c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  //varias octavas: de manchas grandes a grano fino
  function fbm(x, y, s, octavas) {
    let total = 0, amp = 0.5, freq = 1, norma = 0;
    for (let i = 0; i < octavas; i++) {
      total += ruido(x * freq, y * freq, s + i * 17) * amp;
      norma += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return total / norma;
  }

  //---generacion---

  //el calculo va en tandas de ~12 ms para no frenar la animacion del coche 3d
  let turno = 0;
  //entre tanda y tanda se deja pintar un fotograma
  const ceder = () => new Promise((listo) => requestAnimationFrame(() => setTimeout(listo, 0)));

  async function generar() {
    const miTurno = ++turno;
    let reloj = performance.now();
    //devuelve false si otra generacion (por un resize) ha empezado despues
    async function respirar() {
      if (performance.now() - reloj < 12) return true;
      await ceder();
      reloj = performance.now();
      return miTurno === turno;
    }
    const escala = Math.min(window.devicePixelRatio || 1, 2);
    const ancho = Math.max(1, Math.round(lienzo.clientWidth * escala));
    const alto = Math.max(1, Math.round(lienzo.clientHeight * escala));
    //se dibuja en un canvas aparte y se copia al final: la carretera vieja no desaparece mientras tanto
    const borrador = document.createElement('canvas');
    borrador.width = ancho;
    borrador.height = alto;
    const ctx = borrador.getContext('2d');
    const r = azar(SEMILLA);
    //tamano de referencia: los detalles escalan con la altura de la carretera
    const k = alto / 90;
    const n = ancho * alto;

    const altura = new Float32Array(n); //relieve
    const tono = new Float32Array(n); //claridad del asfalto (desgaste, parches)
    const aceite = new Float32Array(n); //0..1
    const sellado = new Float32Array(n); //grietas selladas con alquitran
    const pintura = new Float32Array(n); //0..1
    const hendidura = new Float32Array(n); //fondo oscuro de las grietas, 0..1

    //1. relieve base: ondulacion suave + arido + grano fino
    for (let y = 0; y < alto; y++) {
      if (!(await respirar())) return;
      for (let x = 0; x < ancho; x++) {
        const i = y * ancho + x;
        const ondulacion = fbm(x / (60 * k), y / (60 * k), 3, 3);
        const arido = fbm(x / (2.2 * k), y / (2.2 * k), 11, 3);
        const grano = hash(x, y, 29);
        //el arido asoma en granos: se marcan los picos
        const piedra = Math.max(0, arido - 0.55) * 3.2;
        altura[i] = ondulacion * 0.6 + piedra * 1.1 + grano * 0.35;
        //asfalto mas claro (gastado) en las rodadas y mas oscuro por zonas
        const desgaste = fbm(x / (140 * k), y / (25 * k), 41, 4);
        tono[i] = 0.9 + (desgaste - 0.5) * 0.45 + piedra * 0.35;
      }
    }

    //2. parches de reasfaltado: mas oscuros, grano mas fino y junta marcada
    const parches = Math.max(2, Math.round(ancho / (420 * k)));
    for (let p = 0; p < parches; p++) {
      const pw = (90 + r() * 220) * k, ph = (alto * (0.35 + r() * 0.5));
      const px = r() * (ancho - pw), py = r() * (alto - ph);
      const oscuro = 0.72 + r() * 0.12;
      //la banda de alquitran (sellado) desborda el parche por fuera y por dentro, con ancho irregular
      const margen = 5 * k;
      for (let y = Math.max(0, Math.floor(py - margen)); y < py + ph + margen && y < alto; y++) {
        for (let x = Math.max(0, Math.floor(px - margen)); x < px + pw + margen && x < ancho; x++) {
          const i = y * ancho + x;
          //bordes irregulares
          const borde = Math.min(x - px, px + pw - x, y - py, py + ph - y);
          const irregular = (fbm(x / (6 * k), y / (6 * k), 53 + p, 2) - 0.5) * 6 * k;
          const dist = borde + irregular;
          //ancho de la banda: la brocha deja mas o menos producto
          const banda = (1.6 + fbm(x / (14 * k), y / (14 * k), 57 + p, 2) * 3.2) * k;
          if (Math.abs(dist) < banda) {
            //alquitran: tapa el grano y deja el relieve casi liso
            sellado[i] = Math.min(1, (banda - Math.abs(dist)) / (0.8 * k));
            altura[i] = altura[i] * 0.25 + 0.05;
            continue;
          }
          if (dist < 0) continue;
          tono[i] = oscuro + (hash(x, y, 61) - 0.5) * 0.08;
          altura[i] = altura[i] * 0.45 + 0.15;
        }
      }
    }

    //3. grietas: caminos aleatorios que se ramifican
    function grieta(x, y, angulo, largo, grosor, profundidad) {
      for (let paso = 0; paso < largo; paso++) {
        angulo += (r() - 0.5) * 0.7;
        x += Math.cos(angulo);
        y += Math.sin(angulo) * 0.8;
        if (x < 0 || x >= ancho || y < 0 || y >= alto) return;
        const g = Math.max(0.6, grosor * (1 - paso / largo));
        for (let dy = -Math.ceil(g); dy <= Math.ceil(g); dy++) {
          for (let dx = -Math.ceil(g); dx <= Math.ceil(g); dx++) {
            const d = Math.hypot(dx, dy);
            if (d > g) continue;
            const xx = Math.round(x + dx), yy = Math.round(y + dy);
            if (xx < 0 || xx >= ancho || yy < 0 || yy >= alto) continue;
            const i = yy * ancho + xx;
            const fuerza = 1 - d / (g + 0.5);
            //poco hundimiento para el relieve; lo que se ve es el fondo oscuro
            altura[i] -= profundidad * 0.35 * fuerza;
            hendidura[i] = Math.max(hendidura[i], fuerza * profundidad / 1.4);
          }
        }
        //ramas
        if (r() < 0.012 && largo - paso > 20) {
          grieta(x, y, angulo + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.8), (largo - paso) * 0.5, grosor * 0.6, profundidad * 0.8);
        }
      }
    }
    const grietas = Math.max(3, Math.round(ancho / (160 * k)));
    for (let g = 0; g < grietas; g++) {
      grieta(r() * ancho, r() * alto, r() * Math.PI * 2, (60 + r() * 220) * k, (0.8 + r() * 1.2) * k, 1.4);
    }
    //piel de cocodrilo en un par de zonas: muchas grietas cortas juntas
    for (let z = 0; z < 2; z++) {
      const cx = r() * ancho, cy = alto * (0.3 + r() * 0.4);
      for (let g = 0; g < 18; g++) {
        grieta(cx + (r() - 0.5) * 70 * k, cy + (r() - 0.5) * 30 * k, r() * Math.PI * 2, (8 + r() * 18) * k, 0.7 * k, 1.1);
      }
    }

    //4. manchas de aceite: bordes deshilachados
    const manchas = Math.max(3, Math.round(ancho / (300 * k)));
    for (let m = 0; m < manchas; m++) {
      const mx = r() * ancho, my = alto * (0.25 + r() * 0.55);
      const rx = (14 + r() * 40) * k, ry = rx * (0.35 + r() * 0.3);
      for (let y = Math.max(0, Math.floor(my - ry * 1.6)); y < Math.min(alto, my + ry * 1.6); y++) {
        for (let x = Math.max(0, Math.floor(mx - rx * 1.6)); x < Math.min(ancho, mx + rx * 1.6); x++) {
          const d = Math.hypot((x - mx) / rx, (y - my) / ry);
          const forma = d + (fbm(x / (9 * k), y / (9 * k), 71 + m, 3) - 0.5) * 0.9;
          if (forma < 1) {
            const i = y * ancho + x;
            aceite[i] = Math.max(aceite[i], Math.min(1, (1 - forma) * 2.2) * (0.55 + r() * 0.1));
          }
        }
      }
    }

    //5. linea central discontinua con la pintura gastada
    const largoTramo = 48 * k, hueco = 48 * k, grosorLinea = 3.2 * k;
    const centroLinea = alto * 0.55;
    for (let y = Math.floor(centroLinea - grosorLinea); y <= centroLinea + grosorLinea; y++) {
      if (y < 0 || y >= alto) continue;
      for (let x = 0; x < ancho; x++) {
        if (x % (largoTramo + hueco) > largoTramo) continue;
        if (Math.abs(y - centroLinea) > grosorLinea / 2) continue;
        const i = y * ancho + x;
        //la pintura salta donde mas rozan los coches y deja ver el arido
        const gasto = fbm(x / (7 * k), y / (3 * k), 89, 3) + (hash(x, y, 97) - 0.5) * 0.3;
        pintura[i] = gasto < 0.62 ? 1 : 0;
      }
    }

    //6. pixeles: color base iluminado por el relieve (luz arriba a la izquierda)
    const img = ctx.createImageData(ancho, alto);
    const datos = img.data;
    for (let y = 0; y < alto; y++) {
      if (!(await respirar())) return;
      for (let x = 0; x < ancho; x++) {
        const i = y * ancho + x;
        const izq = altura[y * ancho + Math.max(0, x - 1)];
        const arr = altura[Math.max(0, y - 1) * ancho + x];
        //pendiente hacia la luz: lo que mira arriba-izquierda brilla, lo demas hace sombra
        //limitada: un relieve fuerte no debe convertir un borde en una linea blanca
        const luz = Math.max(-0.45, Math.min(0.45, (altura[i] - izq) * 0.9 + (altura[i] - arr) * 0.9));
        let base = (52 * tono[i] + luz * 60) * (1 - hendidura[i] * 0.85);
        //grano de color: piedras grisaceas y algo calidas
        const calido = (hash(x, y, 113) - 0.5) * 6;
        let rr = base + calido * 0.6, gg = base + calido * 0.3, bb = base * 1.04;

        if (sellado[i]) {
          //alquitran: casi negro, liso y con un brillo grasiento; el borde se funde con el asfalto
          const sa = sellado[i];
          const brillo = Math.max(0, fbm(x / (9 * k), y / (4 * k), 139, 2) - 0.55) * 40;
          rr = rr * (1 - sa) + (16 + brillo + luz * 18) * sa;
          gg = gg * (1 - sa) + (16 + brillo + luz * 18) * sa;
          bb = bb * (1 - sa) + (19 + brillo * 1.1 + luz * 18) * sa;
        }
        if (pintura[i]) {
          const p = 0.85 + luz * 0.6;
          rr = rr * 0.25 + 205 * p * 0.75;
          gg = gg * 0.25 + 170 * p * 0.75;
          bb = bb * 0.25 + 72 * p * 0.75;
        }
        if (aceite[i] > 0) {
          const a = aceite[i];
          //oscurece y deja un brillo irisado muy tenue
          //el aceite tapa el grano: mas negro y mas liso, con un brillo irisado casi invisible
          const iris = Math.sin(x * 0.05 + y * 0.09 + fbm(x / 20, y / 20, 131, 2) * 9);
          const liso = 1 - a * 0.5;
          rr = (rr * liso + 30 * (1 - liso)) * (1 - a * 0.7) + Math.max(0, iris) * 5 * a;
          gg = (gg * liso + 30 * (1 - liso)) * (1 - a * 0.7) + Math.max(0, Math.sin(iris * 2)) * 4 * a;
          bb = (bb * liso + 32 * (1 - liso)) * (1 - a * 0.68) + Math.max(0, -iris) * 4 * a;
        }
        const o = i * 4;
        datos[o] = Math.max(0, Math.min(255, rr));
        datos[o + 1] = Math.max(0, Math.min(255, gg));
        datos[o + 2] = Math.max(0, Math.min(255, bb));
        datos[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    //7. marcas de goma: rodadas rectas y algun derrape en curva
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    //la goma tiene los bordes blandos
    ctx.filter = 'blur(' + (1.1 * k).toFixed(2) + 'px)';
    //punto de una curva bezier cubica
    function bezier(p, t) {
      const u = 1 - t;
      return [0, 1].map((c) => u * u * u * p[0][c] + 3 * u * u * t * p[1][c] + 3 * u * t * t * p[2][c] + t * t * t * p[3][c]);
    }
    //la goma se deposita a trozos: tramos cortos con intensidad que sube, baja y se corta
    function goma(puntos, grosor, opacidad) {
      const largo = Math.hypot(puntos[3][0] - puntos[0][0], puntos[3][1] - puntos[0][1]);
      const pasos = Math.max(20, Math.round(largo / (3 * k)));
      const semilla = Math.floor(r() * 1000);
      ctx.lineCap = 'round';
      for (let pasada = 0; pasada < 3; pasada++) {
        const desvio = (r() - 0.5) * grosor * 0.8;
        for (let s2 = 0; s2 < pasos; s2++) {
          const t0 = s2 / pasos, t1 = (s2 + 1) / pasos;
          //entra y sale suave, con cortes donde la rueda agarra
          const entrada = Math.min(1, t0 * 5, (1 - t0) * 3);
          const irregular = ruido(s2 * 0.15, pasada, semilla);
          const a = opacidad * entrada * Math.max(0, irregular - 0.25) * 1.4;
          if (a < 0.02) continue;
          const p0 = bezier(puntos, t0), p1 = bezier(puntos, t1);
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1] + desvio);
          ctx.lineTo(p1[0], p1[1] + desvio);
          ctx.lineWidth = grosor * (0.45 + irregular * 0.5);
          ctx.strokeStyle = 'rgba(8, 8, 9, ' + a.toFixed(3) + ')';
          ctx.stroke();
        }
      }
    }
    const rodadas = Math.max(2, Math.round(ancho / (500 * k)));
    for (let t = 0; t < rodadas; t++) {
      const x0 = r() * ancho, largo = (150 + r() * 350) * k, y0 = alto * (0.3 + r() * 0.5);
      const sep = 26 * k;
      for (const off of [0, sep]) {
        goma([[x0, y0 + off], [x0 + largo * 0.3, y0 + off - 2 * k], [x0 + largo * 0.7, y0 + off + 2 * k], [x0 + largo, y0 + off]], 6 * k, 0.38);
      }
    }
    //derrapes: arcos dobles
    const derrapes = Math.max(1, Math.round(ancho / (700 * k)));
    for (let d = 0; d < derrapes; d++) {
      const x0 = r() * ancho * 0.8, y0 = alto * (0.75 + r() * 0.2), w = (120 + r() * 160) * k;
      for (const off of [0, 22 * k]) {
        goma([[x0, y0 - off], [x0 + w * 0.3, y0 - alto * 0.32 - off], [x0 + w * 0.7, y0 - alto * 0.28 - off], [x0 + w, y0 - alto * 0.05 - off]], 6 * k, 0.3);
      }
    }
    ctx.restore();

    //8. piedrecitas sueltas: con su luz, su sombra y algo de color
    const piedras = Math.round(ancho * alto / (900 * k * k));
    for (let p = 0; p < piedras; p++) {
      //se acumulan mas hacia los bordes de la carretera
      const lado = r();
      const py = lado < 0.4 ? r() * alto * 0.18 : lado < 0.8 ? alto - r() * alto * 0.2 : r() * alto;
      const px = r() * ancho;
      const tam = (0.5 + r() * r() * 1.8) * k;
      //arido suelto: gris oscuro, apenas mas claro que el asfalto, nunca brillante
      const gris = 48 + r() * 38;
      const tinte = (r() - 0.5) * 14;
      //contorno anguloso: grava triturada, no canicas
      const lados = 5 + Math.floor(r() * 3);
      const forma = [];
      for (let v = 0; v < lados; v++) {
        const a = (v / lados) * Math.PI * 2 + (r() - 0.5) * 0.6;
        const rad = tam * (0.65 + r() * 0.45);
        forma.push([Math.cos(a) * rad, Math.sin(a) * rad * (0.65 + r() * 0.2)]);
      }
      const trazar = (dx, dy) => {
        ctx.beginPath();
        forma.forEach(([fx, fy], v) => (v ? ctx.lineTo(fx + dx, fy + dy) : ctx.moveTo(fx + dx, fy + dy)));
        ctx.closePath();
      };
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(r() * Math.PI);
      //sombra pegada abajo a la derecha
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      trazar(tam * 0.35, tam * 0.35);
      ctx.fill();
      //cuerpo: luz arriba a la izquierda, cara en sombra abajo
      const grad = ctx.createLinearGradient(-tam, -tam, tam, tam);
      grad.addColorStop(0, 'rgb(' + Math.round(gris + 26 + tinte) + ',' + Math.round(gris + 24) + ',' + Math.round(gris + 22 - tinte) + ')');
      grad.addColorStop(0.5, 'rgb(' + Math.round(gris + tinte) + ',' + Math.round(gris) + ',' + Math.round(gris - tinte) + ')');
      grad.addColorStop(1, 'rgb(' + Math.round(gris * 0.5) + ',' + Math.round(gris * 0.5) + ',' + Math.round(gris * 0.52) + ')');
      ctx.fillStyle = grad;
      trazar(0, 0);
      ctx.fill();
      ctx.restore();
    }

    //9. oscurecido hacia los bordes, donde se acumula la suciedad
    const sucio = ctx.createLinearGradient(0, 0, 0, alto);
    sucio.addColorStop(0, 'rgba(0, 0, 0, 0.35)');
    sucio.addColorStop(0.18, 'rgba(0, 0, 0, 0)');
    sucio.addColorStop(0.85, 'rgba(0, 0, 0, 0)');
    sucio.addColorStop(1, 'rgba(0, 0, 0, 0.3)');
    ctx.fillStyle = sucio;
    ctx.fillRect(0, 0, ancho, alto);

    if (miTurno !== turno) return;
    lienzo.width = ancho;
    lienzo.height = alto;
    lienzo.getContext('2d').drawImage(borrador, 0, 0);
  }

  //se regenera al cambiar de tamano, esperando a que acabe el redimensionado
  let espera = null;
  let anchoPrevio = 0;
  function regenerar() {
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (lienzo.clientWidth === anchoPrevio) return;
      anchoPrevio = lienzo.clientWidth;
      generar();
    }, 150);
  }

  //se empieza cuando el coche 3d ya ha cargado, para no competir con el
  anchoPrevio = lienzo.clientWidth;
  const coche = document.querySelector('.coche-3d');
  let empezado = false;
  function empezar() {
    if (empezado) return;
    empezado = true;
    generar();
  }
  if (coche && !coche.loaded) {
    coche.addEventListener('load', empezar, { once: true });
    coche.addEventListener('error', empezar, { once: true });
    //por si el modelo no llega nunca
    setTimeout(empezar, 6000);
  } else {
    empezar();
  }
  window.addEventListener('resize', regenerar);
})();

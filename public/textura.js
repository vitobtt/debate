//texturas generadas por codigo, en mosaicos que se repiten sin costuras:
//acero cepillado (cara de la x), hormigon oscuro (muro del fondo) y grano fotografico (toda la escena)
//se publican en window.TEXTURAS y como variables css (--tex-acero, --tex-muro, --tex-grano)
(function () {
  const LADO = 512;

  //valor fijo por punto de la rejilla; la rejilla da la vuelta cada "periodo" para que el mosaico case
  function hash(x, y, s, periodo) {
    x = ((x % periodo) + periodo) % periodo;
    y = ((y % periodo) + periodo) % periodo;
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  //ruido de valor suavizado; frecuencias en celdas por mosaico (enteras para que case)
  function ruido(x, y, celdasX, celdasY, s) {
    const fx = x / LADO * celdasX, fy = y / LADO * celdasY;
    const xi = Math.floor(fx), yi = Math.floor(fy);
    const u = fx - xi, v = fy - yi;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const p = Math.max(celdasX, celdasY);
    const a = hash(xi % celdasX, yi % celdasY, s, p), b = hash((xi + 1) % celdasX, yi % celdasY, s, p);
    const c = hash(xi % celdasX, (yi + 1) % celdasY, s, p), d = hash((xi + 1) % celdasX, (yi + 1) % celdasY, s, p);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  }

  function fbm(x, y, celdasX, celdasY, s, octavas) {
    let total = 0, amp = 0.5, norma = 0;
    for (let i = 0; i < octavas; i++) {
      total += ruido(x, y, celdasX << i, celdasY << i, s + i * 13) * amp;
      norma += amp;
      amp *= 0.5;
    }
    return total / norma;
  }

  function lienzo(lado, pintar) {
    const c = document.createElement('canvas');
    c.width = c.height = lado;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(lado, lado);
    pintar(img.data, lado);
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  //acero cepillado oscuro: vetas largas en horizontal, microrrayas y alguna mancha de uso
  function acero(d, lado) {
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        //muy estirado en x: el cepillado
        const veta = fbm(x, y, 2, 128, 5, 3);
        const fina = hash(x >> 3, y, 7, lado);
        const mancha = fbm(x, y, 4, 4, 9, 3);
        const v = 33 + (veta - 0.5) * 22 + (fina - 0.5) * 7 + (mancha - 0.5) * 10;
        const o = (y * lado + x) * 4;
        d[o] = v;
        d[o + 1] = v + 2;
        d[o + 2] = v + 6;
        d[o + 3] = 255;
      }
    }
  }

  //hormigon oscuro: manchas de humedad grandes, poro y arido fino; poco contraste
  function muro(d, lado) {
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        const humedad = fbm(x, y, 3, 3, 21, 4);
        const arido = fbm(x, y, 64, 64, 31, 2);
        const grano = hash(x, y, 41, lado);
        //poros: puntos oscuros dispersos
        const poro = hash(x, y, 51, lado) > 0.996 ? -10 : 0;
        const v = 29 + (humedad - 0.5) * 12 + (arido - 0.5) * 6 + (grano - 0.5) * 5 + poro;
        const o = (y * lado + x) * 4;
        d[o] = v;
        d[o + 1] = v + 3;
        d[o + 2] = v + 8;
        d[o + 3] = 255;
      }
    }
  }

  //grano fotografico: ruido gris centrado en 128 para mezclar en overlay
  function grano(d, lado) {
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        const v = 128 + (hash(x, y, 61, lado) + hash(x, y, 71, lado) - 1) * 90;
        const o = (y * lado + x) * 4;
        d[o] = d[o + 1] = d[o + 2] = v;
        d[o + 3] = 255;
      }
    }
  }

  const texturas = {
    acero: lienzo(LADO, acero),
    muro: lienzo(LADO, muro),
    grano: lienzo(256, grano)
  };
  window.TEXTURAS = texturas;
  const raiz = document.documentElement.style;
  raiz.setProperty('--tex-acero', 'url(' + texturas.acero + ')');
  raiz.setProperty('--tex-muro', 'url(' + texturas.muro + ')');
  raiz.setProperty('--tex-grano', 'url(' + texturas.grano + ')');
})();

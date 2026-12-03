//scrollytelling ligero, idea de la plantilla web-scrollytelling sin gsap ni lenis:
//barra de progreso ligada al scroll (scrub) y paneles que entran al llegar a ellos
(function () {
  const raiz = document.documentElement;
  //modo estatico: con movimiento reducido todo se ve sin animar
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    raiz.classList.add('estatico');
    return;
  }

  //barra fina arriba: progreso p de 0 a 1 segun lo que queda por bajar
  const barra = document.createElement('div');
  barra.className = 'progreso';
  barra.setAttribute('aria-hidden', 'true');
  document.body.appendChild(barra);
  let pendiente = false;
  function medir() {
    pendiente = false;
    const total = raiz.scrollHeight - raiz.clientHeight;
    const p = total > 0 ? Math.min(1, Math.max(0, window.scrollY / total)) : 0;
    barra.style.transform = 'scaleX(' + p.toFixed(4) + ')';
  }
  //un calculo por fotograma como mucho
  window.addEventListener('scroll', () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(medir);
  }, { passive: true });
  window.addEventListener('resize', medir);
  medir();

  //paneles que entran al aparecer; los que ya se ven al cargar no se esconden
  const paneles = document.querySelectorAll('.cabecera, .zona, .credito');
  const observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('visible');
      observador.unobserve(e.target);
    }
  }, { threshold: 0.12 });
  for (const panel of paneles) {
    if (panel.getBoundingClientRect().top < window.innerHeight) continue;
    panel.classList.add('revelar');
    observador.observe(panel);
  }
})();

// A small meadow drawn in characters, in the style the game will use:
// dense green strokes that lean with the wind, with a few bright seed heads.
// Draws into every <canvas data-meadow>. Still when the reader prefers less motion.
(() => {
  const STROKES = ['|', '/', '\\', "'", ',', '.', '`'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // Cheap repeatable noise so the field looks the same on every visit.
  function hash(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function start(canvas) {
    const ctx = canvas.getContext('2d');
    const cell = Number(canvas.dataset.cell || 11);
    let w = 0, h = 0, cols = 0, rows = 0, dpr = 1, visible = true, last = 0;

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / (cell * 0.62)); rows = Math.ceil(h / cell);
      ctx.font = `${cell}px ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace`;
      ctx.textBaseline = 'top';
      draw(last);
    }

    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      const cw = cell * 0.62;
      for (let y = 0; y < rows; y++) {
        const depth = y / rows; // nearer rows are brighter and denser
        for (let x = 0; x < cols; x++) {
          const r = hash(x, y);
          if (r > 0.55 + depth * 0.43) continue;
          // The wind is a slow wave that rolls across the field.
          const gust = Math.sin(x * 0.09 - t * 0.0011 + y * 0.05) + Math.sin(x * 0.023 - t * 0.0006);
          let ch;
          if (r < 0.012) ch = '*';
          else if (gust > 0.9) ch = '/';
          else if (gust < -1.1) ch = '\\';
          else ch = STROKES[Math.floor(r * 97) % STROKES.length];
          if (ch === '*') ctx.fillStyle = `rgba(236, 240, 214, ${0.5 + depth * 0.4})`;
          else {
            const g = 110 + Math.floor((hash(y, x) * 0.6 + depth * 0.7) * 120);
            ctx.fillStyle = `rgba(${Math.floor(g * 0.35)}, ${g}, ${Math.floor(g * 0.45)}, ${0.5 + depth * 0.45})`;
          }
          ctx.fillText(ch, x * cw, y * cell);
        }
      }
    }

    function frame(t) {
      if (visible && !reduce.matches && t - last > 80) { last = t; draw(t); }
      requestAnimationFrame(frame);
    }

    new ResizeObserver(size).observe(canvas);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
    document.addEventListener('visibilitychange', () => { visible = !document.hidden; });
    size();
    requestAnimationFrame(frame);
  }

  document.querySelectorAll('canvas[data-meadow]').forEach(start);
})();

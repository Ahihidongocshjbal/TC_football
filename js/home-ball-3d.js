(() => {
  const canvas = document.getElementById("homeBallCanvas");
  if (!canvas || !window.THREE) return;

  const PHI = (1 + Math.sqrt(5)) / 2;
  const icoVertices = [
    [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
    [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
    [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]
  ].map(([x, y, z]) => {
    const len = Math.sqrt(x * x + y * y + z * z);
    return [x / len, y / len, z / len];
  });

  const icoFaces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
  ];

  function toUV([x, y, z]) {
    const u = 0.5 + Math.atan2(z, x) / (2 * Math.PI);
    const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI;
    return [u, v];
  }

  // Trisection point on the sphere, near `p` along the geodesic toward `q`
  // (standard construction of a truncated icosahedron: cut 1/3 off each edge end).
  function pointNear(p, q) {
    return normalize(add(scale(p, 2 / 3), scale(q, 1 / 3)));
  }

  function facesContaining(vi) {
    return icoFaces.filter(f => f.includes(vi));
  }

  // The 5 neighbors of an icosahedron vertex, in true cyclic (face-adjacency) order —
  // required so the pentagon's edges actually line up with the surrounding hexagons.
  function cyclicNeighbors(vi) {
    const adj = {};
    facesContaining(vi).forEach(f => {
      const [x, y] = f.filter(n => n !== vi);
      (adj[x] = adj[x] || []).push(y);
      (adj[y] = adj[y] || []).push(x);
    });
    const start = Number(Object.keys(adj)[0]);
    const order = [start];
    let prev = null, cur = start;
    for (let i = 0; i < 4; i++) {
      const next = adj[cur].find(n => n !== prev);
      order.push(next);
      prev = cur;
      cur = next;
    }
    return order;
  }

  function toPanelUV(pts3d) {
    const centerU = toUV(normalize(pts3d.reduce((s, p) => add(s, p), [0, 0, 0])))[0];
    return pts3d.map(toUV).map(([u, v]) => {
      const du = u - centerU;
      if (du > 0.5) u -= 1;
      if (du < -0.5) u += 1;
      return [u, v];
    });
  }

  function drawPanel(ctx, W, H, uvPoints, fillStyle, strokeStyle, lineWidth) {
    [-1, 0, 1].forEach(shift => {
      ctx.beginPath();
      uvPoints.forEach(([u, v], i) => {
        const x = (u + shift) * W;
        const y = v * H;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      if (fillStyle) {
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    });
  }

  function buildBallTexture() {
    const W = 1024, H = 512;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#f3f3f0";
    ctx.fillRect(0, 0, W, H);

    const seamColor = "#3a3a38";
    const seamWidth = W * 0.0035;

    // 20 hexagons: each icosahedron triangular face, corners cut by its edge trisection points.
    icoFaces.forEach(([ai, bi, ci]) => {
      const a = icoVertices[ai], b = icoVertices[bi], c2 = icoVertices[ci];
      const pts3d = [
        pointNear(a, b), pointNear(b, a),
        pointNear(b, c2), pointNear(c2, b),
        pointNear(c2, a), pointNear(a, c2)
      ];
      drawPanel(ctx, W, H, toPanelUV(pts3d), "#f3f3f0", seamColor, seamWidth);
    });

    // 12 pentagons: each icosahedron vertex, using the trisection point nearest it
    // on every edge to its 5 neighbors, in true cyclic order.
    icoVertices.forEach((v, vi) => {
      const order = cyclicNeighbors(vi);
      const pts3d = order.map(ni => pointNear(v, icoVertices[ni]));
      drawPanel(ctx, W, H, toPanelUV(pts3d), "#101410", seamColor, seamWidth);
    });

    return c;
  }

  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function normalize(a) {
    const len = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
    return [a[0] / len, a[1] / len, a[2] / len];
  }

  const homeView = document.getElementById("homeView");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance"
  });

  // The ball is decorative. Cap GPU work instead of rendering a huge
  // 2x/3x device-pixel canvas at the monitor's full refresh rate.
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 10);
  camera.position.z = 4.6;

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(-2.5, 2, 2.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x72d900, 0.4);
  rim.position.set(2, -1, -2);
  scene.add(rim);

  // Smaller texture and capped anisotropy are visually sufficient for a
  // background decoration and substantially reduce GPU texture bandwidth.
  const texture = new THREE.CanvasTexture(buildBallTexture());
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

  const geometry = new THREE.SphereGeometry(1, 40, 28);
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.55,
    metalness: 0.05
  });
  const sphere = new THREE.Mesh(geometry, material);
  sphere.rotation.z = 0.35;
  scene.add(sphere);

  let lastSize = 0;
  function resize() {
    if (!canvas.isConnected) return;
    const size = Math.max(canvas.clientWidth, canvas.clientHeight, 1);
    if (size === lastSize) return;
    lastSize = size;
    renderer.setSize(size, size, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    if (!running && isActive()) renderer.render(scene, camera);
  }

  let active = !homeView || !homeView.hidden;
  let running = false;
  let frameId = 0;
  let lastFrameTime = 0;
  const targetFrameMs = 1000 / 30;

  function isActive() {
    return active && !document.hidden;
  }

  function stopAnimation() {
    running = false;
    lastFrameTime = 0;
    if (frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
  }

  function animate(now) {
    if (!running || !isActive()) {
      stopAnimation();
      return;
    }

    // Keep a single RAF alive but render only 30 frames per second.
    if (now - lastFrameTime >= targetFrameMs) {
      const dt = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.1) : 1 / 30;
      lastFrameTime = now;
      sphere.rotation.y += dt * 0.35;
      renderer.render(scene, camera);
    }

    frameId = requestAnimationFrame(animate);
  }

  function startAnimation() {
    if (running || !isActive()) return;
    resize();
    running = true;
    lastFrameTime = 0;
    frameId = requestAnimationFrame(animate);
  }

  // main.js hides/shows #homeView when navigating between homepage tabs.
  // Observe that state so the GPU does no work while another tab is open.
  if (homeView) {
    const viewObserver = new MutationObserver(() => {
      active = !homeView.hidden;
      if (active) startAnimation();
      else stopAnimation();
    });
    viewObserver.observe(homeView, { attributes: true, attributeFilter: ["hidden"] });
  }

  document.addEventListener("visibilitychange", () => {
    if (isActive()) startAnimation();
    else stopAnimation();
  });

  window.addEventListener("resize", resize, { passive: true });
  if (typeof ResizeObserver !== "undefined") {
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
  }

  window.addEventListener("pagehide", stopAnimation);
  window.addEventListener("pageshow", () => {
    if (isActive()) startAnimation();
  });

  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    stopAnimation();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    if (isActive()) startAnimation();
  });

  // Render one initial frame, then animate only while the homepage is visible.
  resize();
  if (isActive()) startAnimation();
})();

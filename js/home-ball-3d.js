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

  function buildGreenRingTexture() {
    const W = 1024, H = 96;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#9bbd43");
    g.addColorStop(0.2, "#789f20");
    g.addColorStop(0.5, "#5f8214");
    g.addColorStop(0.8, "#4d6d10");
    g.addColorStop(1, "#789a2a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // soft glossy highlight
    const gloss = ctx.createLinearGradient(0, 0, 0, H);
    gloss.addColorStop(0, "rgba(255,255,255,0.24)");
    gloss.addColorStop(0.22, "rgba(255,255,255,0.035)");
    gloss.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, W, H * 0.55);

    // subtle football seam / panel hints repeated along the ring
    ctx.strokeStyle = "rgba(220,238,185,0.34)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let x = 48; x < W + 96; x += 160) {
      ctx.beginPath();
      ctx.moveTo(x, 14);
      ctx.lineTo(x + 26, 30);
      ctx.lineTo(x + 22, 50);
      ctx.lineTo(x - 8, 62);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + 26, 30);
      ctx.lineTo(x + 56, 26);
      ctx.lineTo(x + 66, 42);
      ctx.stroke();
    }

    return c;
  }

  function buildBlueRingTexture() {
    const W = 1024, H = 96;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#397eae");
    g.addColorStop(0.18, "#236b9f");
    g.addColorStop(0.55, "#15518a");
    g.addColorStop(1, "#103b68");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const gloss = ctx.createLinearGradient(0, 0, 0, H);
    gloss.addColorStop(0, "rgba(255,255,255,0.18)");
    gloss.addColorStop(0.2, "rgba(255,255,255,0.03)");
    gloss.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, W, H * 0.48);

    // white streak accents inspired by the logo.
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(220,238,255,0.48)";
    [
      [120, 74, 210, 62, 286, 54],
      [126, 82, 214, 72, 282, 66],
      [132, 89, 216, 81, 276, 78]
    ].forEach(([x1, y1, x2, y2, x3, y3]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(x2, y2, x3, y3);
      ctx.stroke();
    });

    return c;
  }

  const homeView = document.getElementById("homeView");
  const isMobile = window.matchMedia("(max-width: 900px)").matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance"
  });

  // Decorative scene: keep the GPU cost capped.
  const pixelRatio = Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.25);
  renderer.setPixelRatio(pixelRatio);
  if ("outputColorSpace" in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 12);
  camera.position.z = 5.7;

  scene.add(new THREE.AmbientLight(0xffffff, 0.58));

  const key = new THREE.DirectionalLight(0xffffff, 1.12);
  key.position.set(-2.6, 2.2, 2.4);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x8fd200, 0.26);
  fill.position.set(2.2, -1.4, 1.5);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0x53beff, 0.26);
  rim.position.set(1.6, 0.5, 2.8);
  scene.add(rim);

  const sphereTexture = new THREE.CanvasTexture(buildBallTexture());
  if ("colorSpace" in sphereTexture && THREE.SRGBColorSpace) sphereTexture.colorSpace = THREE.SRGBColorSpace;
  sphereTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

  const greenRingTexture = new THREE.CanvasTexture(buildGreenRingTexture());
  if ("colorSpace" in greenRingTexture && THREE.SRGBColorSpace) greenRingTexture.colorSpace = THREE.SRGBColorSpace;
  greenRingTexture.wrapS = THREE.RepeatWrapping;
  greenRingTexture.wrapT = THREE.ClampToEdgeWrapping;
  greenRingTexture.repeat.set(1, 1);
  greenRingTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 2);
  greenRingTexture.needsUpdate = true;

  const blueRingTexture = new THREE.CanvasTexture(buildBlueRingTexture());
  if ("colorSpace" in blueRingTexture && THREE.SRGBColorSpace) blueRingTexture.colorSpace = THREE.SRGBColorSpace;
  blueRingTexture.wrapS = THREE.RepeatWrapping;
  blueRingTexture.wrapT = THREE.ClampToEdgeWrapping;
  blueRingTexture.repeat.set(1, 1);
  blueRingTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 2);
  blueRingTexture.needsUpdate = true;

  const root = new THREE.Group();
  root.rotation.z = 0.0;
  scene.add(root);

  const ballGeometry = new THREE.SphereGeometry(1, 40, 28);
  const ballMaterial = new THREE.MeshStandardMaterial({
    map: sphereTexture,
    roughness: 0.56,
    metalness: 0.04
  });
  const sphere = new THREE.Mesh(ballGeometry, ballMaterial);
  sphere.scale.setScalar(0.38);
  sphere.rotation.z = 0.35;
  root.add(sphere);

  // Build a closed, variable-width ribbon around an elliptical orbit.
  // Unlike TorusGeometry, this produces a flat aerodynamic band with tapered sections.
  function createRibbonGeometry(radiusX, radiusY, segments, widthAt, thickness) {
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const cx = radiusX * Math.cos(t);
      const cy = radiusY * Math.sin(t);

      // Unit normal in the orbit plane, perpendicular to the ellipse tangent.
      const tx = -radiusX * Math.sin(t);
      const ty = radiusY * Math.cos(t);
      const tangentLength = Math.hypot(tx, ty) || 1;
      const nx = ty / tangentLength;
      const ny = -tx / tangentLength;

      const halfWidth = Math.max(0.018, widthAt(t) * 0.5);
      const outerX = cx + nx * halfWidth;
      const outerY = cy + ny * halfWidth;
      const innerX = cx - nx * halfWidth;
      const innerY = cy - ny * halfWidth;
      const zTop = thickness * 0.5;
      const zBottom = -thickness * 0.5;
      const u = i / segments;

      // outer-top, inner-top, outer-bottom, inner-bottom
      positions.push(
        outerX, outerY, zTop,
        innerX, innerY, zTop,
        outerX, outerY, zBottom,
        innerX, innerY, zBottom
      );
      uvs.push(
        u, 0,
        u, 1,
        u, 0,
        u, 1
      );
    }

    for (let i = 0; i < segments; i++) {
      const a = i * 4;
      const b = (i + 1) * 4;

      // Top surface
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      // Bottom surface
      indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
      // Outer edge
      indices.push(a, a + 2, b, b, a + 2, b + 2);
      // Inner edge
      indices.push(a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  // Two crossed orbital ribbons.
  // Their geometry and orbital planes remain fixed in the logo silhouette.
  // Only the UV textures scroll along each ribbon path in the animation loop,
  // so the surface details travel around the bands without rotating the bands.

  // GREEN: the slim, almost-horizontal orbital ribbon from the logo.
  const greenOrbit = new THREE.Group();
  root.add(greenOrbit);

  const greenTilt = new THREE.Group();
  greenTilt.rotation.set(0.28, 0.02, 0.10);
  greenOrbit.add(greenTilt);

  const greenGeometry = createRibbonGeometry(
    1.46,
    0.67,
    192,
    // Slightly tapered at the top and bottom; fuller at the left/right ends.
    t => 0.095 + 0.085 * Math.pow(Math.abs(Math.cos(t)), 1.15),
    0.038
  );

  const greenMaterial = new THREE.MeshStandardMaterial({
    map: greenRingTexture,
    emissive: 0xffffff,
    emissiveMap: greenRingTexture,
    emissiveIntensity: 0.16,
    roughness: 0.38,
    metalness: 0.10,
    side: THREE.DoubleSide
  });

  const greenRibbon = new THREE.Mesh(greenGeometry, greenMaterial);
  greenTilt.add(greenRibbon);

  // BLUE: the broad diagonal swoosh from the logo.
  // Its long axis runs bottom-left to top-right. The ribbon is broad at those
  // two ends and tapers to narrow tips at the upper-left/lower-right.
  const blueOrbit = new THREE.Group();
  root.add(blueOrbit);

  const blueTilt = new THREE.Group();
  // Keep the orbital plane visible to the camera (not edge-on), then angle
  // its long axis diagonally across the green horizontal orbit.
  blueTilt.rotation.set(0.30, 0.0, -0.72);
  blueOrbit.add(blueTilt);

  const blueGeometry = createRibbonGeometry(
    0.90,
    1.52,
    192,
    // Match the logo's balanced swoosh: both opposite lobes have the same
    // maximum width, while the two diagonal transition points taper equally.
    // This keeps the ribbon's visual mass centered on the football.
    t => 0.045 + 0.300 * Math.pow(Math.abs(Math.sin(t)), 1.05),
    0.040
  );

  const blueMaterial = new THREE.MeshStandardMaterial({
    map: blueRingTexture,
    emissive: 0xffffff,
    emissiveMap: blueRingTexture,
    emissiveIntensity: 0.18,
    roughness: 0.32,
    metalness: 0.14,
    side: THREE.DoubleSide
  });

  const blueRibbon = new THREE.Mesh(blueGeometry, blueMaterial);
  blueTilt.add(blueRibbon);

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

    if (now - lastFrameTime >= targetFrameMs) {
      const dt = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.1) : 1 / 30;
      lastFrameTime = now;

      // Keep the original homepage ball speed/direction.
      sphere.rotation.y += dt * 0.35;

      // IMPORTANT: the ribbon meshes and their orbital planes stay FIXED.
      // Only scroll the UV textures along the ribbon path (U axis).
      // Since U follows the closed curve, the seams/highlights travel around
      // the orbit instead of rotating or bobbing the entire ribbon.
      greenRingTexture.offset.x = (greenRingTexture.offset.x - dt * 0.035 + 1) % 1;
      blueRingTexture.offset.x = (blueRingTexture.offset.x - dt * 0.040 + 1) % 1;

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

  resize();
  if (isActive()) startAnimation();
})();
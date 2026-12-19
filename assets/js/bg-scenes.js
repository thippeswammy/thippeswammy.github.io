/* Domain-themed 3D point-cloud & wireframe background scenes for Robotics, AV, CV & AI.
   Each scene produces exactly `count` 3D points plus structural wireframe `edges` ([i, j, hue])
   so fx.js can smoothly morph between any two scenes with zero GC churn. */
(function (global) {
  'use strict';

  var SCENES = [
    { id: 'highway', label: 'Highway & LiDAR', desc: 'Autonomous driving lanes, signposts & ego vehicle' },
    { id: 'robot',   label: 'AMR Robot Scan',  desc: 'Mobile robot chassis with 360° LiDAR rings' },
    { id: 'neural',  label: 'AI Neural Net',   desc: 'Multi-layer 3D deep learning network graph' },
    { id: 'slam',    label: '3D SLAM Map',     desc: 'Loop-closure trajectory & 3D landmark map' },
    { id: 'vision',  label: 'Vision Frustum',  desc: 'Camera frustum & 3D object detection boxes' }
  ];

  // Deterministic pseudo-random helper so resize rebuilds stay stable
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function addBox(pts, edges, cx, cy, cz, sx, sy, sz, hue, limit) {
    if (pts.length + 8 > limit) return;
    var base = pts.length;
    var hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    var corners = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy,  hz], [hx, -hy,  hz], [hx, hy,  hz], [-hx, hy,  hz]
    ];
    for (var i = 0; i < 8; i++) {
      pts.push({ x: cx + corners[i][0], y: cy + corners[i][1], z: cz + corners[i][2], hue: hue, tag: 'box' });
    }
    var boxEdges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    for (var e = 0; e < boxEdges.length; e++) {
      edges.push([base + boxEdges[e][0], base + boxEdges[e][1], hue]);
    }
  }

  /* 0: Autonomous Highway & LiDAR Corridor */
  function buildHighway(count) {
    var rand = mulberry32(101);
    var pts = [], edges = [];
    var groundY = 260;

    // 4 perspective lane lines along Z (-1200 .. +1200)
    var laneXs = [-560, -190, 190, 560];
    var steps = Math.max(10, Math.min(22, Math.floor(count * 0.42 / laneXs.length)));
    for (var l = 0; l < laneXs.length; l++) {
      var prev = -1;
      var isEdgeLane = (l === 0 || l === 3);
      for (var s = 0; s < steps && pts.length < count - 40; s++) {
        var z = -1150 + (s / (steps - 1)) * 2300;
        var idx = pts.length;
        pts.push({ x: laneXs[l], y: groundY, z: z, hue: isEdgeLane ? 0 : 1, tag: 'road' });
        if (prev >= 0 && (isEdgeLane || s % 2 === 1)) {
          edges.push([prev, idx, isEdgeLane ? 0 : 1]);
        }
        prev = idx;
      }
    }

    // Center dashed line
    var cSteps = Math.max(8, Math.min(16, Math.floor(count * 0.08)));
    for (var c = 0; c < cSteps && pts.length < count - 32; c++) {
      var cz = -1050 + (c / (cSteps - 1)) * 2100;
      var i0 = pts.length;
      pts.push({ x: 0, y: groundY, z: cz, hue: 1, tag: 'road' });
      if (c % 2 === 1) edges.push([i0 - 1, i0, 1]);
    }

    // 3D traffic / ego vehicle cuboids on the highway
    addBox(pts, edges, -100, groundY - 58, -160, 150, 96, 290, 1, count - 20);
    addBox(pts, edges,  280, groundY - 64,  380, 165, 110, 320, 0, count - 12);

    // Roadside signposts & overhead gantry poles
    var signZs = [-700, 0, 700];
    for (var g = 0; g < signZs.length && pts.length + 4 <= count; g++) {
      var sz = signZs[g];
      var sx = g % 2 === 0 ? -680 : 680;
      var b = pts.length;
      pts.push({ x: sx, y: groundY, z: sz, hue: 0, tag: 'sign' });
      pts.push({ x: sx, y: groundY - 240, z: sz, hue: 1, tag: 'sign' });
      pts.push({ x: sx + (sx < 0 ? 110 : -110), y: groundY - 240, z: sz, hue: 1, tag: 'sign' });
      pts.push({ x: sx + (sx < 0 ? 110 : -110), y: groundY - 170, z: sz, hue: 1, tag: 'sign' });
      edges.push([b, b + 1, 0], [b + 1, b + 2, 1], [b + 2, b + 3, 1], [b + 3, b + 1, 1]);
    }

    // Fill remaining points as ambient LiDAR ground/horizon returns
    while (pts.length < count) {
      var side = rand() < 0.5 ? -1 : 1;
      pts.push({
        x: side * (620 + rand() * 680),
        y: groundY - rand() * 480,
        z: (rand() - 0.5) * 2300,
        hue: rand() < 0.25 ? 1 : 0,
        tag: 'ambient'
      });
    }
    return { id: 'highway', pts: pts, edges: edges };
  }

  /* 1: Autonomous Mobile Robot (AMR) + 360° LiDAR Scan */
  function buildRobot(count) {
    var rand = mulberry32(202);
    var pts = [], edges = [];
    var floorY = 230;

    // Robot main chassis + top LiDAR sensor mast
    addBox(pts, edges, 0, floorY - 75, 0, 260, 110, 340, 1, count - 30);
    addBox(pts, edges, 0, floorY - 165, -20, 110, 70, 110, 1, count - 22);

    // 4 wheel blocks
    var wheels = [[-145, -110], [145, -110], [-145, 110], [145, 110]];
    for (var w = 0; w < wheels.length; w++) {
      addBox(pts, edges, wheels[w][0], floorY - 35, wheels[w][1], 44, 70, 88, 0, count - 14);
    }

    // Concentric 360° LiDAR scan rings on the floor plane
    var rings = [
      { r: 340, n: Math.min(28, Math.floor(count * 0.13)), hue: 1 },
      { r: 620, n: Math.min(36, Math.floor(count * 0.16)), hue: 0 },
      { r: 920, n: Math.min(44, Math.floor(count * 0.18)), hue: 0 }
    ];
    for (var ri = 0; ri < rings.length; ri++) {
      var ring = rings[ri];
      var start = pts.length;
      var actual = Math.min(ring.n, count - pts.length - 12);
      if (actual < 6) break;
      for (var k = 0; k < actual; k++) {
        var ang = (k / actual) * Math.PI * 2;
        pts.push({
          x: Math.cos(ang) * ring.r,
          y: floorY,
          z: Math.sin(ang) * ring.r,
          hue: ring.hue,
          tag: 'lidar'
        });
        if (k > 0) edges.push([start + k - 1, start + k, ring.hue]);
      }
      edges.push([start + actual - 1, start, ring.hue]);
      // Radial LiDAR laser spokes from turret top to outer rings
      if (ri === 1 && pts.length > 8) {
        for (var sp = 0; sp < actual; sp += Math.max(3, Math.floor(actual / 6))) {
          edges.push([8, start + sp, 1]);
        }
      }
    }

    // Surrounding warehouse obstacle pillars
    var pillars = [[-680, -480], [720, -420], [-620, 560], [660, 520]];
    for (var pi = 0; pi < pillars.length; pi++) {
      addBox(pts, edges, pillars[pi][0], floorY - 140, pillars[pi][1], 110, 280, 110, 0, count);
    }

    while (pts.length < count) {
      var a = rand() * Math.PI * 2;
      var r = 240 + rand() * 880;
      pts.push({
        x: Math.cos(a) * r,
        y: floorY - rand() * 340,
        z: Math.sin(a) * r,
        hue: rand() < 0.3 ? 1 : 0,
        tag: 'ambient'
      });
    }
    return { id: 'robot', pts: pts, edges: edges };
  }

  /* 2: AI Deep Neural Network Graph */
  function buildNeural(count) {
    var rand = mulberry32(303);
    var pts = [], edges = [];
    var layerSpecs = [
      { x: -760, rows: 4, cols: 4, hue: 0 },
      { x: -380, rows: 5, cols: 4, hue: 1 },
      { x:    0, rows: 5, cols: 5, hue: 1 },
      { x:  380, rows: 4, cols: 4, hue: 0 },
      { x:  760, rows: 3, cols: 3, hue: 1 }
    ];
    var layers = [];
    for (var li = 0; li < layerSpecs.length; li++) {
      var sp = layerSpecs[li];
      var nodes = [];
      var stepY = 145, stepZ = 165;
      for (var r = 0; r < sp.rows; r++) {
        for (var c = 0; c < sp.cols; c++) {
          if (pts.length >= count) break;
          var idx = pts.length;
          pts.push({
            x: sp.x + (rand() - 0.5) * 30,
            y: (r - (sp.rows - 1) * 0.5) * stepY,
            z: (c - (sp.cols - 1) * 0.5) * stepZ,
            hue: sp.hue,
            tag: 'layer',
            layerIdx: li
          });
          nodes.push(idx);
        }
      }
      layers.push(nodes);
    }

    // Structured sparse synaptic connections between consecutive layers
    for (var l = 0; l < layers.length - 1; l++) {
      var A = layers[l], B = layers[l + 1];
      for (var i = 0; i < A.length; i++) {
        for (var k = 0; k < 2; k++) {
          var target = B[(i * 3 + k * 5 + l) % B.length];
          edges.push([A[i], target, (i + k) % 3 === 0 ? 1 : 0]);
        }
      }
    }

    // Remaining points as subtle feature embeddings orbiting the network
    while (pts.length < count) {
      pts.push({
        x: (rand() - 0.5) * 1900,
        y: (rand() - 0.5) * 900,
        z: (rand() - 0.5) * 1200,
        hue: rand() < 0.35 ? 1 : 0,
        tag: 'ambient'
      });
    }
    return { id: 'neural', pts: pts, edges: edges };
  }

  /* 3: 3D SLAM Loop-Closure Trajectory & Landmark Map */
  function buildSlam(count) {
    var rand = mulberry32(404);
    var pts = [], edges = [];
    var loopN = Math.max(36, Math.min(72, Math.floor(count * 0.34)));

    // 3D figure-8 / campus SLAM trajectory loop
    for (var i = 0; i < loopN && pts.length < count; i++) {
      var t = (i / loopN) * Math.PI * 2;
      var x = Math.sin(t) * 760;
      var z = Math.sin(t * 2) * 520;
      var y = 60 + Math.cos(t * 3) * 110;
      var idx = pts.length;
      pts.push({ x: x, y: y, z: z, hue: 1, tag: 'traj' });
      if (i > 0) edges.push([idx - 1, idx, 1]);
    }
    if (loopN > 2) edges.push([loopN - 1, 0, 1]); // loop closure edge!

    // Loop-closure cross-links at intersection
    var mid = Math.floor(loopN / 2);
    if (mid > 2) {
      edges.push([0, mid, 1]);
      edges.push([1, mid - 1, 1]);
    }

    // Sparse 3D feature landmarks anchored near keyframes
    while (pts.length < count) {
      var kf = Math.floor(rand() * loopN);
      var base = pts[kf];
      var lx = base.x + (rand() - 0.5) * 580;
      var ly = base.y + (rand() - 0.5) * 420;
      var lz = base.z + (rand() - 0.5) * 580;
      var lIdx = pts.length;
      pts.push({ x: lx, y: ly, z: lz, hue: rand() < 0.2 ? 1 : 0, tag: 'landmark' });
      if (rand() < 0.22) edges.push([kf, lIdx, 0]);
    }
    return { id: 'slam', pts: pts, edges: edges };
  }

  /* 4: Computer Vision Camera Frustum & 3D Detection Boxes */
  function buildVision(count) {
    var rand = mulberry32(505);
    var pts = [], edges = [];

    // Camera optical center + 3D viewing frustum pyramid
    var camZ = -760;
    var nearZ = -340, farZ = 680;
    var camIdx = pts.length;
    pts.push({ x: 0, y: -40, z: camZ, hue: 1, tag: 'cam' });

    var nearCorners = [[-220, -170], [220, -170], [220, 130], [-220, 130]];
    var farCorners  = [[-680, -420], [680, -420], [680, 320], [-680, 320]];
    var nBase = pts.length;
    for (var i = 0; i < 4; i++) {
      pts.push({ x: nearCorners[i][0], y: nearCorners[i][1], z: nearZ, hue: 1, tag: 'frustum' });
    }
    var fBase = pts.length;
    for (var j = 0; j < 4; j++) {
      pts.push({ x: farCorners[j][0], y: farCorners[j][1], z: farZ, hue: 0, tag: 'frustum' });
    }
    for (var k = 0; k < 4; k++) {
      var kn = (k + 1) % 4;
      edges.push([camIdx, nBase + k, 1]);
      edges.push([nBase + k, fBase + k, 0]);
      edges.push([nBase + k, nBase + kn, 1]);
      edges.push([fBase + k, fBase + kn, 0]);
    }

    // 3D Object Detection Bounding Boxes inside the camera frustum
    addBox(pts, edges, -210, 120,  120, 190, 140, 310, 1, count - 20); // Vehicle
    addBox(pts, edges,  230,  90,  290, 150, 210, 150, 1, count - 12); // Cyclist / Pedestrian
    addBox(pts, edges,   10, -110, 440, 140, 140,  40, 0, count - 4);  // Traffic Sign

    // Feature keypoints scattered across the viewing volume
    while (pts.length < count) {
      var depth = rand();
      var z = nearZ + depth * (farZ - nearZ + 260);
      var spreadX = 260 + depth * 640;
      var spreadY = 200 + depth * 360;
      pts.push({
        x: (rand() - 0.5) * 2 * spreadX,
        y: (rand() - 0.5) * 2 * spreadY,
        z: z,
        hue: rand() < 0.3 ? 1 : 0,
        tag: 'keypoint'
      });
    }
    return { id: 'vision', pts: pts, edges: edges };
  }

  var BUILDERS = {
    highway: buildHighway,
    robot: buildRobot,
    neural: buildNeural,
    slam: buildSlam,
    vision: buildVision
  };

  function buildAll(count) {
    var out = {};
    for (var i = 0; i < SCENES.length; i++) {
      var id = SCENES[i].id;
      out[id] = BUILDERS[id](count);
    }
    return out;
  }

  global.PortfolioBgScenes = {
    SCENES: SCENES,
    buildAll: buildAll
  };
})(window);

// TESTING  
// 
//Planar embedding -> refined canonical order -> regular edge labeling ----------
//
// Everything here works on a ROTATION SYSTEM: Map<vertexId, neighborId[]>, where each
// list is the circular order of that vertex's neighbors (the planar embedding).
//
// Pipeline (Lecture 9, Kindermann "Visualization of Graphs", Parts IV-V):
//   1. rotationFromCoordinates  - polar ordering: sort neighbors by angle (if no XML rotation)
//   2. traceFaces               - walk the faces of the embedding
//   3. detectPoles / normalize  - find v_N, v_E, v_S, v_W and fix the orientation
//   4. checkPTP (From PTP.js)    - properly triangulated planar graph? (Euler, faces, separating triangles)
//   5. refinedCanonicalOrder    - v1 = v_S, v2 = v_W, ..., vn = v_N   (slide 16)
//   6. colorEdges               - left/right/base edges -> red/blue    (slide 18)
//   7. validateREL              - independent check of the REL definition (slide 14)
//
// Orientation convention used internally ("normalized"):
//   lists are CLOCKWISE in a picture where v_N is on top, v_E right, v_S bottom, v_W left.
//   In that orientation the outer face reads N -> E -> S -> W, and at every inner vertex the
//   clockwise order of edges is: red in, blue out, red out, blue in.
// Input may be clockwise in screen space (y down, as the editor exports) or in math space
// (y up); normalizeOrientation() detects which one from the poles and flips if needed.

(function (root) {
  'use strict';

  const SIDES = ['north', 'east', 'south', 'west'];
  const loadErrors = {};

  // Load a class from a file next to REL.js: require() in Node, a <script> tag in the browser.
  function loadSibling(file, globalName) {
    if (typeof require === 'function') return require('./' + file);
    if (root[globalName] || !root.document) return root[globalName];
    const currentScript = root.document.currentScript;
    if (!currentScript || !currentScript.src) {
      loadErrors[globalName] = `Could not determine REL.js URL to load ${file}.`;
      return null;
    }
    const script = root.document.createElement('script');
    script.src = new root.URL(file, currentScript.src).href;
    script.onerror = () => { loadErrors[globalName] = `Could not load ${file} from ${script.src}.`; };
    (root.document.head || root.document.documentElement).appendChild(script);
    return null;
  }

  // The class itself, or null if the browser has not finished loading the file yet.
  function sibling(loadedClass, globalName) {
    const found = loadedClass || (root && root[globalName]);
    return typeof found === 'function' ? found : null;
  }

  const PTP = loadSibling('PTP.js', 'PTP');
  const RCO = loadSibling('RCO.js', 'RefinedCanonicalOrder');

  // ---------- small helpers ----------

  function pairKey(a, b) {
    const [p, q] = [String(a), String(b)].sort();
    return `${p}\u0000${q}`;
  }

  function dartKey(a, b) {
    return `${String(a)}\u0000${String(b)}`;
  }

  function label(id) {
    return `'${id}'`;
  }

  // Position of every neighbor inside its vertex's circular list, for O(1) "next".
  function indexRotation(rotation) {
    const index = new Map();
    for (const [v, list] of rotation) {
      const positions = new Map();
      list.forEach((u, i) => positions.set(u, i));
      index.set(v, positions);
    }
    return index;
  }

  // Neighbor that comes right after u in v's circular order.
  function nextAround(rotation, index, v, u) {
    const list = rotation.get(v);
    return list[(index.get(v).get(u) + 1) % list.length];
  }

  function reverseRotation(rotation) {
    return new Map([...rotation].map(([v, list]) => [v, [...list].reverse()]));
  }

  // // Count edges by summing the degrees and dividing by 2. The rotation system must be consistent (every edge appears in both endpoints' lists).
  // function countEdges(rotation) {
  //   let degreeSum = 0;
  //   for (const list of rotation.values()) degreeSum += list.length;
  //   return degreeSum / 2;
  // }

  // ---------- 1. polar ordering ----------

  // Sort each neighbor list by the angle of the edge, measured with atan2.
  // Ascending atan2 in screen coordinates (y down) is clockwise on screen, which is the
  // same order Graph.toRotationSystem() writes into the XML.
  function rotationFromCoordinates(vertices, adjacency) { // vertices: {id, x, y}[], adjacency: Map<id, id[]>
    const byId = new Map(vertices.map((v) => [v.id, v]));
    const problems = [];
    const rotation = new Map();

    // Sort each vertex's neighbors by angle, and check for overlapping edges (same direction).
    for (const [id, neighbors] of adjacency) {
      const v = byId.get(id);
      const angle = (u) => Math.atan2(byId.get(u).y - v.y, byId.get(u).x - v.x);
      const sorted = [...neighbors].sort((a, b) => angle(a) - angle(b));

      // Two edges leaving in exactly the same direction overlap, so the order is undefined.
      for (let i = 0; sorted.length > 1 && i < sorted.length; i++) {
        const a = byId.get(sorted[i]);
        const b = byId.get(sorted[(i + 1) % sorted.length]);
        const ax = a.x - v.x, ay = a.y - v.y, bx = b.x - v.x, by = b.y - v.y;
        if (ax * by - ay * bx === 0 && ax * bx + ay * by > 0) {
          problems.push(`Edges ${label(id)}-${label(sorted[i])} and ${label(id)}-${label(sorted[(i + 1) % sorted.length])} overlap, so the circular order at ${label(id)} is undefined.`);
        }
      }
      rotation.set(id, sorted);
    }
    return { rotation, problems };
  }

  // ---------- 2. faces ----------

  // Face walk: arrive at v from u, leave towards the neighbor after u in v's order.
  // Every dart (directed edge) lies on exactly one face.
  function traceFaces(rotation) { // rotation: Map<id, id[]>
    const index = indexRotation(rotation);
    const seen = new Set();
    const faces = [];

    for (const [u, list] of rotation) {
      for (const v of list) {
        if (seen.has(dartKey(u, v))) continue;
        const face = [];
        let a = u, b = v;
        while (!seen.has(dartKey(a, b))) {
          seen.add(dartKey(a, b));
          face.push(a);
          const c = nextAround(rotation, index, b, a);
          a = b;
          b = c;
        }
        faces.push(face);
      }
    }
    return faces;
  }

  // Compute the signed area of a face (positive if counterclockwise, negative if clockwise).
  function signedArea(face, byId) {
    let sum = 0;
    for (let i = 0; i < face.length; i++) {
      const p = byId.get(face[i]);
      const q = byId.get(face[(i + 1) % face.length]);
      sum += p.x * q.y - q.x * p.y;
    }
    return sum / 2;
  }

  // ---------- 3. poles and orientation ----------

  // Without explicit poles: the outer face is the face with the largest area. It must be a
  // 4-cycle; its topmost vertex (smallest y, screen space) becomes v_N.
  function detectPoles(rotation, vertices) {
    const byId = new Map(vertices.map((v) => [v.id, v]));
    const faces = traceFaces(rotation);
    let outer = null, best = -1;
    for (const face of faces) {
      const area = Math.abs(signedArea(face, byId));
      if (area > best) { best = area; outer = face; }
    }
    if (!outer) return { poles: null, problems: ['Graph has no faces.'] };
    if (outer.length !== 4 || new Set(outer).size !== 4) {
      return {
        poles: null,
        problems: [`Outer face ${outer.map(label).join('-')} has ${outer.length} vertices; a rectangular dual needs exactly 4 (N, E, S, W).`]
      };
    }

    // Find the topmost vertex (smallest y, screen space) to determine the north pole.
    let i = 0;
    for (let j = 1; j < 4; j++) {
      const a = byId.get(outer[j]), b = byId.get(outer[i]);
      if (a.y < b.y || (a.y === b.y && a.x < b.x)) i = j;
    }

    // The outer face is a 4-cycle, so the poles are the vertices in clockwise order starting from the topmost vertex.
    const north = outer[i];
    const south = outer[(i + 2) % 4];
    const p = outer[(i + 1) % 4], q = outer[(i + 3) % 4];
    const [east, west] = byId.get(p).x >= byId.get(q).x ? [p, q] : [q, p];
    return { poles: { north, east, south, west }, problems: [] };
  }

  // Make the lists clockwise with N on top: at every pole P, the neighbor after the previous
  // pole (in N,E,S,W order) must be the next pole. If the opposite holds, reverse every list.
  function normalizeOrientation(rotation, poles) {
    const problems = [];
    const index = indexRotation(rotation);
    const ring = SIDES.map((s) => poles[s]);

    // Check that the outer face is N-E-S-W in clockwise order, and that every outer edge exists.
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      if (!index.get(a).has(b)) problems.push(`Outer edge ${label(a)}-${label(b)} (${SIDES[i]}-${SIDES[(i + 1) % 4]}) is missing.`);
    }
    if (problems.length) return { rotation: null, flipped: false, problems };

    // Check the orientation of the outer face: clockwise or counterclockwise. If both occur, the embedding is invalid.
    let clockwise = 0, counter = 0;
    for (let i = 0; i < 4; i++) {
      const prev = ring[(i + 3) % 4], pole = ring[i], next = ring[(i + 1) % 4]; // prev -> pole -> next in clockwise order
      if (rotation.get(pole).length < 3) continue; // degree 2 cannot tell the two apart
      if (nextAround(rotation, index, pole, prev) === next) clockwise++;
      if (nextAround(rotation, index, pole, next) === prev) counter++;
    }

    // If the outer face is clockwise, return the rotation as-is. If it is counterclockwise, reverse every list. If both occur, the embedding is invalid.
    if (clockwise > 0 && counter === 0) return { rotation, flipped: false, problems };
    if (counter > 0 && clockwise === 0) return { rotation: reverseRotation(rotation), flipped: true, problems };
    return {
      rotation: null,
      flipped: false,
      problems: ['Poles N, E, S, W do not bound one face in cyclic order; check the pole selection.']
    };
  }

  // ---------- 4. PTP check ----------

  // Properly triangulated planar graph (slide 13): every inner face is a triangle, the outer
  // face is N-E-S-W, and there is no separating triangle.
    function checkPTP(rotation, poles) {
    const PTPClass = sibling(PTP, 'PTP');
    if (!PTPClass) {
      return [loadErrors.PTP || 'PTP.js is still loading; retry the PTP check shortly.'];
    }
    return new PTPClass(rotation, poles).check().problems;
  }
  // ---------- 5. refined canonical order (slide 16) ----------

  // The order itself lives in RCO.js. This still throws on failure, like
  // before, so colorEdges and computeRegularEdgeLabeling did not need to change.
  function refinedCanonicalOrder(rotation, poles) {
    const RCOClass = sibling(RCO, 'RefinedCanonicalOrder');
    if (!RCOClass) {
      throw new Error(loadErrors.RefinedCanonicalOrder || 'RCO.js is still loading; try again shortly.');
    }
    const { order, problems } = new RCOClass(rotation, poles).compute();
    if (!order) throw new Error(problems.join(' '));
    return order;
  }
  // ---------- 6. coloring (slide 18) ----------

  // Split v's circular order into higher neighbors v_k1..v_ko (left to right) and lower
  // neighbors v_t1..v_tl (left to right). Clockwise around v_k it reads k1..ko, tl..t1.
  function splitNeighbors(rotation, number, poles, v) {
    const list = rotation.get(v);
    const k = number.get(v);
    const isHigher = (u) => number.get(u) > k;
    const anyHigher = list.some(isHigher);
    const anyLower = list.some((u) => !isHigher(u));

    let start;
    if (anyHigher && anyLower) {
      start = list.findIndex((u, i) => isHigher(u) && !isHigher(list[(i - 1 + list.length) % list.length]));
    } else if (v === poles.south) {
      start = list.indexOf(poles.west);   // v_1: k1 = W ... ko = E
    } else if (v === poles.north) {
      start = list.indexOf(poles.east);   // v_n: clockwise from E is tl = E ... t1 = W
    } else {
      throw new Error(`Vertex ${label(v)} has no ${anyHigher ? 'lower' : 'higher'} neighbors.`);
    }

    const seq = list.slice(start).concat(list.slice(0, start));
    const higher = seq.filter(isHigher);
    const lower = seq.filter((u) => !isHigher(u)).reverse();
    if (seq.slice(0, higher.length).some((u) => !isHigher(u))) {
      throw new Error(`Higher neighbors of ${label(v)} are not consecutive in its circular order.`);
    }
    return { higher, lower };
  }

  function colorEdges(rotation, poles, canonicalOrder, edges) {
    const number = new Map(canonicalOrder.map((v, i) => [v, i + 1]));
    const split = new Map([...rotation.keys()].map((v) => [v, splitNeighbors(rotation, number, poles, v)]));
    const ring = SIDES.map((s) => poles[s]);
    const outerKeys = new Set(ring.map((p, i) => pairKey(p, ring[(i + 1) % 4])));

    return edges.map((edge) => {
      const id = edge.id != null ? edge.id : `${edge.from}-${edge.to}`;
      if (outerKeys.has(pairKey(edge.from, edge.to))) {
        return { id, from: edge.from, to: edge.to, color: null, kind: 'outer' };
      }
      // Orient from lower to higher canonical number.
      const [u, w] = number.get(edge.from) < number.get(edge.to) ? [edge.from, edge.to] : [edge.to, edge.from];
      const up = split.get(u).higher;
      const down = split.get(w).lower;

      if (up[0] === w) return { id, from: u, to: w, color: 'blue', kind: 'left' };
      if (up[up.length - 1] === w) return { id, from: u, to: w, color: 'red', kind: 'right' };

      const base = down.reduce((lo, x) => (number.get(x) < number.get(lo) ? x : lo));
      if (base !== u) throw new Error(`Edge ${label(u)}-${label(w)} is neither a left, right, nor base edge.`);
      const a = down.indexOf(u);
      const color = a === 0 ? 'red' : 'blue'; // i = 1 -> red, i = l -> blue, otherwise free (blue)
      return { id, from: u, to: w, color, kind: 'base' };
    });
  }

  // ---------- 7. REL validation (slide 14) ----------

  function validateREL(rotation, poles, coloredEdges) {
    const problems = [];
    const byPair = new Map(coloredEdges.map((e) => [pairKey(e.from, e.to), e]));
    const required = new Map([
      [poles.north, 'blue-in'],
      [poles.south, 'blue-out'],
      [poles.west, 'red-out'],
      [poles.east, 'red-in']
    ]);
    const pattern = ['red-in', 'blue-out', 'red-out', 'blue-in'];

    for (const [v, list] of rotation) {
      const labels = [];
      for (const u of list) {
        const e = byPair.get(pairKey(v, u));
        if (!e) { problems.push(`Edge ${label(v)}-${label(u)} has no color.`); continue; }
        if (e.kind === 'outer') continue;
        labels.push(`${e.color}-${e.from === v ? 'out' : 'in'}`);
      }

      if (required.has(v)) {
        const bad = labels.filter((l) => l !== required.get(v));
        if (bad.length) problems.push(`Pole ${label(v)}: every inner edge must be ${required.get(v)}, found ${bad.join(', ')}.`);
        continue;
      }

      // Inner vertex: cyclic runs must be exactly red-in, blue-out, red-out, blue-in.
      const change = labels.findIndex((l, i) => l !== labels[(i - 1 + labels.length) % labels.length]);
      const runs = [];
      if (change >= 0) {
        const seq = labels.slice(change).concat(labels.slice(0, change));
        for (const l of seq) if (runs[runs.length - 1] !== l) runs.push(l);
      }
      const start = runs.indexOf('red-in');
      const rotated = start >= 0 ? runs.slice(start).concat(runs.slice(0, start)) : runs;
      if (rotated.length !== 4 || rotated.some((l, i) => l !== pattern[i])) {
        problems.push(`Vertex ${label(v)}: clockwise edge order is [${labels.join(', ')}], expected blocks red-in, blue-out, red-out, blue-in.`);
      }
    }
    return problems;
  }

  // ---------- all together ----------

  /**
   * @param {object} input
   * @param {Map}    input.rotation  Map<id, neighborId[]> circular orders (clockwise either way)
   * @param {Array}  input.vertices  [{ id, x, y }]  (only used to auto-detect poles)
   * @param {Array}  input.edges     [{ id?, from, to }]
   * @param {object} [input.poles]   { north, east, south, west }; detected if omitted
   * @returns {{ rel: object|null, poles: object|null, polesSource: string|null, problems: string[] }}
   */
  function computeRegularEdgeLabeling({ rotation, vertices, edges, poles }) {
    let polesSource = 'given';
    if (!poles) {
      const detected = detectPoles(rotation, vertices);
      if (detected.problems.length) return { rel: null, poles: null, polesSource: null, problems: detected.problems };
      poles = detected.poles;
      polesSource = 'auto';
    }

    const normalized = normalizeOrientation(rotation, poles);
    if (normalized.problems.length) return { rel: null, poles, polesSource, problems: normalized.problems };

    const ptpProblems = checkPTP(normalized.rotation, poles);
    if (ptpProblems.length) return { rel: null, poles, polesSource, problems: ptpProblems };

    let canonicalOrder, colored;
    try {
      canonicalOrder = refinedCanonicalOrder(normalized.rotation, poles);
      colored = colorEdges(normalized.rotation, poles, canonicalOrder, edges);
    } catch (error) {
      return { rel: null, poles, polesSource, problems: [error.message] };
    }

    const relProblems = validateREL(normalized.rotation, poles, colored);
    if (relProblems.length) return { rel: null, poles, polesSource, problems: relProblems };

    const inner = colored.filter((e) => e.kind !== 'outer');
    return {
      rel: {
        poles,
        canonicalOrder,
        number: Object.fromEntries(canonicalOrder.map((v, i) => [v, i + 1])),
        edges: colored,
        red: inner.filter((e) => e.color === 'red'),   // T_r: west -> east
        blue: inner.filter((e) => e.color === 'blue'), // T_b: south -> north
        rotation: normalized.rotation,                  // clockwise with N on top (for the dual)
        flipped: normalized.flipped
      },
      poles,
      polesSource,
      problems: []
    };
  }

  const PlanarREL = {
    rotationFromCoordinates,
    traceFaces,
    detectPoles,
    normalizeOrientation,
    checkPTP,
    refinedCanonicalOrder,
    splitNeighbors,
    colorEdges,
    validateREL,
    computeRegularEdgeLabeling
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PlanarREL;
  if (typeof root !== 'undefined' && root) root.PlanarREL = PlanarREL;
})(typeof window !== 'undefined' ? window : undefined);

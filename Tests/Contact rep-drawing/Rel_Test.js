// Test REL.js: every step of the pipeline, then the whole thing on random and saved graphs.
// Run from the Contact rep-drawing folder: node REL_Test.js
//
// Parts:
//   1. Each step on its own, on small graphs where we know the right answer
//   2. The whole pipeline (computeRegularEdgeLabeling) on random PTP graphs
//   3. Broken RELs: validateREL must catch a wrong colour or a wrong direction
//   4. The saved graphs from the Graphs folder (the same ones used for the PTP and RCO tests)
//
// Random graphs are made the same way as in RCO_Test.js (start with N-E-S-W and a centre
// vertex X, then split edges and flip diagonals, keeping only graphs PTP.js accepts).

//cd "Tests\Contact rep-drawing"
//node REL_Test.js

// node RCO_Test.js
// node REL_Test.js
// node --test Test.js

 
const path = require('path');
const fs = require('fs');
 
// Find the test directory by looking for PTP.js in the current or parent directories.
function findTestDirectory(start) {
  let directory = start;
  while (true) {
    const candidates = [
      directory,
      path.join(directory, 'Tests', 'Contact rep-drawing'),
      path.join(directory, 'Contact rep-drawing')
    ];
    const match = candidates.find((candidate) => fs.existsSync(path.join(candidate, 'PTP.js')));
    if (match) return match;
 
    const parent = path.dirname(directory);
    if (parent === directory) return null;
    directory = parent;
  }
}
 
const testDirectory =
  findTestDirectory(typeof __dirname === 'string' ? __dirname : process.cwd()) ||
  findTestDirectory(process.cwd());
if (!testDirectory) {
  throw new Error('Could not locate PTP.js; run this test from the project or test folder.');
}
 
const PTP = require(path.join(testDirectory, 'PTP.js'));
const REL = require(path.join(testDirectory, 'REL.js'));
 
const poles = { north: 'N', east: 'E', south: 'S', west: 'W' };
const ring = ['N', 'E', 'S', 'W'];
 
//______________________________ Helpers ______________________________
 
let pass = 0, fail = 0;
const ok = (good, msg) => { if (good) pass++; else { fail++; console.log('FAIL: ' + msg); } };
 
const copy = (rot) => new Map([...rot].map(([v, l]) => [v, [...l]]));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const isOuter = (a, b) => {
  const i = ring.indexOf(a), j = ring.indexOf(b);
  return i >= 0 && j >= 0 && (Math.abs(i - j) === 1 || Math.abs(i - j) === 3);
};
 
// Every edge once, as { from, to }.
function edgeList(rot) {
  const out = [];
  for (const [u, list] of rot) for (const v of list) if (String(u) < String(v)) out.push({ from: u, to: v });
  return out;
}
 
// Same circle, even if it starts at a different neighbour?
function sameCircle(actual, expected) {
  if (actual.length !== expected.length) return false;
  const s = actual.indexOf(expected[0]);
  return s >= 0 && expected.every((x, i) => actual[(s + i) % actual.length] === x);
}
 
// { 'W->X': 'red', ... } for the coloured edges of a result
function colours(edges) {
  const out = {};
  for (const e of edges) if (e.color) out[`${e.from}->${e.to}`] = e.color;
  return out;
}
 
// Build vertices, adjacency and rotation from a drawing (screen coordinates, y down).
function fromDrawing(vertices, pairs) {
  const edges = pairs.map(([from, to], i) => ({ id: i, from, to }));
  const adjacency = new Map(vertices.map((v) => [v.id, []]));
  edges.forEach((e) => { adjacency.get(e.from).push(e.to); adjacency.get(e.to).push(e.from); });
  const { rotation, problems } = REL.rotationFromCoordinates(vertices, adjacency);
  return { vertices, edges, adjacency, rotation, problems };
}
 
// Square N-E-S-W with one centre vertex X (the wheel).
const WHEEL_V = [{ id: 'N', x: 2, y: 0 }, { id: 'E', x: 4, y: 2 }, { id: 'S', x: 2, y: 4 }, { id: 'W', x: 0, y: 2 }, { id: 'X', x: 2, y: 2 }];
const WHEEL_E = [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N'], ['X', 'N'], ['X', 'E'], ['X', 'S'], ['X', 'W']];
 
// Square N-E-S-W with two centre vertices A (left) and B (right), joined to each other.
const TWO_V = [{ id: 'N', x: 3, y: 0 }, { id: 'E', x: 6, y: 2 }, { id: 'S', x: 3, y: 4 }, { id: 'W', x: 0, y: 2 },
  { id: 'A', x: 2, y: 2 }, { id: 'B', x: 4, y: 2 }];
const TWO_E = [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N'], ['A', 'W'], ['A', 'N'], ['A', 'S'], ['A', 'B'],
  ['B', 'N'], ['B', 'S'], ['B', 'E']];
 
//______________________________ Random PTP graphs (same as RCO_Test.js) ______________________________
 
function startGraph() {
  return new Map([
    ['N', ['E', 'X', 'W']],
    ['E', ['N', 'S', 'X']],
    ['S', ['W', 'X', 'E']],
    ['W', ['N', 'X', 'S']],
    ['X', ['N', 'E', 'S', 'W']]
  ]);
}
 
const innerEdges = (rot) => edgeList(rot).filter((e) => !isOuter(e.from, e.to)).map((e) => [e.from, e.to]);
 
// a = clockwise after v at u, b = clockwise before v at u
function sides(rot, u, v) {
  const L = rot.get(u), i = L.indexOf(v);
  return { a: L[(i + 1) % L.length], b: L[(i - 1 + L.length) % L.length] };
}
 
function insertAfter(list, after, x) { list.splice(list.indexOf(after) + 1, 0, x); }
 
function split(rot, name) {
  const [u, v] = pick(innerEdges(rot));
  const { a, b } = sides(rot, u, v);
  const r = copy(rot);
  r.get(u)[r.get(u).indexOf(v)] = name;
  r.get(v)[r.get(v).indexOf(u)] = name;
  insertAfter(r.get(a), u, name);
  insertAfter(r.get(b), v, name);
  r.set(name, [u, b, v, a]);
  return r;
}
 
function flip(rot) {
  const [u, v] = pick(innerEdges(rot));
  const { a, b } = sides(rot, u, v);
  if (rot.get(a).includes(b)) return null;
  const r = copy(rot);
  r.get(u).splice(r.get(u).indexOf(v), 1);
  r.get(v).splice(r.get(v).indexOf(u), 1);
  insertAfter(r.get(a), u, b);
  insertAfter(r.get(b), v, a);
  return r;
}
 
function randomPTP(size) {
  let rot = startGraph(), next = 0;
  while (rot.size < size) {
    const r = Math.random() < 0.6 ? split(rot, 'v' + next++) : flip(rot);
    if (r && new PTP(r, poles).check().valid) rot = r;
  }
  for (let i = 0; i < size; i++) {   // extra flips to mix it up
    const r = flip(rot);
    if (r && new PTP(r, poles).check().valid) rot = r;
  }
  return rot;
}
 
// Checks every REL result must pass, no matter which graph it came from.
//   - every inner edge has a colour, the 4 outer edges have none
//   - every edge points from the lower to the higher canonical number
//   - red + blue = 3n - 11 (a PTP has 3n - 7 edges, minus the 4 outer ones)
function checkResult(rel, n, name) {
  const outerEdges = rel.edges.filter((e) => e.kind === 'outer');
  const inner = rel.edges.filter((e) => e.kind !== 'outer');
  ok(outerEdges.length === 4 && outerEdges.every((e) => e.color === null), name + ': the 4 outer edges have no colour');
  ok(inner.every((e) => e.color === 'red' || e.color === 'blue'), name + ': every inner edge is red or blue');
  ok(inner.every((e) => rel.number[e.from] < rel.number[e.to]), name + ': every edge points from lower to higher number');
  ok(rel.red.length + rel.blue.length === 3 * n - 11, `${name}: red + blue = ${rel.red.length + rel.blue.length}, expected 3n - 11 = ${3 * n - 11}`);
}
 
//______________________________ 1. Each step on its own ______________________________
 
// 1a. rotationFromCoordinates: neighbours sorted clockwise on screen
{
  const w = fromDrawing(WHEEL_V, WHEEL_E);
  ok(w.problems.length === 0, 'rotationFromCoordinates: wheel has no problems');
  ok(sameCircle(w.rotation.get('X'), ['N', 'E', 'S', 'W']), 'rotationFromCoordinates: X sees N, E, S, W clockwise, got ' + w.rotation.get('X'));
 
  // two edges leaving X in exactly the same direction overlap
  const bad = fromDrawing([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 0 }, { id: 'c', x: 2, y: 0 }], [['a', 'b'], ['a', 'c']]);
  ok(bad.problems.some((p) => p.includes('overlap')), 'rotationFromCoordinates: overlapping edges are reported');
}
 
// 1b. traceFaces: the wheel has 4 triangles + the outer face = 5 faces
{
  const w = fromDrawing(WHEEL_V, WHEEL_E);
  const faces = REL.traceFaces(w.rotation);
  ok(faces.length === 5, 'traceFaces: wheel has 5 faces, got ' + faces.length);
  ok(faces.filter((f) => f.length === 3).length === 4 && faces.filter((f) => f.length === 4).length === 1,
    'traceFaces: 4 triangles and one 4-sided outer face');
}
 
// 1c. detectPoles: the topmost outer vertex is N, the others follow from the drawing
{
  const w = fromDrawing(WHEEL_V, WHEEL_E);
  const d = REL.detectPoles(w.rotation, w.vertices);
  ok(JSON.stringify(d.poles) === JSON.stringify(poles), 'detectPoles: wheel poles are N, E, S, W, got ' + JSON.stringify(d.poles));
 
  // outer face with 5 vertices is rejected
  const five = fromDrawing(
    [{ id: 'A', x: 0, y: -100 }, { id: 'B', x: 95, y: -30 }, { id: 'C', x: 60, y: 80 }, { id: 'D', x: -60, y: 80 }, { id: 'F', x: -95, y: -30 }, { id: 'M', x: 0, y: 0 }],
    [['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'F'], ['F', 'A'], ['M', 'A'], ['M', 'B'], ['M', 'C'], ['M', 'D'], ['M', 'F']]);
  ok(REL.detectPoles(five.rotation, five.vertices).problems.some((p) => p.includes('5 vertices')), 'detectPoles: a 5-vertex outer face is rejected');
}
 
// 1d. normalizeOrientation: already clockwise stays, counter-clockwise gets flipped back
{
  const w = fromDrawing(WHEEL_V, WHEEL_E);
  const same = REL.normalizeOrientation(w.rotation, poles);
  ok(same.problems.length === 0 && same.flipped === false, 'normalizeOrientation: screen drawing is not flipped');
 
  const reversed = new Map([...w.rotation].map(([v, l]) => [v, [...l].reverse()]));
  const back = REL.normalizeOrientation(reversed, poles);
  ok(back.flipped === true && sameCircle(back.rotation.get('X'), ['N', 'E', 'S', 'W']), 'normalizeOrientation: counter-clockwise lists are flipped back');
 
  // a missing outer edge is reported
  const noOuter = fromDrawing(WHEEL_V, WHEEL_E.filter(([a, b]) => !(a === 'N' && b === 'E')));
  ok(REL.normalizeOrientation(noOuter.rotation, poles).problems.some((p) => p.includes('missing')), 'normalizeOrientation: missing outer edge N-E is reported');
}
 
// 1e. checkPTP: good graph passes, the 3 kinds of bad graph are explained
{
  const good = REL.normalizeOrientation(fromDrawing(WHEEL_V, WHEEL_E).rotation, poles).rotation;
  ok(REL.checkPTP(good, poles).length === 0, 'checkPTP: wheel is a PTP');
 
  const quad = REL.normalizeOrientation(fromDrawing(TWO_V, TWO_E.filter(([a, b]) => !(a === 'A' && b === 'B'))).rotation, poles).rotation;
  ok(REL.checkPTP(quad, poles).some((p) => p.includes('not a triangle')), 'checkPTP: a 4-sided inner face is reported');
 
  const sepV = [...WHEEL_V, { id: 'Y', x: 2.7, y: 1.3 }];
  const sepE = [...WHEEL_E, ['Y', 'N'], ['Y', 'E'], ['Y', 'X']];
  const sep = REL.normalizeOrientation(fromDrawing(sepV, sepE).rotation, poles).rotation;
  ok(REL.checkPTP(sep, poles).some((p) => p.includes('separating')), 'checkPTP: separating triangle N-E-X is reported');
}
 
// 1f. refinedCanonicalOrder (through RCO.js): known answers
{
  const wheel = REL.normalizeOrientation(fromDrawing(WHEEL_V, WHEEL_E).rotation, poles).rotation;
  ok(REL.refinedCanonicalOrder(wheel, poles).join(' ') === 'S W X E N', 'refinedCanonicalOrder: wheel is S W X E N');
 
  const two = REL.normalizeOrientation(fromDrawing(TWO_V, TWO_E).rotation, poles).rotation;
  ok(REL.refinedCanonicalOrder(two, poles).join(' ') === 'S W A B E N', 'refinedCanonicalOrder: two inner vertices is S W A B E N');
}
 
// 1g. splitNeighbors: higher and lower neighbours, both left to right
{
  const wheel = REL.normalizeOrientation(fromDrawing(WHEEL_V, WHEEL_E).rotation, poles).rotation;
  const number = new Map(['S', 'W', 'X', 'E', 'N'].map((v, i) => [v, i + 1]));
  const x = REL.splitNeighbors(wheel, number, poles, 'X');
  ok(x.higher.join(' ') === 'N E', 'splitNeighbors: X has higher N, E (left to right), got ' + x.higher.join(' '));
  ok(x.lower.join(' ') === 'W S', 'splitNeighbors: X has lower W, S (left to right), got ' + x.lower.join(' '));
}
 
// 1h. colorEdges (slide 18): known colours and kinds
{
  const w = fromDrawing(WHEEL_V, WHEEL_E);
  const wheel = REL.normalizeOrientation(w.rotation, poles).rotation;
  const coloured = REL.colorEdges(wheel, poles, ['S', 'W', 'X', 'E', 'N'], w.edges);
  ok(JSON.stringify(colours(coloured)) === JSON.stringify({ 'X->N': 'blue', 'X->E': 'red', 'S->X': 'blue', 'W->X': 'red' }),
    'colorEdges: wheel colours, got ' + JSON.stringify(colours(coloured)));
  const kinds = Object.fromEntries(coloured.filter((e) => e.color).map((e) => [`${e.from}->${e.to}`, e.kind]));
  ok(kinds['X->N'] === 'left' && kinds['X->E'] === 'right' && kinds['S->X'] === 'base' && kinds['W->X'] === 'right',
    'colorEdges: wheel kinds (X->N left, X->E right, S->X base, W->X right), got ' + JSON.stringify(kinds));
 
  const t = fromDrawing(TWO_V, TWO_E);
  const two = REL.normalizeOrientation(t.rotation, poles).rotation;
  const expected = { 'W->A': 'red', 'A->B': 'red', 'B->E': 'red', 'S->A': 'blue', 'A->N': 'blue', 'S->B': 'blue', 'B->N': 'blue' };
  const got = colours(REL.colorEdges(two, poles, ['S', 'W', 'A', 'B', 'E', 'N'], t.edges));
  ok(Object.keys(expected).every((k) => got[k] === expected[k]) && Object.keys(got).length === 7,
    'colorEdges: two inner vertices colours, got ' + JSON.stringify(got));
}
 
// 1i. validateREL (slide 14): the right colouring passes
{
  const w = fromDrawing(WHEEL_V, WHEEL_E);
  const wheel = REL.normalizeOrientation(w.rotation, poles).rotation;
  const coloured = REL.colorEdges(wheel, poles, ['S', 'W', 'X', 'E', 'N'], w.edges);
  ok(REL.validateREL(wheel, poles, coloured).length === 0, 'validateREL: wheel REL is valid');
}
 
// 1j. computeRegularEdgeLabeling: the whole pipeline on a drawing, poles found automatically
{
  const t = fromDrawing(TWO_V, TWO_E);
  const r = REL.computeRegularEdgeLabeling({ rotation: t.rotation, vertices: t.vertices, edges: t.edges });
  ok(r.problems.length === 0, 'pipeline: two inner vertices has no problems: ' + r.problems.join(' | '));
  ok(r.polesSource === 'auto', 'pipeline: poles were found automatically');
  if (r.rel) checkResult(r.rel, 6, 'pipeline: two inner vertices');
 
  // y-up drawing (math coordinates) gives the same REL, just flipped first
  const upV = TWO_V.map((v) => ({ ...v, y: -v.y }));
  const up = fromDrawing(upV, TWO_E);
  const r2 = REL.computeRegularEdgeLabeling({ rotation: up.rotation, vertices: up.vertices, edges: up.edges, poles });
  ok(r2.rel && r2.rel.flipped === true && r2.rel.canonicalOrder.join(' ') === 'S W A B E N', 'pipeline: y-up drawing gives the same order (flipped)');
 
  // a non-PTP graph gives no REL and says why
  const sep = fromDrawing([...WHEEL_V, { id: 'Y', x: 2.7, y: 1.3 }], [...WHEEL_E, ['Y', 'N'], ['Y', 'E'], ['Y', 'X']]);
  const r3 = REL.computeRegularEdgeLabeling({ rotation: sep.rotation, vertices: sep.vertices, edges: sep.edges, poles });
  ok(r3.rel === null && r3.problems.some((p) => p.includes('separating')), 'pipeline: separating triangle gives no REL, with the reason');
}
 
//______________________________ 2. Whole pipeline on random PTP graphs ______________________________
 
const TRIALS = 200;
let flippedRuns = 0;
for (let t = 1; t <= TRIALS; t++) {
  const size = 6 + Math.floor(Math.random() * 45);
  let rot = randomPTP(size);
  // Half the time give the pipeline counter-clockwise lists: it must flip them back.
  if (t % 2 === 0) { rot = new Map([...rot].map(([v, l]) => [v, [...l].reverse()])); flippedRuns++; }
 
  const name = `random PTP ${t} (${size} vertices)`;
  const r = REL.computeRegularEdgeLabeling({ rotation: rot, vertices: [], edges: edgeList(rot), poles });
  ok(r.problems.length === 0, name + ': ' + r.problems.slice(0, 3).join(' | '));
  if (!r.rel) continue;
  checkResult(r.rel, size, name);
  ok(r.rel.flipped === (t % 2 === 0), name + ': flipped only when the lists were counter-clockwise');
}
 
//______________________________ 3. Broken RELs must be caught ______________________________
 
// Take a correct REL, break one edge, and check validateREL notices.
//   colour:    swap red/blue on one edge whose colour is fixed by slide 18
//              (a middle base edge can be either colour, so swapping it is still a valid REL)
//   direction: turn one inner edge around
let caughtColour = 0, caughtDirection = 0;
const BROKEN = 100;
for (let t = 0; t < BROKEN; t++) {
  const rot = randomPTP(8 + Math.floor(Math.random() * 25));
  const order = REL.refinedCanonicalOrder(rot, poles);
  const number = new Map(order.map((v, i) => [v, i + 1]));
  const good = REL.colorEdges(rot, poles, order, edgeList(rot));
 
  const fixed = good.filter((e) => {
    if (e.kind === 'outer') return false;
    if (e.kind !== 'base') return true;
    const lower = REL.splitNeighbors(rot, number, poles, e.to).lower;
    return lower.indexOf(e.from) === 0 || lower.indexOf(e.from) === lower.length - 1;
  });
  const recoloured = good.map((e) => ({ ...e }));
  const colourId = pick(fixed).id;                       // pick first, then find it in the copy
  const c = recoloured.find((e) => e.id === colourId);
  c.color = c.color === 'red' ? 'blue' : 'red';
  if (REL.validateREL(rot, poles, recoloured).length > 0) caughtColour++;
 
  const turned = good.map((e) => ({ ...e }));
  const turnId = pick(good.filter((e) => e.kind !== 'outer')).id;
  const d = turned.find((e) => e.id === turnId);
  [d.from, d.to] = [d.to, d.from];
  if (REL.validateREL(rot, poles, turned).length > 0) caughtDirection++;
}
ok(caughtColour === BROKEN, `validateREL caught ${caughtColour}/${BROKEN} recoloured edges`);
ok(caughtDirection === BROKEN, `validateREL caught ${caughtDirection}/${BROKEN} turned-around edges`);
 
//______________________________ 4. Saved graphs from the Graphs folder ______________________________
 
// Same path as the app: XML -> rotation from the XML -> poles found from the drawing -> REL.
// Graphs with a separating triangle are not PTPs, so "no REL" is the right answer for them.
const graphsFolder = path.join(testDirectory, 'Graphs');
const savedLines = [];
if (fs.existsSync(graphsFolder) && fs.existsSync(path.join(testDirectory, 'PlanarXML.js'))) {
  const { parsePlanarGraphXML } = require(path.join(testDirectory, 'PlanarXML.js'));
  for (const file of fs.readdirSync(graphsFolder).filter((f) => f.endsWith('.xml')).sort()) {
    const { graph, problems } = parsePlanarGraphXML(fs.readFileSync(path.join(graphsFolder, file), 'utf8'));
    if (!graph || problems.length) { ok(false, file + ': could not read the XML'); continue; }
 
    // Use the XML's rotation system; without one, sort by coordinates (like Contact rep.js does).
    let rotation;
    if (graph.embedding && Array.isArray(graph.embedding.rotationSystem)) {
      rotation = new Map(graph.embedding.rotationSystem.map((r) => [r.vertex, [...r.neighbors]]));
    } else {
      rotation = fromDrawing(graph.vertices, graph.edges.map((e) => [e.from, e.to])).rotation;
    }
    const r = REL.computeRegularEdgeLabeling({ rotation, vertices: graph.vertices, edges: graph.edges, poles: graph.poles });
 
    if (!r.rel) {
      const notPTP = r.problems.some((p) => p.includes('separating') || p.includes('not a triangle'));
      ok(notPTP, file + ': no REL for an unexpected reason: ' + r.problems.join(' | '));
      if (notPTP) savedLines.push(`  skipped ${file}: not a PTP (${r.problems.length} problem(s))`);
      continue;
    }
    checkResult(r.rel, graph.vertices.length, file);
    const p = r.rel.poles;
    savedLines.push(`  ${file}: N=${p.north} E=${p.east} S=${p.south} W=${p.west} | order ${r.rel.canonicalOrder.join(' ')} | ${r.rel.red.length} red, ${r.rel.blue.length} blue`);
 
    // Every coloured edge, numbered, with its slide 18 type (left / right / base).
    // Red = side by side (W -> E), blue = stacked (S -> N). Outer edges have no colour.
    const listEdges = (edges) => edges.map((e, i) => `      ${i + 1}. ${e.from} -> ${e.to}  (${e.kind})`);
    savedLines.push(`    red (${r.rel.red.length}), side by side:`, ...listEdges(r.rel.red));
    savedLines.push(`    blue (${r.rel.blue.length}), stacked:`, ...listEdges(r.rel.blue));
    const outerEdges = r.rel.edges.filter((e) => e.kind === 'outer').map((e) => `${e.from}-${e.to}`);
    savedLines.push(`    outer (no colour): ${outerEdges.join(', ')}`);
    savedLines.push(`    total coloured: ${r.rel.red.length} + ${r.rel.blue.length} = ${r.rel.red.length + r.rel.blue.length} = 3n - 11 with n = ${graph.vertices.length}`);
  }
} else {
  savedLines.push('  (no Graphs folder or PlanarXML.js found, saved graphs not tested)');
}
 
//______________________________ Summary ______________________________
 
console.log('Saved graphs:');
savedLines.forEach((line) => console.log(line));
console.log(`Broken RELs caught: colour ${caughtColour}/${BROKEN}, direction ${caughtDirection}/${BROKEN}`);
console.log(`Random graphs: ${TRIALS} (${flippedRuns} given counter-clockwise lists)`);
console.log(`REL tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
 

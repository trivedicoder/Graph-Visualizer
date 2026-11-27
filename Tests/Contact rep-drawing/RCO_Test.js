// Tests for the Refined Canonical Order (RCO) code.
// These tests check that RCO makes a valid vertex order and that REL.js can use
// that order to label the edges correctly.
//
// Run this file from the Contact rep-drawing folder:
//   node RCO_Test.js
//
// The random graphs do not use coordinates. They start as a square with a centre
// vertex, then use two changes to create larger graphs:
//   Split an edge: replace u-v with a new vertex x connected to u, v, and the
//                  two vertices around that edge.
//   Flip an edge:  remove u-v and connect the opposite vertices in its diamond.
// After each change, PTP.js must still accept the graph. If it does not, the
// change is undone.



const path = require('path');
const fs = require('fs');

// Find the folder containing PTP.js. This lets the test run when it is started
// from the project folder or from the Contact rep-drawing folder.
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

// Load PTP.js, RCO.js, and REL.js from the test directory.
const testDirectory =
  findTestDirectory(typeof __dirname === 'string' ? __dirname : process.cwd()) ||
  findTestDirectory(process.cwd());
if (!testDirectory) {
  throw new Error('Could not locate PTP.js; run this test from the project or test folder.');
}

// Load PTP.js to check the graph, RCO.js to create the vertex order, and REL.js
// to turn that order into edge labels.
const PTP = require(path.join(testDirectory, 'PTP.js'));
const RCO = require(path.join(testDirectory, 'RCO.js'));
const REL = require(path.join(testDirectory, 'REL.js'));

const poles = { north: 'N', east: 'E', south: 'S', west: 'W' };
const ring = ['N', 'E', 'S', 'W'];

// This is the smallest test graph: a square around one centre vertex.
function startGraph() {
  return new Map([
    ['N', ['E', 'X', 'W']],
    ['E', ['N', 'S', 'X']],
    ['S', ['W', 'X', 'E']],
    ['W', ['N', 'X', 'S']],
    ['X', ['N', 'E', 'S', 'W']]
  ]);
}

// Copy a graph, choose a random item, and identify the four outside edges.
const copy = (rot) => new Map([...rot].map(([v, l]) => [v, [...l]]));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const isOuter = (a, b) => {
  const i = ring.indexOf(a), j = ring.indexOf(b);
  return i >= 0 && j >= 0 && (Math.abs(i - j) === 1 || Math.abs(i - j) === 3);
};

// Make a list of edges without repeating an edge in both directions.
function edgeList(rot) {
  const out = [];
  for (const [u, list] of rot) for (const v of list) if (u < v) out.push({ from: u, to: v });
  return out;
}

const innerEdges = (rot) => edgeList(rot).filter((e) => !isOuter(e.from, e.to)).map((e) => [e.from, e.to]);

// For an edge u-v, find the two vertices beside it in the circular drawing.
// 'a' is next in one direction and 'b' is next in the other direction.
function sides(rot, u, v) {
  const L = rot.get(u), i = L.indexOf(v);
  return { a: L[(i + 1) % L.length], b: L[(i - 1 + L.length) % L.length] };
}

// Insert x directly after y in a vertex's neighbour list.
function insertAfter(list, after, x) { list.splice(list.indexOf(after) + 1, 0, x); }

// Split a chosen inner edge u-v: replace it with a new vertex x connected
// to u, v, and the two neighbouring vertices a and b.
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


// Flip a chosen inner edge: remove u-v and add the opposite edge a-b.
// Return null if a-b already exists, because that would make a duplicate edge.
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

// Build a valid PTP graph of the requested size by repeatedly splitting edges
// or flipping edges. An unsuccessful change is discarded.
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

// Use RCO's vertex order to colour the edges, then ask REL.js to check the result.
// If colouring or validation throws an error, return that error as a test problem.
function relProblems(rot, order) {
  try {
    return REL.validateREL(rot, poles, REL.colorEdges(rot, poles, order, edgeList(rot)));
  } catch (error) {
    return [error.message];
  }
}


//______________________________ Tests ______________________________

// Count passed and failed checks throughout the test file.
let pass = 0, fail = 0;
const ok = (good, msg) => { if (good) pass++; else { fail++; console.log('FAIL: ' + msg); } };

// Run the full RCO test pipeline for one graph:
// normalize its drawing, check that it is a PTP, compute an order, verify the
// order itself, and finally verify that REL.js can label its edges.
function testRCO(rotation, name) {
  const normalized = REL.normalizeOrientation(rotation, poles);
  if (normalized.problems.length) {
    ok(false, name + ': orientation: ' + normalized.problems.join(' | '));
    return null;
  }

  const ptp = new PTP(normalized.rotation, poles).check();
  if (!ptp.valid) {
    ok(false, name + ': input is not a PTP: ' + ptp.problems.join(' | '));
    return null;
  }

  const rco = new RCO(normalized.rotation, poles);
  const result = rco.compute();
  if (result.problems.length) {
    ok(false, name + ': compute: ' + result.problems.join(' | '));
    return null;
  }

  const orderProblems = rco.checkOrder(result.order);
  if (orderProblems.length) {
    ok(false, name + ': checkOrder: ' + orderProblems.join(' | '));
    return null;
  }

  const relErrors = relProblems(normalized.rotation, result.order);
  if (relErrors.length) {
    ok(false, name + ': order failed REL validation: ' + relErrors.join(' | '));
    return null;
  }

  ok(true, name);
  return { rco, order: result.order };
}

// Test 1: a fixed graph entered with screen coordinates (y increases downward).
// This confirms that RCO works with the editor's coordinate style, produces
// the expected order S-W-X-E-N, and rejects an order with a duplicate vertex.
{
  const vertices = [{ id: 'N', x: 2, y: 0 }, { id: 'E', x: 4, y: 2 }, { id: 'S', x: 2, y: 4 }, { id: 'W', x: 0, y: 2 }, { id: 'X', x: 2, y: 2 }];
  const edges = [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N'], ['X', 'N'], ['X', 'E'], ['X', 'S'], ['X', 'W']].map(([from, to]) => ({ from, to }));
  const adjacency = new Map(vertices.map((v) => [v.id, []]));
  edges.forEach((e) => { adjacency.get(e.from).push(e.to); adjacency.get(e.to).push(e.from); });
  const { rotation } = REL.rotationFromCoordinates(vertices, adjacency);
  const result = testRCO(rotation, 'editor-style example');
  if (result) {
    ok(result.order.join(' ') === 'S W X E N', 'fixed example order is S W X E N');
    const invalidOrder = [...result.order];
    invalidOrder[2] = invalidOrder[1];
    ok(result.rco.checkOrder(invalidOrder).length > 0, 'checkOrder rejects a duplicate vertex');
  }
}

// Test 2: randomly generated PTP graphs of several sizes.
// This checks that RCO still produces valid orders and valid REL edge labels
// as the graph is changed, split, and mixed with edge flips.
for (let trial = 1; trial <= 20; trial++) {
  const size = 5 + (trial % 6);
  testRCO(randomPTP(size), `random PTP ${trial} (${size} vertices)`);
}

// Test 3: saved XML graphs from the Graphs folder.
// These graphs are real project examples. We check each PTP graph using RCO,
// verify RCO.checkOrder(), and confirm that REL.js accepts the result.

const { parsePlanarGraphXML } = require('./PlanarXML.js');
const graphsFolder = path.join(testDirectory, 'Graphs');

for (const file of fs.readdirSync(graphsFolder).filter((f) => f.endsWith('.xml'))) {
  const { graph, problems } = parsePlanarGraphXML(fs.readFileSync(path.join(graphsFolder, file), 'utf8'));
  if (!graph || problems.length) { ok(false, file + ': could not read the XML'); continue; }

  // PTP.fromGraph builds the rotation and poles (clockwise, N on top), like the PTP check does
  const setup = PTP.fromGraph(graph);
  if (!setup.check) { ok(false, file + ': ' + setup.problems.join(' | ')); continue; }
  const ptp = setup.check.check();
  if (!ptp.valid) {
    console.log(`  skipped ${file}: not a PTP (${ptp.separating.length} separating triangle(s))`);
    continue;
  }

  const { rotation, poles: p } = setup.check;
  const rco = new RCO(rotation, p);
  const result = rco.compute();
  if (!result.order) { ok(false, file + ': compute: ' + result.problems.join(' | ')); continue; }

  const orderProblems = rco.checkOrder(result.order);
  ok(orderProblems.length === 0, file + ': checkOrder: ' + orderProblems.join(' | '));

  const relErrors = REL.validateREL(rotation, p, REL.colorEdges(rotation, p, result.order, edgeList(rotation)));
  ok(relErrors.length === 0, file + ': REL: ' + relErrors.join(' | '));

  console.log(`  ${file}: order ${result.order.join(' ')}`);
}

console.log(`RCO tests: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;


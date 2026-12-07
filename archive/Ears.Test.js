// Prints the st-ordering and its ear decomposition for a few small graphs.
// Run with:  node ears.test.js

var v2 = require('./v2.js')

// Builds a graph object in the same shape the editor uses: { vertices: [{id}], edges: [{from, to}] }
function makeGraph(ids, pairs) {
  return {
    vertices: ids.map(id => ({ id })),
    edges: pairs.map(p => ({ from: p[0], to: p[1] }))
  }
}

function show(name, graph, s, t) {
  console.log('=== ' + name + ' (s = ' + s + ', t = ' + t + ') ===')
  var result = v2.compute(graph, s, t)
  if (result.error) {
    console.log('  Error: ' + result.error + '\n')
    return
  }

  console.log('  Ear decomposition:')
  result.ears.forEach(function (ear, i) {
    var newOnes = i === 0 ? ear : ear.slice(1, -1)
    console.log('    Ear ' + i + ': ' + ear.join(' - ') + '    (new: ' + newOnes.join(', ') + ')')
  })

  console.log('  st-ordering: ' + result.order.join(', '))
  console.log('  Valid: ' + v2.isValid(graph, result.order, s, t) + '\n')
}

// 1. The example from the explanation
show('Small example',
  makeGraph(['s', 'a', 'b', 't'],
    [['s', 't'], ['s', 'a'], ['a', 't'], ['a', 'b'], ['b', 't']]),
  's', 't')

// 2. A 2x3 grid (biconnected)
//    1 - 2 - 3
//    |   |   |
//    4 - 5 - 6
show('2x3 grid',
  makeGraph([1, 2, 3, 4, 5, 6],
    [[1, 2], [2, 3], [4, 5], [5, 6], [1, 4], [2, 5], [3, 6]]),
  1, 4)

// 3. Not biconnected: two triangles sharing one vertex (should fail)
show('Bowtie (not biconnected)',
  makeGraph([1, 2, 3, 4, 5],
    [[1, 2], [2, 3], [3, 1], [3, 4], [4, 5], [5, 3]]),
  1, 2)
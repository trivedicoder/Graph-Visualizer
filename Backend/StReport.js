class StReport {

  // Works out everything the report needs. Returns the report, or { error } if it can't.
  static build(graph, s, t) {
    var result = StOrdering.compute(graph, s, t)            // same st-ordering as before, but nothing is moved
    if (result.error) return result
    var order = result.order
    var pos   = new Map(order.map((v, i) => [v, i]))   // vertex -> its place in the order
    var nb    = StOrdering.buildNeighbours(graph)

    // One row per vertex, in st-order
    var rows = order.map((v, i) => {
      var nbs = [...new Set(nb.get(v) || [])]       // neighbours (each one once)
      var p   = graph.getVertex(v)
      return {
        id:     v,
        number: i + 1,                              // st number (s = 1, t = n)
        role:   i === 0 ? 's' : (i === order.length - 1 ? 't' : ''),
        x:      p.x,                                // where it is now (pixels)
        y:      p.y,
        lower:  nbs.filter(w => pos.get(w) < i).sort((a, b) => pos.get(a) - pos.get(b)),   // neighbours before it
        higher: nbs.filter(w => pos.get(w) > i).sort((a, b) => pos.get(a) - pos.get(b))    // neighbours after it
      }
    })

    // StOrdering stops once every vertex is placed, so some edges aren't in any ear yet.
    // Each of those is an ear on its own (one edge, no new vertices).
    var key    = (a, b) => Math.min(a, b) + ',' + Math.max(a, b)
    var inEar  = new Set()
    result.ears.forEach(ear => { for (var i = 0; i + 1 < ear.length; i++) inEar.add(key(ear[i], ear[i + 1])) })
    var extra  = []
    graph.edges.forEach(e => {
      if (inEar.has(key(e.from, e.to))) return
      inEar.add(key(e.from, e.to))                  // so a doubled edge is only listed once
      extra.push([e.from, e.to])
    })
    var stEdge = graph.edges.some(e => key(e.from, e.to) === key(s, t))   // is s-t a real edge?

    return {
      name:  graph.name,
      s:     s,
      t:     t,
      order: order,
      ears:  result.ears.concat(extra),             // ear 0 is s-t, then the ears StOrdering found, then the one-edge ears
      found: result.ears.length,                    // how many of those came from StOrdering
      stEdge: stEdge,
      valid: StOrdering.isValid(graph, order, s, t),
      rows:  rows
    }
  }

  //______________________________ Text (for the panel) ______________________________
  static text(r) {
    var lines = []
    lines.push('St-ordering of ' + r.name + '    s = ' + r.s + ', t = ' + r.t + '    ' + (r.valid ? 'valid' : 'NOT valid'))
    lines.push('Order: ' + r.order.join(' -> '))
    lines.push('')

    lines.push('Vertex  Number  Lower neighbours  Higher neighbours')
    r.rows.forEach(row => {
      var number = row.number + (row.role ? ' (' + row.role + ')' : '')
      lines.push(String(row.id).padEnd(8) + number.padEnd(8) + (row.lower.join(', ') || '-').padEnd(18) + (row.higher.join(', ') || '-'))
    })
    lines.push('')

    lines.push('Ear decomposition (' + r.ears.length + ' ears):')
    r.ears.forEach((ear, i) => {
      var note = '    new: ' + ear.slice(1, -1).join(', ')
      if (i === 0)        note = r.stEdge ? '    (start: the edge s - t)' : '    (start: s and t, not joined by an edge)'
      if (i >= r.found)   note = '    (one edge, no new vertices)'
      lines.push('  Ear ' + i + ': ' + ear.join(' - ') + note)
    })
    return lines.join('\n')
  }

  //______________________________ XML (for the file) ______________________________
  // Pass the editor so x and y are written as grid coordinates (like the hover label).
  static xml(r, editor) {
    var c   = (p) => editor.toCoord(p)
    var esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    var lines = []
    lines.push('<?xml version="1.0" encoding="UTF-8"?>')
    lines.push('<stOrdering graph="' + esc(r.name) + '" s="' + r.s + '" t="' + r.t + '" valid="' + r.valid + '">')
    lines.push('  <order>' + r.order.join(' ') + '</order>')

    lines.push('  <vertices count="' + r.rows.length + '">')
    r.rows.forEach(row => {
      var role = row.role ? ' role="' + row.role + '"' : ''
      lines.push('    <vertex id="' + row.id + '" number="' + row.number + '"' + role +
                 ' x="' + c(row.x) + '" y="' + c(row.y) + '"' +
                 ' lower="' + row.lower.join(' ') + '" higher="' + row.higher.join(' ') + '"/>')
    })
    lines.push('  </vertices>')

    lines.push('  <ears count="' + r.ears.length + '">')
    r.ears.forEach((ear, i) => {
      var extra = i === 0 ? ' isEdge="' + r.stEdge + '"' : ''   // ear 0 (s-t) might not be a real edge
      lines.push('    <ear index="' + i + '" path="' + ear.join(' ') + '" new="' + ear.slice(1, -1).join(' ') + '"' + extra + '/>')
    })
    lines.push('  </ears>')

    lines.push('</stOrdering>')
    return lines.join('\n')
  }

  // Downloads text as a file.
  static download(text, filename) {
    var blob = new Blob([text], { type: 'application/xml' })
    var url  = URL.createObjectURL(blob)
    var a    = document.createElement('a')
    a.href     = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }
}

// Lets Node load this file for testing (ignored in the browser)
if (typeof module !== 'undefined') module.exports = StReport
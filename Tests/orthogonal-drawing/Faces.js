
class Faces {

  //______________________________ Polar coordinates ______________________________
  // Angle from a to b in degrees, 0 = right, 90 = up (like in math class).
  // The canvas y axis points down, so dy is flipped.
  static angle(a, b) {
    var deg = Math.atan2(-(b.y - a.y), b.x - a.x) * 180 / Math.PI
    return deg < 0 ? deg + 360 : deg             // keep it in [0, 360)
  }

  static distance(a, b) {
    var dx = b.x - a.x
    var dy = b.y - a.y
    return Math.sqrt(dx*dx + dy*dy)
  }

  //______________________________ The list DS ______________________________
  // Map: vertex id -> list of neighbour ids, sorted counter-clockwise by angle.
  // Duplicate edges are only added once.
  static buildRotation(graph) {
    var rot = new Map()
    graph.vertices.forEach(function(v) { rot.set(v.id, []) })
    graph.edges.forEach(function(e) {
      if (!rot.has(e.from) || !rot.has(e.to)) return
      if (rot.get(e.from).includes(e.to)) return  // duplicate edge
      rot.get(e.from).push(e.to)
      rot.get(e.to).push(e.from)
    })
    rot.forEach((list, id) => {
      var v = graph.getVertex(id)
      list.sort((a, b) => this.angle(v, graph.getVertex(a)) - this.angle(v, graph.getVertex(b)))
    })
    return rot
  }

  //______________________________ Face walking ______________________________
  // Returns { faces, rot } or { error }.
  // Each face is { vertices: [ids in walk order], area, outer }.
  static compute(graph) {
    var crossing = this.findCrossing(graph)
    if (crossing) return { error: 'Edges ' + crossing[0] + ' and ' + crossing[1] + ' cross. Face walking needs a planar drawing.' }

    var rot  = this.buildRotation(graph)
    var used = new Set()                          // darts already walked, stored as "u,v"
    var faces = []

    rot.forEach((list, u) => {
      list.forEach((v) => {
        if (used.has(u + ',' + v)) return
        faces.push(this.walkFace(rot, u, v, used))
      })
    })

    faces.forEach((f) => {
      f.area  = this.signedArea(graph, f.vertices)
      f.outer = f.area <= 0                       // inner faces go counter-clockwise (area > 0)
    })
    return { faces, rot }
  }

  // Walks one face starting with the dart u->v and marks its darts as used.
  static walkFace(rot, u, v, used) {
    var face = []
    var a = u
    var b = v
    while (!used.has(a + ',' + b)) {
      used.add(a + ',' + b)
      face.push(a)
      var list = rot.get(b)
      var i    = list.indexOf(a)
      var next = list[(i - 1 + list.length) % list.length]   // one step clockwise from a
      a = b
      b = next
    }
    return { vertices: face }
  }

  // Shoelace formula. Positive = counter-clockwise on screen.
  static signedArea(graph, ids) {
    var sum = 0
    for (var i = 0; i < ids.length; i++) {
      var p = graph.getVertex(ids[i])
      var q = graph.getVertex(ids[(i + 1) % ids.length])
      sum += p.x * (-q.y) - q.x * (-p.y)          // flip y so up is positive
    }
    return sum / 2
  }

  //______________________________ Checks ______________________________
  // Returns [edgeId, edgeId] for the first two edges that cross or touch, or null.
  static findCrossing(graph) {
    var E = graph.edges
    for (var i = 0; i < E.length; i++) {
      for (var j = i + 1; j < E.length; j++) {
        var e = E[i], f = E[j]
        var shared = [e.from, e.to].filter(id => id === f.from || id === f.to).length
        if (shared > 0) continue                  // edges that share a vertex are fine (or a duplicate)
        var a = graph.getVertex(e.from), b = graph.getVertex(e.to)
        var c = graph.getVertex(f.from), d = graph.getVertex(f.to)
        if (!a || !b || !c || !d) continue
        if (this.segmentsTouch(a, b, c, d)) return [e.id, f.id]
      }
    }
    return null
  }

  static orient(p, q, r) {                        // >0 one side, <0 other side, 0 = in a line
    return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  }

  static onSegment(p, q, r) {                     // r lies on segment pq (given they are in a line)
    return Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) &&
           Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y)
  }

  static segmentsTouch(a, b, c, d) {
    var o1 = this.orient(a, b, c), o2 = this.orient(a, b, d)
    var o3 = this.orient(c, d, a), o4 = this.orient(c, d, b)
    if (o1 * o2 < 0 && o3 * o4 < 0) return true   // proper crossing
    if (o1 === 0 && this.onSegment(a, b, c)) return true
    if (o2 === 0 && this.onSegment(a, b, d)) return true
    if (o3 === 0 && this.onSegment(c, d, a)) return true
    if (o4 === 0 && this.onSegment(c, d, b)) return true
    return false
  }

  // Euler's formula for each connected piece: V - E + F = 2.
  // Over k pieces (ignoring vertices with no edges): V - E + F = 2k.
  static eulerCheck(graph, result) {
    var rot = result.rot
    var V = 0, E = 0
    rot.forEach(function(list) { if (list.length > 0) { V++; E += list.length } })
    E = E / 2                                     // each edge was counted from both ends
    var k = this.countPieces(rot)
    return V - E + result.faces.length === 2 * k
  }

  static countPieces(rot) {                       // connected pieces that have at least one edge
    var seen = new Set()
    var k = 0
    rot.forEach(function(list, start) {
      if (list.length === 0 || seen.has(start)) return
      k++
      var stack = [start]
      seen.add(start)
      while (stack.length > 0) {
        var u = stack.pop()
        rot.get(u).forEach(function(w) { if (!seen.has(w)) { seen.add(w); stack.push(w) } })
      }
    })
    return k
  }

  //______________________________ XML ______________________________
  // Builds the XML text. Pass the editor to write grid coordinates (like the hover label),
  // or leave it out to write raw pixels.
  static toXML(graph, editor) {
    var result = this.compute(graph)
    if (result.error) return result

    var c     = editor ? (p) => editor.toCoord(p) : (p) => p
    var unit  = editor ? editor.GRID : 1          // so r is measured in grid steps
    var round = (n) => Math.round(n * 100) / 100

    var lines = []
    lines.push('<?xml version="1.0" encoding="UTF-8"?>')
    lines.push('<graph name="' + graph.name + '">')

    lines.push('  <vertices count="' + graph.vertices.length + '">')
    graph.vertices.forEach((v) => {
      var list = result.rot.get(v.id)
      lines.push('    <vertex id="' + v.id + '" x="' + c(v.x) + '" y="' + c(v.y) + '" degree="' + list.length + '">')
      list.forEach((id) => {                      // already sorted counter-clockwise
        var w = graph.getVertex(id)
        lines.push('      <neighbour id="' + id + '" r="' + round(this.distance(v, w) / unit) + '" angle="' + round(this.angle(v, w)) + '"/>')
      })
      lines.push('    </vertex>')
    })
    lines.push('  </vertices>')

    lines.push('  <faces count="' + result.faces.length + '">')
    result.faces.forEach(function(f, i) {
      var type = f.outer ? 'outer' : 'inner'
      lines.push('    <face id="' + i + '" type="' + type + '" size="' + f.vertices.length + '">' + f.vertices.join(' ') + '</face>')
    })
    lines.push('  </faces>')

    lines.push('</graph>')
    return { xml: lines.join('\n'), faces: result.faces }
  }

  // Downloads the open graph as graph.xml. Returns true if it worked.
  static saveXML(editor) {
    var out = this.toXML(editor.graph, editor)
    if (out.error) { alert(out.error); return false }
    var blob = new Blob([out.xml], { type: 'application/xml' })
    var url  = URL.createObjectURL(blob)
    var a    = document.createElement('a')
    a.href     = url
    a.download = 'graph.xml'
    a.click()
    URL.revokeObjectURL(url)
    return true
  }
}

// Lets Node load this file for testing (ignored in the browser)
if (typeof module !== 'undefined') module.exports = Faces

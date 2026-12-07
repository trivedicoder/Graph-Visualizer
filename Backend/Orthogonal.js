class Ortho {

  static key(a, b) {                                // same name for edge a-b and b-a
    return a < b ? a + ',' + b : b + ',' + a
  }

  //______________________________ Picking s and t ______________________________
  // Used when the user doesn't pick: s = the lowest vertex, t = the neighbour of s on the outside of the graph.
  static pickEnds(graph, rot) {
    var s = null
    for (var v of graph.vertices) {
      if (rot.get(v.id).length === 0) continue                            // skip vertices with no edges
      if (s === null || v.y > s.y || (v.y === s.y && v.x < s.x)) s = v   // bigger y = lower on screen
    }
    if (s === null) return { error: 'Graph needs at least one edge.' }
    return { s: s.id, t: this.clockwise(graph, s.id, rot.get(s.id), 270)[0] }
  }

  // s and t must be on the same face. That face becomes the "outside" of the drawing.
  // Returns the angle at s to start turning from (pointing into that face), or null if s and t share no face.
  static outsideAngle(graph, s, t) {
    var faces = Faces.compute(graph).faces
    var both  = (f) => f.vertices.includes(s) && f.vertices.includes(t)
    var f = faces.find(f => f.outer && both(f)) || faces.find(both)   // use the real outside if we can
    if (!f) return null
    var n      = f.vertices.length
    var before = f.vertices[(f.vertices.indexOf(s) - 1 + n) % n]       // the face walk comes into s from here
    return Faces.angle(graph.getVertex(s), graph.getVertex(before)) - 0.001   // just past that edge, inside the face
  }

  // Sorts the neighbours of v clockwise, starting at angle 'start' (270 = straight down).
  // Above v, clockwise means left to right.
  static clockwise(graph, v, list, start) {
    var me   = graph.getVertex(v)
    var turn = (w) => ((start - Faces.angle(me, graph.getVertex(w))) % 360 + 360) % 360
    return list.slice().sort((a, b) => turn(a) - turn(b))
  }

  //______________________________ Sides ______________________________
  // Which side each edge coming in from below uses, left to right.
  // The vertex sits on the column of the edge that uses S.
  static inPorts(i) {
    return [[], ['S'], ['W', 'S'], ['W', 'S', 'E'], ['W', 'S', 'E', 'N']][i]
  }

  // Which side each edge going up uses, left to right.
  // i = edges coming in, o = edges going out. Only uses sides that are still free.
  static outPorts(i, o) {
    var table = [
      [[], ['N'], ['W', 'N'], ['W', 'N', 'E'], ['S', 'W', 'N', 'E']],   // 0 in (s). S = goes down and around the left
      [[], ['N'], ['N', 'E'], ['W', 'N', 'E']],                         // 1 in (S is taken)
      [[], ['N'], ['N', 'E']],                                          // 2 in (W, S are taken)
      [[], ['N']],                                                      // 3 in (W, S, E are taken)
      [[]]                                                              // 4 in (t)
    ]
    return table[i][o]
  }

  //______________________________ Edge order ______________________________
  // The neighbours of v that come later in the order, from left to right.
  // Start turning from an edge coming in (for s: from the outside face).
  static outsLeftToRight(graph, rot, pos, v, ins, sStart) {
    var ups   = rot.get(v).filter(w => pos.get(w) > pos.get(v))
    var start = ins.length ? Faces.angle(graph.getVertex(v), graph.getVertex(ins[0].from)) : sStart
    return this.clockwise(graph, v, ups, start)
  }

  //______________________________ Main part ______________________________
  // Makes the drawing in grid units (row 0 at the bottom).
  // s and t are the vertices the user picked. Leave them out to pick automatically.
  // Returns { vertices, edges, order, s, t }, or { error } if it can't.
  static compute(graph, s, t) {
    // Check the graph first
    if (Faces.findCrossing(graph)) return { error: 'Some edges cross. Draw the graph without crossings first.' }
    var rot = Faces.buildRotation(graph)
    for (var [id, nbs] of rot) {
      if (nbs.length > 4) return { error: 'Vertex ' + id + ' has ' + nbs.length + ' edges. Each vertex can have at most 4.' }
    }

    // Get s and t (the user's, or picked automatically)
    if (s === undefined || t === undefined) {
      var ends = this.pickEnds(graph, rot)
      if (ends.error) return ends
      s = ends.s
      t = ends.t
    }
    if (s === t) return { error: 's and t must be two different vertices.' }
    var sStart = this.outsideAngle(graph, s, t)
    if (sStart === null) return { error: 's (' + s + ') and t (' + t + ') are not on the same face. Pick two vertices on the outside of the graph.' }

    // st-ordering from StOrdering.js
    var st = StOrdering.compute(graph, s, t)
    if (st.error) return st
    var order = st.order
    var pos   = new Map(order.map((v, i) => [v, i]))   // vertex -> its place in the order

    var cols = []           // the columns, left to right
    var open = []           // edges that started but haven't reached their top vertex yet, left to right
    var E    = []           // all the edges
    var at   = new Map()    // vertex -> its column and row

    // Go up one row at a time
    for (var k = 0; k < order.length; k++) {
      var v     = order[k]
      var ins   = open.filter(e => e.to === v)      // edges coming in from below
      var first = open.indexOf(ins[0])
      var outs  = this.outsLeftToRight(graph, rot, pos, v, ins, sStart).map(w => ({ from: v, to: w }))   // edges going up
      E.push(...outs)

      // Give each incoming edge a side. v goes on the column of the S one.
      var col = null
      var inSides = this.inPorts(ins.length)
      ins.forEach((e, j) => {
        e.inSide = inSides[j]
        if (e.inSide === 'S') col = e.col
      })
      if (col === null) { col = {}; cols.push(col) }   // s has nothing below, so it gets a new column

      // Give each outgoing edge a side and a column
      var outSides = this.outPorts(ins.length, outs.length)
      outs.forEach((e, j) => {
        e.outSide = outSides[j]
        if (e.outSide === 'N') e.col = col                                                   // straight up, same column
        if (e.outSide === 'W') { e.col = {}; cols.splice(cols.indexOf(col), 0, e.col) }      // new column just left
        if (e.outSide === 'E') { e.col = {}; cols.splice(cols.indexOf(col) + 1, 0, e.col) }  // new column just right
        if (e.outSide === 'S') { e.col = {}; cols.unshift(e.col) }                           // new column far left
      })

      at.set(v, { col: col, row: k + 1 })
      open.splice(Math.max(first, 0), ins.length, ...outs)   // swap the finished edges for the new ones
    }

    // Each column's x is just its place in the list
    var X   = (c) => cols.indexOf(c)
    var top = order.length + 1                      // a row above everything, for an edge that goes over t
    var V   = new Map()
    at.forEach((p, id) => V.set(id, { x: X(p.col), y: p.row }))

    // Build each edge's path. The corners are the bends.
    for (var e of E) {
      var a = V.get(e.from), b = V.get(e.to), x = X(e.col)
      var pts = [a]
      if (e.outSide === 'S') pts.push({ x: a.x, y: 0 }, { x: x, y: 0 })       // go down, then left to the column
      else                   pts.push({ x: x, y: a.y })                       // go sideways to the column
      if (e.inSide === 'N')  pts.push({ x: x, y: top }, { x: b.x, y: top })   // go up past t, then over
      else                   pts.push({ x: x, y: b.y })                       // go up the column
      pts.push(b)
      e.points = pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.y !== pts[i - 1].y)   // remove repeated points
    }
    return { vertices: V, edges: E, order: order, s: s, t: t }
  }

  //______________________________ Checker ______________________________
  // Checks the finished drawing. Returns what's wrong, or null if it's all good.
  static findProblem(graph, drawing) {
    var V = drawing.vertices, E = drawing.edges

    // Every vertex is placed, and no two share a spot
    var spot = new Map()                            // "x,y" -> vertex
    for (var v of graph.vertices) {
      var p = V.get(v.id)
      if (!p) return 'Vertex ' + v.id + ' was not placed.'
      if (spot.has(p.x + ',' + p.y)) return 'Vertices ' + v.id + ' and ' + spot.get(p.x + ',' + p.y) + ' are on the same spot.'
      spot.set(p.x + ',' + p.y, v.id)
    }

    // Every edge is drawn
    var drawn = new Set(E.map(e => this.key(e.from, e.to)))
    for (var ge of graph.edges) {
      if (!drawn.has(this.key(ge.from, ge.to))) return 'Edge ' + ge.from + '-' + ge.to + ' was not drawn.'
    }

    // Each edge starts and ends at the right vertices, has no slanted pieces, and doesn't pass through other vertices
    for (var e of E) {
      var P = e.points, a = V.get(e.from), b = V.get(e.to), q = P[P.length - 1]
      if (P[0].x !== a.x || P[0].y !== a.y) return 'Edge ' + e.from + '-' + e.to + ' does not start at its from vertex.'
      if (q.x !== b.x || q.y !== b.y)       return 'Edge ' + e.from + '-' + e.to + ' does not end at its to vertex.'
      for (var i = 0; i + 1 < P.length; i++) {
        var r = P[i], s = P[i + 1]
        if (r.x !== s.x && r.y !== s.y) return 'Edge ' + e.from + '-' + e.to + ' has a diagonal segment from (' + r.x + ',' + r.y + ') to (' + s.x + ',' + s.y + ').'
        for (var [id, c] of V) {
          if (id !== e.from && id !== e.to && this.meet(r, s, c, c)) return 'Edge ' + e.from + '-' + e.to + ' runs through vertex ' + id + '.'
        }
      }
    }

    // Two edges can only touch at a vertex they share. Anything else is a crossing or overlap.
    for (var i = 0; i < E.length; i++) {
      for (var j = i + 1; j < E.length; j++) {
        var e1 = E[i], e2 = E[j]
        for (var k = 0; k < e1.points.length - 1; k++) {
          for (var l = 0; l < e2.points.length - 1; l++) {
            var box = this.meet(e1.points[k], e1.points[k + 1], e2.points[l], e2.points[l + 1])
            if (!box) continue
            var one    = box.x1 === box.x2 && box.y1 === box.y2   // they meet at one point
            var id     = one ? spot.get(box.x1 + ',' + box.y1) : undefined
            var shared = id !== undefined && [e1.from, e1.to].includes(id) && [e2.from, e2.to].includes(id)
            if (!shared) return 'Edges ' + e1.from + '-' + e1.to + ' and ' + e2.from + '-' + e2.to + ' cross or overlap at (' + box.x1 + ',' + box.y1 + ').'
          }
        }
      }
    }
    return null
  }

  // Where two straight pieces meet, as a box. Returns null if they don't meet.
  static meet(p, q, r, s) {
    var x1 = Math.max(Math.min(p.x, q.x), Math.min(r.x, s.x))
    var x2 = Math.min(Math.max(p.x, q.x), Math.max(r.x, s.x))
    var y1 = Math.max(Math.min(p.y, q.y), Math.min(r.y, s.y))
    var y2 = Math.min(Math.max(p.y, q.y), Math.max(r.y, s.y))
    if (x1 <= x2 && y1 <= y2) return { x1: x1, x2: x2, y1: y1, y2: y2 }
    return null
  }

  static bendCount(drawing) {                       // total number of bends
    return drawing.edges.reduce((sum, e) => sum + e.points.length - 2, 0)
  }

  //______________________________ Show it on the canvas ______________________________
  // Moves the vertices to their new grid spots and saves each edge's bends (in pixels).
  static apply(editor, drawing) {
    editor.graph.saveHistory()                      // so Undo works
    var maxY = Math.max(...drawing.edges.flatMap(e => e.points.map(p => p.y)))
    var px   = (p) => ({ x: editor.ORIGIN + p.x * editor.GRID, y: editor.ORIGIN + (maxY - p.y) * editor.GRID })   // grid -> pixels, flipped so row 0 is at the bottom

    for (var v of editor.graph.vertices) {
      var p = px(drawing.vertices.get(v.id))
      v.x = p.x
      v.y = p.y
    }
    var byKey = new Map(drawing.edges.map(d => [this.key(d.from, d.to), d]))
    for (var e of editor.graph.edges) {
      var d = byKey.get(this.key(e.from, e.to))
      e.bends = d.points.slice(1, -1).map(px)       // the corners only (not the two ends)
      if (e.from !== d.from) e.bends.reverse()      // flip if the graph stores this edge backwards
    }
  }

  // Does everything: make the drawing, check it, show it. Returns the drawing, or { error }.
  // s and t are the vertices the user clicked (leave them out to pick automatically).
  static run(editor, s, t) {
    var d = this.compute(editor.graph, s, t)
    if (d.error) return d
    var problem = this.findProblem(editor.graph, d)
    if (problem) return { error: 'The drawing is not valid: ' + problem }
    this.apply(editor, d)
    return d
  }
}

// Lets Node load this file for testing (the browser ignores this)
if (typeof module !== 'undefined') module.exports = Ortho
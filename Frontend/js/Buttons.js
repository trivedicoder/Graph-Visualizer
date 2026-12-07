//__________________________________________________________________________ Buttons __________________________________________________________________________
// Sidebar buttons, graph tabs, and save/load.
// Owns the list of graphs and tells the Editor which one to show.

class Buttons {
  constructor(editor) {
    this.editor      = editor
    this.graphs      = []       // one Graph per tab
    this.activeIndex = -1       // which tab is open
    this.hint        = document.getElementById('hint')
    this.pickedS     = null     // s, once the user has clicked it
    this.pickFor     = null     // what s and t are being picked for: 'st' (St-ordering) or 'ortho' (Orthogonal)
    this.lastReport  = null     // the last st-ordering result, for Save as XML

    var missing = []            // button ids that aren't in index.html
    var on = function(id, fn) {
      var el = document.getElementById(id)
      if (el) el.addEventListener('click', fn)
      else missing.push(id)
    }

    on('btnAdd',     () => this.setMode('add',    'Click on canvas to add vertices'))
    on('btnEdge',    () => this.setMode('edge',   'Click two vertices to connect them'))
    on('btnDelete',  () => this.setMode('delete', 'Click on a vertex or edge to delete it'))
    on('btnClear',   () => { this.editor.graph.clear(); this.editor.clearStOrder(); this.editor.setMode(this.editor.mode) })
    on('btnNew',     () => this.newGraph())
    on('btnundo',    () => { if (this.editor.graph.undo()) this.afterHistory('Undone') })
    on('btnredo',    () => { if (this.editor.graph.redo()) this.afterHistory('Redone') })
    on('btnSave',    () => { this.save(); this.setMode('add', 'Click on canvas to add vertices') })
    on('btnStOrder', () => this.runStOrdering())
    on('btnOrtho',   () => this.runOrtho())
    on('btnXml',     () => this.saveXml())
    on('btnResultXml',   () => this.saveStXml())                                     // in the result panel
    on('btnResultClose', () => { document.getElementById('result').hidden = true })  // in the result panel
    on('btnLoad',    () => {
      var intoNewTab = confirm('Load graph into a new tab?\n\nOK = New tab\nCancel = Replace current graph')
      this.load(intoNewTab)
      this.setMode('add', 'Click on canvas to add vertices')
    })

    this.editor.onPick = (v) => this.pickEnd(v)   // the Editor calls this when a vertex is clicked in 'pick' mode

    this.newGraph()             // start with Graph 1

    // If the Orthogonal button can't work, say why straight away
    if (missing.includes('btnOrtho')) this.hint.textContent = 'No button with id="btnOrtho" in index.html'
    else if (this.orthoProblem())     this.hint.textContent = this.orthoProblem()
  }

  setMode(mode, hintText) {
    this.editor.setMode(mode)
    this.hint.textContent = hintText
  }

  afterHistory(hintText) {                          // shared by undo and redo
    this.editor.clearStOrder()                      // positions changed, so the s/t colours and bends are out of date
    this.editor.setMode(this.editor.mode)           // clears any half-picked edge and redraws
    this.hint.textContent = hintText
  }

  //______________________________ St-ordering ______________________________
  // Step 1: the button puts the editor in 'pick' mode and asks for s.
  runStOrdering() {                                 // runs the st-ordering from Backend/StOrdering.js
    if (typeof StOrdering === 'undefined' || typeof StReport === 'undefined') {   // a file isn't loaded, so don't crash
      alert('St-ordering needs StOrdering.js and StReport.js. Check their <script> tags in index.html.')
      return
    }
    if (this.editor.graph.vertices.length < 2) {
      alert('Graph must have at least two vertices.')
      return
    }
    this.pickedS = null
    this.pickFor = 'st'
    this.setMode('pick', 'St-ordering: click the vertex you want as s (start)')
  }

  // Steps 2 and 3: first click is s, second click is t. Then run St-ordering or Orthogonal.
  pickEnd(v) {
    var name = this.pickFor === 'ortho' ? 'Orthogonal' : 'St-ordering'
    if (this.pickedS === null) {                    // first click = s
      this.pickedS        = v.id
      this.editor.markedS = v.id
      this.editor.draw()
      this.hint.textContent = name + ': s = ' + v.id + '. Now click the vertex you want as t (end)'
      return
    }
    if (v.id === this.pickedS) {                    // clicked s again
      this.hint.textContent = 't has to be a different vertex from s (' + this.pickedS + ')'
      return
    }

    var s = this.pickedS, t = v.id                  // second click = t
    this.pickedS = null
    if (this.pickFor === 'ortho') return this.drawOrtho(s, t)

    var report = StReport.build(this.editor.graph, s, t)   // works it out without moving any vertices
    if (report.error) return this.setMode('add', 'St-ordering failed: ' + report.error + ' Click St-ordering to try again.')
    this.lastReport = report
    this.showResult(StReport.text(report))
    this.setMode('add', 'St-ordering: ' + report.order.join(' -> ') + '   (details below the graph)')
    this.editor.showStOrder(report.order)           // colours s and t and numbers the vertices (nothing moves)
  }

  // Shows text in the panel under the graph
  showResult(text) {
    var panel = document.getElementById('result')
    if (!panel) return alert(text)                  // no panel in index.html, so show it in a pop-up instead
    document.getElementById('resultText').textContent = text
    panel.hidden = false
  }

  // Downloads the last st-ordering result as st-ordering.xml
  saveStXml() {
    if (!this.lastReport) return
    StReport.download(StReport.xml(this.lastReport, this.editor), 'st-ordering.xml')
    this.hint.textContent = 'Saved st-ordering.xml'
  }

  //______________________________ Orthogonal drawing ______________________________
  // Returns a message if a file the Orthogonal button needs isn't loaded, or null if everything is there.
  orthoProblem() {
    if (typeof StOrdering    === 'undefined') return 'StOrdering.js is not loaded. Check its <script> tag in index.html (it must come before main.js).'
    if (typeof Faces === 'undefined') return 'Faces.js is not loaded. Check its <script> tag in index.html (it must come before main.js).'
    if (typeof Ortho === 'undefined') return 'Orthogonal.js is not loaded. Check its <script> tag in index.html (it must come before main.js).'
    return null
  }

  // Step 1: the button puts the editor in 'pick' mode and asks for s (pickEnd handles the clicks).
  runOrtho() {
    var problem = this.orthoProblem()
    if (problem) return this.setMode('add', problem)
    if (this.editor.graph.vertices.length < 2) return this.setMode('add', 'Graph must have at least two vertices.')
    this.pickedS = null
    this.pickFor = 'ortho'
    this.setMode('pick', 'Orthogonal: click the vertex you want as s (start). Tip: pick s and t on the outside of the graph.')
  }

  // Step 2: s and t are picked, so draw it (orthogonal drawing from Backend/Orthogonal.js)
  drawOrtho(s, t) {
    try {
      var d = Ortho.run(this.editor, s, t)
      if (d.error) return this.setMode('add', 'Orthogonal drawing failed: ' + d.error + ' Click Orthogonal to try again.')
      this.setMode('add', 'Orthogonal: s = ' + d.s + ', t = ' + d.t + ', ' + Ortho.bendCount(d) + ' bends   (green = s, purple = t)')
      this.editor.showStOrder(d.order)
    } catch (err) {                                 // shows the real error instead of doing nothing
      this.hint.textContent = 'Orthogonal crashed: ' + err.message
      console.error(err)
    }
  }

  saveXml() {                                       // runs the XML export from Backend/XmlExport.js
    if (typeof XmlExport === 'undefined') {         // XmlExport.js isn't loaded, so don't crash
      alert('XML export code is not loaded')
      return
    }
    var ex = new XmlExport(this.editor.graph, this.editor.GRID, this.editor.ORIGIN)
    if (ex.run()) this.hint.textContent = 'Saved graph.xml'
  }

  //______________________________ Tabs ______________________________
  newGraph(graph) {                                 // add a tab (empty unless a graph is given)
    this.graphs.push(graph || new Graph('Graph ' + (this.graphs.length + 1)))
    this.switchTo(this.graphs.length - 1)
  }

  switchTo(index) {
    this.activeIndex = index
    this.editor.setGraph(this.graphs[index])
    this.renderTabs()
  }

  renderTabs() {
    var container = document.getElementById('tabs')
    if (!container) return                          // page has no tab bar
    container.innerHTML = ''
    this.graphs.forEach((graph, index) => {
      var tab = document.createElement('button')
      tab.textContent = graph.name
      tab.className   = 'tab' + (index === this.activeIndex ? ' active' : '')
      tab.addEventListener('click', () => this.switchTo(index))
      container.appendChild(tab)
    })
  }

  //______________________________ Save / Load ______________________________
  save() {                                          // download the open graph as graph.json
    var json = JSON.stringify(this.editor.graph.toData())
    var blob = new Blob([json], { type: 'application/json' })
    var url  = URL.createObjectURL(blob)
    var a    = document.createElement('a')
    a.href     = url
    a.download = 'graph.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  load(intoNewTab) {                                // pick a file, then open it
    var input    = document.createElement('input')
    input.type   = 'file'
    input.accept = 'application/json'
    input.onchange = (event) => {
      var reader = new FileReader()
      reader.onload = (e) => {
        try {
          this.openData(JSON.parse(e.target.result), intoNewTab)
        } catch (err) {
          alert('Invalid graph file')
        }
      }
      reader.readAsText(event.target.files[0])
    }
    input.click()
  }

  openData(data, intoNewTab) {                      // put loaded data into a new tab or the current one
    if (intoNewTab) {
      var g = new Graph('Graph ' + (this.graphs.length + 1))
      g.loadData(data)
      this.newGraph(g)
    } else {
      this.editor.graph.saveHistory()               // so the load can be undone
      this.editor.graph.loadData(data)
      this.editor.setGraph(this.editor.graph)       // redraw with the new data (also clears the s/t colours)
    }
  }
}
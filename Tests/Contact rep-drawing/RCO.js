// ---------- Refined canonical order (Lecture 9, slides 16-17) ----------
//
// Finds the order v1 = vS, v2 = vW, v3, ..., vn = vN from the theorem on slide 16-1.
// REL.js calls this, then colours the edges from the order (slide 18).
//
// How it works: build the order backwards. Start with the whole graph and peel vertices off
// the top boundary, one at a time, starting with vN. The top boundary is the outer cycle
// without the bottom edge vS-vW, read from vW over the top to vS (C(k) \ (vS, vW) on slide 16-1).
// The peeled vertex gets the highest free number. A vertex on the top boundary can be peeled if:
//   - it is not vS or vW (they stay at the bottom as v1 and v2)
//   - it has no chord (no edge to a boundary vertex other than its two boundary neighbours),
//     so the graph that is left stays biconnected (rule 1 on slide 16-1)
//   - it already has at least 2 peeled neighbours, when k <= n-2 (rule 3 on slide 16-1;
//     the slide says "k <= k - 2", which is a typo for k <= n - 2)
// vE is always v(n-1), like in the example on slide 17 (vE = 24, vN = 25).
//
// This file does not depend on any other file.
//
// Input: the same as PTP.js: a rotation Map<vertexId, neighborId[]> that is CLOCKWISE with
// N on top (what REL.normalizeOrientation returns), and the poles { north, east, south, west }.
// Run the PTP check first (PTP definition: slide 13-19); this assumes the graph is a PTP.
//
// Run it:
//   node RCO.js                        -> runs a small built-in example
//
// Or in code:
//   const rco = new RefinedCanonicalOrder(rotation, poles)
//   rco.compute()          -> { order, problems }
//   rco.checkOrder(order)  -> list of problems ([] means the order is fine)


class RefinedCanonicalOrder {

  constructor(rotation, poles) {
    this.rotation = rotation;
    this.poles = poles;
  }

//______________________________ Helpers ______________________________
  // Neighbours of v going clockwise, starting right after `from`, stopping before `to`.
  between(v, from, to) {
    const list = this.rotation.get(v);
    const result = [];
    let i = (list.indexOf(from) + 1) % list.length;
    while (list[i] !== to) {
      result.push(list[i]);
      i = (i + 1) % list.length;
    }
    return result;
  }

   //______________________________ The order ______________________________

  compute() {
    const { north, east, south, west } = this.poles;
    const n = this.rotation.size;
    const order = new Array(n);
    const peeled = new Set();
    const path = [west, north, east, south];   // top boundary, from vW (left) to vS (right)

    // Can v be peeled off as number k right now? Returns the reason if not, null if yes.
    const blocked = (v, k) => {
      if (v === west || v === south) return 'is vS or vW';
      const i = path.indexOf(v);
      const p = path[i - 1], q = path[i + 1];
      const onBoundary = new Set(path);
      for (const w of this.rotation.get(v)) {
        if (peeled.has(w) || w === p || w === q) continue;
        if (onBoundary.has(w)) return 'has a chord to ' + w;
      }
      const up = this.rotation.get(v).filter((w) => peeled.has(w)).length;
      if (k <= n - 2 && up < 2) return 'only ' + up + ' higher neighbour(s)';
      return null;
    };

    // Peel v off as number k and put its lower neighbours into the boundary.
    const peel = (v, k) => {
      const i = path.indexOf(v);
      const p = path[i - 1], q = path[i + 1];

      // Clockwise from q to p goes through the part of the graph that is left.
      const inside = this.between(v, q, p).reverse();   // now from the p side to the q side
      path.splice(i, 1, ...inside); // replace v with its inside neighbours

      peeled.add(v);
      order[k - 1] = v;
    };


    // Runs top-down (k = n, n-1, ..., 3), so the finished order reads bottom-up.
    // Each step takes the leftmost boundary vertex that is allowed to go.

    peel(north, n); // vN is always last (number n)
    peel(east, n - 1); // vE is always second to last (number n-1)
    for (let k = n - 2; k >= 3; k--) {
      const v = path.find((x) => !blocked(x, k));  // ← the choice
      if (v === undefined) {
        const why = path.map((x) => `'${x}' ${blocked(x, k)}`).join('; ');
        return { order: null, problems: [`Canonical order got stuck at v_${k}. Boundary: ${why}`] };
      }
      peel(v, k);
    }
    //  Now only vW and vS are left on the boundary.
    order[0] = south;
    order[1] = west;
    if (path.length !== 2) return { order: null, problems: ['Boundary did not shrink to vW-vS: ' + path.join(' ')] };
    return { order, problems: [] };
  }

  //______________________________ Check the order ______________________________

   // Checks the 3 rules of the theorem on slide 16-1 directly from the order, without using compute().
  checkOrder(order) {
    const { north, east, south, west } = this.poles;
    const n = this.rotation.size;
    const problems = [];
    if (!order || order.length !== n || new Set(order).size !== n) return ['Order is not a list of every vertex once'];
    if (order[0] !== south || order[1] !== west || order[n - 1] !== north) problems.push('Order must start vS, vW and end with vN');


     // Not one of the 3 rules, but the REL needs it: the example on slide 17 has vE = v(n-1), and
    // with vE anywhere else an order can pass all 3 rules and still give no valid REL (found in testing).
    if (order[n - 2] !== east) problems.push('vE must be v(n-1), right before vN');

    const number = new Map(order.map((v, i) => [v, i + 1]));
    for (let k = 4; k <= n; k++) {
      const vk = order[k - 1];
      const inG = (v) => number.get(v) <= k - 1;

      // rotation of G(k-1): same clockwise order, just drop vertices not in G(k-1)
      const sub = new Map(order.slice(0, k - 1).map((v) => [v, this.rotation.get(v).filter(inG)]));

      // 1. G(k-1) is biconnected: removing any one vertex leaves the remaining graph connected
      for (const cut of sub.keys()) {
        if (!RefinedCanonicalOrder.connected(sub, cut)) { problems.push(`k=${k}: G(k-1) is not biconnected (cut vertex ${cut})`); break; }
      }

       // Outer face of G(k-1) = the face walk that uses the edge vS -> vW.
      const outer = RefinedCanonicalOrder.walk(sub, south, west);
      if (new Set(outer).size !== outer.length) { problems.push(`k=${k}: boundary of G(k-1) is not a simple cycle`); continue; }

      // every other face of G(k-1) must be a triangle, so nothing is hiding inside
      if (RefinedCanonicalOrder.innerFaceSizes(sub, south, west).some((s) => s !== 3)) {
        problems.push(`k=${k}: G(k-1) has an inner face that is not a triangle`);
      }

      // 2. neighbours of vk in G(k-1) are >= 2 consecutive vertices of the path vW ... vS
      const pathWS = outer.slice(1).concat(outer.slice(0, 1));   // starts at vW, ends at vS
      const spots = this.rotation.get(vk).filter(inG).map((w) => pathWS.indexOf(w)).sort((a, b) => a - b);
      if (spots.length < 2) problems.push(`k=${k}: ${vk} has fewer than 2 neighbours in G(k-1)`);
      if (spots.includes(-1)) problems.push(`k=${k}: ${vk} has a neighbour inside G(k-1), not on its boundary`);
      else if (spots[spots.length - 1] - spots[0] !== spots.length - 1) problems.push(`k=${k}: neighbours of ${vk} are not one interval of the boundary`);

      // 3. if k <= n-2, vk has at least 2 higher numbered neighbours
       const up = this.rotation.get(vk).filter((w) => number.get(w) > k).length;
      if (k <= n - 2 && up < 2) problems.push(`k=${k}: ${vk} has only ${up} higher neighbour(s)`);
    }
    return problems;
  }

   // Is the graph still connected after taking out `skip`?
  static connected(sub, skip) {
    const start = [...sub.keys()].find((v) => v !== skip);
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length) {
      for (const w of sub.get(stack.pop())) {
        if (w !== skip && !seen.has(w)) { seen.add(w); stack.push(w); }
      }
    }
    return seen.size === sub.size - 1;
  }

  // One face walk starting with the dart u -> v (same rule as PTP.js).
  static walk(sub, u, v) {
    const face = [];
    let a = u, b = v;
    do {
      face.push(a);
      const around = sub.get(b);
      const c = around[(around.indexOf(a) + 1) % around.length];
      a = b; b = c;
    } while (!(a === u && b === v) && face.length <= 4 * sub.size);
    return face;
  }

   // Sizes of every face except the outer one (the one that uses vS -> vW).
  static innerFaceSizes(sub, south, west) {
    const seen = new Set(), sizes = [];
    for (const [u, list] of sub) for (const v of list) {
      if (seen.has(u + '\u0000' + v)) continue;
      const f = RefinedCanonicalOrder.walk(sub, u, v);
      f.forEach((x, i) => seen.add(x + '\u0000' + f[(i + 1) % f.length]));
      const isOuter = f.some((x, i) => x === south && f[(i + 1) % f.length] === west);
      if (!isOuter) sizes.push(f.length);
    }
    return sizes;
  }
}

  // Node uses module.exports; the browser uses window.RefinedCanonicalOrder (REL.js looks for that name).
    if (typeof module !== 'undefined' && module.exports) module.exports = RefinedCanonicalOrder;
    if (typeof window !== 'undefined') window.RefinedCanonicalOrder = RefinedCanonicalOrder;
  //______________________________ Run from the terminal ______________________________

if (typeof require !== 'undefined' && require.main === module) {
  // Square N-E-S-W with two inside vertices A (left) and B (right), joined to each other.
  //        N
  //     /  |  \
  //   W -- A -- B -- E      (N and S are joined to both A and B)
  //     \  |  /
  //        S
  
  // Each list is the clockwise order of that vertex's neighbours (N on top). Lists are circular,
  // so which neighbour comes first doesn't matter.
  const rotation = new Map([
    ['N', ['E', 'B', 'A', 'W']],
    ['E', ['N', 'S', 'B']],
    ['S', ['W', 'A', 'B', 'E']],
    ['W', ['N', 'A', 'S']],
    ['A', ['N', 'B', 'S', 'W']],
    ['B', ['N', 'E', 'S', 'A']]
  ]);

  // Run the refined canonical order on this graph and print the results.
  const poles = { north: 'N', east: 'E', south: 'S', west: 'W' };
  const rco = new RefinedCanonicalOrder(rotation, poles);
  const { order, problems } = rco.compute();
  console.log('Order: ' + (order ? order.map((v, i) => `${i + 1}:${v}`).join('  ') : 'none'));
  [...problems, ...(order ? rco.checkOrder(order) : [])].forEach((p) => console.log('  ! ' + p));
  console.log(order && !problems.length && !rco.checkOrder(order).length ? 'Result: valid refined canonical order' : 'Result: problems found');
  
}

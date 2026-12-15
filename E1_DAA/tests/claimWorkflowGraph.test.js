
const assert = require("node:assert/strict");
const DirectedGraph = require("../algorithms/claimWorkflowGraph");

const graph = new DirectedGraph();

// Create workflow stages
["Submitted", "Review", "Correction", "Assessment", "Approved", "Closed"]
    .forEach(stage => graph.addVertex(stage));

// Create directed connections
graph.addEdge("Submitted", "Review");
graph.addEdge("Review", "Correction");
graph.addEdge("Review", "Assessment");
graph.addEdge("Assessment", "Approved");
graph.addEdge("Approved", "Closed");

// Test 1: DFS traversal
assert.deepEqual(
    graph.dfs("Submitted"),
    ["Submitted", "Review", "Correction", "Assessment", "Approved", "Closed"]
);

// Test 2: DFS from another starting stage
assert.deepEqual(
    graph.dfs("Assessment"),
    ["Assessment", "Approved", "Closed"]
);

// Test 3: Invalid starting vertex
assert.throws(
    () => graph.dfs("Unknown"),
    /Starting vertex does not exist/
);

// Test 4: Invalid edge
assert.throws(
    () => graph.addEdge("Unknown", "Review"),
    /Both vertices must exist/
);

console.log("All Directed Graph and DFS tests passed.");

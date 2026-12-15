
/*
 * Project: Vehicle Insurance Claim Management System
 * Engine: E1 - DAA
 * Algorithm: Directed Graph and DFS
 *
 * Purpose:
 * Represent directed connections between claim workflow stages
 * and traverse reachable stages using Depth-First Search.
 *
 * Time Complexity: O(V + E)
 * Space Complexity: O(V)
 *
 * V = Number of vertices
 * E = Number of directed edges
 */

class DirectedGraph {
    constructor() {
        this.adjacencyList = new Map();
    }

    // Add a workflow stage
    addVertex(vertex) {
        if (!this.adjacencyList.has(vertex)) {
            this.adjacencyList.set(vertex, []);
        }
    }

    // Add a directed connection between two stages
    addEdge(source, destination) {
        if (!this.adjacencyList.has(source) ||
            !this.adjacencyList.has(destination)) {
            throw new Error("Both vertices must exist in the graph.");
        }

        const neighbours = this.adjacencyList.get(source);

        if (!neighbours.includes(destination)) {
            neighbours.push(destination);
        }
    }

    // Perform Depth-First Search
    dfs(startVertex) {
        if (!this.adjacencyList.has(startVertex)) {
            throw new Error("Starting vertex does not exist.");
        }

        const visited = new Set();
        const traversalOrder = [];

        const visit = (vertex) => {
            visited.add(vertex);
            traversalOrder.push(vertex);

            for (const neighbour of this.adjacencyList.get(vertex)) {
                if (!visited.has(neighbour)) {
                    visit(neighbour);
                }
            }
        };

        visit(startVertex);

        return traversalOrder;
    }
}

module.exports = DirectedGraph;

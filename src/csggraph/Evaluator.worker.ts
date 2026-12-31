import { CsgGraph } from '@helpsl/csggraph';

/** CsgGraph in a worker: a request at a time, each answered with its number. A part can take a while: to stop one, end the worker. */

type Graph = Parameters<CsgGraph['evaluate']>[0];
type Options = Parameters<CsgGraph['evaluate']>[1];
export interface EvaluatorRequests {
  open: (wasm: string) => ReturnType<CsgGraph['operations']>;
  evaluate: (graph: Graph, options: Options) => ReturnType<CsgGraph['evaluate']>;
}
export type EvaluatorRequest = { [K in keyof EvaluatorRequests]: { id: number, method: K, args: Parameters<EvaluatorRequests[K]> } }[keyof EvaluatorRequests];
export type EvaluatorAnswer = { id: number, result: unknown } | { id: number, error: string };

const scope = self as unknown as { postMessage(message: EvaluatorAnswer): void };
let csg: CsgGraph;

const requests: { [K in keyof EvaluatorRequests]: (...args: Parameters<EvaluatorRequests[K]>) => ReturnType<EvaluatorRequests[K]> | Promise<ReturnType<EvaluatorRequests[K]>> } = {
  open: async (wasm) => {
    const response = await fetch(wasm);
    if (!response.ok)
      throw new Error(`its module is not there (${response.status})`);
    const bytes = await response.arrayBuffer(), [a, b] = new Uint8Array(bytes);
    // (compressed, unless the server has said so and the browser has undone it)
    csg = await CsgGraph.load(a === 0x1f && b === 0x8b ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : bytes);
    return csg.operations();
  },
  evaluate: (graph, options) => csg.evaluate(graph, options),
};

self.addEventListener('message', (event: MessageEvent<EvaluatorRequest>) => {
  const { id, method, args } = event.data;
  const run = requests[method] as (...given: unknown[]) => unknown;
  void (async () => {
    try {
      scope.postMessage({ id, result: await run(...args) });
    } catch (error) {
      scope.postMessage({ id, error: (error as Error).message });
    }
  })();
});

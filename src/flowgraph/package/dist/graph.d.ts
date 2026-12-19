export interface Vec {
    x: number;
    y: number;
}
export type ParamValue = number | boolean | string;
export interface FlowNode {
    id: string;
    type: string;
    x: number;
    y: number;
    params: Record<string, ParamValue>;
}
export interface PinRef {
    node: string;
    pin: string;
}
export interface FlowEdge {
    id: string;
    from: PinRef;
    to: PinRef;
}
export interface FlowGraph {
    nodes: FlowNode[];
    edges: FlowEdge[];
}
export declare const emptyGraph: () => FlowGraph;
export type Commit = 'now' | 'later' | 'none';
export type TraceEvent = {
    kind: 'node';
    node: string;
} | {
    kind: 'edge';
    edge: string;
} | {
    kind: 'error';
    node?: string;
    message: string;
};

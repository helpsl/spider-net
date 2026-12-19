import type { FlowGraph, FlowNode, ParamValue, TraceEvent } from './graph';
import type { NodeSpec } from './spec';
export declare const MAX_STEPS = 500;
export declare const MAX_DATA_DEPTH = 32;
export interface BaseCtx<V = unknown> {
    node: FlowNode;
    entry: string;
    input(name: string): V;
    param(name: string): ParamValue;
    state: Record<string, number | boolean>;
    vars: Record<string, number>;
    setOutput(name: string, value: V): void;
    error(message: string): void;
    now(): number;
    random(): number;
}
export type RunResult = string | string[] | null | {
    delayMs: number;
    pin: string;
};
export interface NodeDef<C = BaseCtx<any>, E = never> extends NodeSpec {
    match?(node: FlowNode, ev: E): {
        pin: string;
        values: Record<string, unknown>;
    } | null;
    run?(ctx: C): RunResult;
    evaluate?(ctx: C): Record<string, unknown>;
    check?(node: FlowNode): string | null;
}
export interface EngineState {
    vars: Record<string, number>;
    nodes: Record<string, Record<string, number | boolean>>;
}
export interface EngineOptions<C> {
    state?: EngineState;
    trace?(e: TraceEvent): void;
    now?(): number;
    random?(): number;
    schedule?(fn: () => void, ms: number): void;
    extend?(base: BaseCtx<any>): C;
}
export declare class FlowEngine<C extends BaseCtx<any> = BaseCtx, E = never> {
    private nodes;
    private outgoing;
    private incoming;
    readonly state: EngineState;
    private defs;
    private opts;
    private trace;
    constructor(graph: FlowGraph, defs: Record<string, NodeDef<C, E>>, opts?: EngineOptions<C>);
    dispatch(ev: E): void;
    start(nodeId: string, pins: string[], values?: Record<string, unknown>): void;
    read(nodeId: string, pin: string): unknown;
    private targets;
    private execute;
    private pull;
    private ctx;
}

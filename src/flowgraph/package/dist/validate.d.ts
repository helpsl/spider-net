import type { FlowGraph, FlowNode } from './graph';
import { type NodeSpec, type ParamDef } from './spec';
export interface Issue {
    level: 'error' | 'warning';
    message: string;
    node?: string;
    edge?: string;
}
export interface ValidateOptions {
    entityIssue?(value: string, param: ParamDef & {
        kind: 'entity';
    }, spec: NodeSpec): string | null;
}
type Checked = NodeSpec & {
    check?(node: FlowNode): string | null;
};
export declare function validateGraph(graph: FlowGraph, specs: Record<string, Checked>, opts?: ValidateOptions): Issue[];
export {};

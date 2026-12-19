import type { Commit, FlowGraph } from '../graph';
import { type NodeSpec, type PinType } from '../spec';
import type { Tracer } from '../tracer';
import type { Issue } from '../validate';
export interface EntityGroup {
    kind: string;
    label: string;
    items: {
        value: string;
        name: string;
    }[];
}
export interface EntityProvider {
    groups(kinds: string[]): EntityGroup[];
    known(value: string): boolean;
}
export interface FlowEditorProps {
    graph: FlowGraph;
    specs: NodeSpec[];
    issues: Issue[];
    onChange(graph: FlowGraph, commit: Commit): void;
    tracer: Tracer;
    pinColors?: Record<PinType, string>;
    entities?: EntityProvider;
    pinValues?: Record<string, unknown>;
}
export declare function formatPinValue(v: unknown): string;
export declare const DEFAULT_PIN_COLORS: Record<PinType, string>;
export declare function FlowEditor({ graph, specs, issues, onChange, tracer, pinColors, entities, pinValues }: FlowEditorProps): import("react").JSX.Element;

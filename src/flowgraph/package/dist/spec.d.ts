import type { FlowNode, ParamValue } from './graph';
export type Category = 'event' | 'flow' | 'data' | 'action';
export type PinType = string;
export declare const EXEC = "exec";
export interface PinDef {
    name: string;
    type: PinType;
    label?: string;
}
export type ParamDef = {
    name: string;
    label?: string;
    kind: 'entity';
    entities: string[];
} | {
    name: string;
    label?: string;
    kind: 'number';
    default: number;
    min?: number;
    step?: number;
} | {
    name: string;
    label?: string;
    kind: 'string';
    default: string;
    placeholder?: string;
} | {
    name: string;
    label?: string;
    kind: 'bool';
    default: boolean;
} | {
    name: string;
    label?: string;
    kind: 'enum';
    options: string[];
    default: string;
};
export interface NodeSpec {
    type: string;
    title: string;
    category: Category;
    description: string;
    inputs: PinDef[];
    outputs: PinDef[];
    params: ParamDef[];
}
export type SpecMap = Record<string, NodeSpec>;
export declare const specMap: <S extends NodeSpec>(list: S[]) => Record<string, S>;
export declare function defaultParams(def: NodeSpec): Record<string, ParamValue>;
export declare function findPin(def: NodeSpec, name: string, dir: 'in' | 'out'): PinDef | undefined;
export declare function toSpec(def: NodeSpec): NodeSpec;
export type { FlowNode };

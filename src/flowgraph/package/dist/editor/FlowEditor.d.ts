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
export interface FlowEditorOptions {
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
export declare class FlowEditor {
    /** The editor's own element (.flow-editor), appended to the parent it was made in. */
    readonly element: HTMLDivElement;
    private o;
    private defs;
    private issuesByNode;
    private badEdges;
    private view;
    private selected;
    private selectedEdge;
    private pending;
    private menu;
    private menuEl;
    private issueCursor;
    private world;
    private svg;
    private svgDefs;
    private defsKey;
    private pendingPath;
    private toolbar;
    private fitButton;
    private issuesButton;
    private legend;
    private legendKey;
    private menuShown;
    private empty;
    private nodes;
    private edges;
    private unsubscribe;
    private drags;
    constructor(parent: HTMLElement, options: FlowEditorOptions);
    /** Changes what the editor shows (e.g. the graph the host got from onChange), and redraws. */
    update(options: Partial<FlowEditorOptions>): void;
    /** Stops the editor (its listeners, a drag under way, the tracer) and removes its element. */
    destroy(): void;
    private subscribe;
    private derive;
    private color;
    private toWorld;
    private pinEl;
    private anchorPos;
    private setView;
    private setMenu;
    private edit;
    private setParam;
    private deleteSelection;
    private connect;
    private addNode;
    private drag;
    private startPan;
    private startNodeDrag;
    private startWire;
    private openMenuAt;
    private centerOn;
    private gotoNextIssue;
    private render;
    private edgeType;
    private renderDefs;
    private renderEdges;
    private layoutWires;
    private renderNodes;
    private buildNode;
    private pinDot;
    private paramEditor;
    private patchNode;
    private patchEntitySelect;
    private renderToolbar;
    private renderMenu;
}

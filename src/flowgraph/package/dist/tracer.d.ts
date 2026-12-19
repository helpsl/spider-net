import type { TraceEvent } from './graph';
export interface Tracer {
    emit(e: TraceEvent): void;
    subscribe(fn: (e: TraceEvent) => void): () => void;
}
export declare function createTracer(): Tracer;

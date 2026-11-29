import * as Context from "../Context.ts";
import * as Duration from "../Duration.ts";
import * as Effect from "../Effect.ts";
import * as Headers from "../http/Headers.ts";
import type { HttpBody } from "../http/HttpBody.ts";
import * as HttpClient from "../http/HttpClient.ts";
import * as Layer from "../Layer.ts";
import * as Scope from "../Scope.ts";
import type { Concurrency } from "../Types.ts";
declare const Flusher_base: Context.ServiceClass<Flusher, "effect/observability/OtlpExporter/Flusher", {
    /**
     * Drains all registered exporters concurrently and cannot fail.
     *
     * **Details**
     *
     * Each exporter runs up to its configured `concurrency` exports at a time.
     * `flush` waits for every export already in flight when called to settle and
     * drains items accepted before the call (items pushed while a flush is
     * running may be included in a batch, but `flush` does not wait for them).
     * Interrupting `flush` only stops the wait without cancelling in-flight
     * exports or dropping queued items.
     *
     * There is no built-in timeout; use `Effect.timeoutOption` to bound the
     * operation. Exporters in their 60-second `disabledUntil` window start no new
     * exports while still awaiting any export already in flight.
     *
     * **Example** (Flushing exporters)
     *
     * ```ts import.meta.vitest
     * import { Effect } from "effect"
     * import { OtlpExporter } from "effect/observability"
     *
     * const program = Effect.gen(function*() {
     *   const flusher = yield* OtlpExporter.Flusher
     *   yield* flusher.flush
     *   return "flushed"
     * }).pipe(Effect.provide(OtlpExporter.layerFlusher))
     *
     * await Effect.runPromise(program) // => "flushed"
     * ```
     */
    readonly flush: Effect.Effect<void>;
    readonly register: (run: Effect.Effect<void>) => Effect.Effect<void, never, Scope.Scope>;
}>;
/**
 * Registry of exporter flush operations, used to manually drain buffered
 * telemetry before the surrounding scope closes.
 *
 * **Details**
 *
 * Every exporter created by `make` registers its flush operation here, so a
 * single `flush` drains all signals sharing the registry concurrently while
 * each exporter respects its own `concurrency` limit. For each exporter,
 * `flush` returns once every export already in flight when it was called has
 * settled and every item accepted before the call has been sent or discarded by
 * a failed export (or after one fresh snapshot settles when `exportEmpty` is
 * enabled). `flush` cannot fail and respects each exporter's temporary-disable
 * window. Wrap it with `Effect.timeoutOption` to bound its duration at the call
 * site.
 *
 * @stability unstable
 * @category services
 * @since 4.0.0
 */
export declare class Flusher extends Flusher_base {
}
/**
 * Provides a `Flusher` backed by a fresh registry.
 *
 * **Details**
 *
 * This is intentionally a single module-level constant rather than a factory:
 * layer memoization is keyed by layer instance, so every signal layer
 * referencing this same constant shares one registry per layer build, and one
 * `flush` drains traces, logs and metrics together. A factory returning a new
 * layer per call would silently create one registry per signal.
 *
 * Registration is scoped — an exporter is removed from the registry when its
 * own scope closes. Flushing with an empty registry is a no-op.
 *
 * For each registered exporter, `flush` awaits all exports already in flight
 * when it was called and drains every item accepted before the call (or sends
 * one fresh snapshot when `exportEmpty` is enabled). Interrupting `flush` only
 * stops waiting and does not cancel in-flight exports or drop queued items.
 *
 * @stability unstable
 * @category layers
 * @since 4.0.0
 */
export declare const layerFlusher: Layer.Layer<Flusher>;
/**
 * Creates a scoped OTLP batch exporter.
 *
 * **Details**
 *
 * The exporter buffers pending pushed items up to `maxQueueSize` (dropping new
 * arrivals on overflow and notifying `onDrop`), sends FIFO batches of at most
 * `maxBatchSize` with up to `concurrency` exports (including retries) in flight
 * at a time, temporarily disables exporting after unhandled failures, and
 * drains remaining items during scope finalization up to `shutdownTimeout`.
 * `maxQueueSize` bounds only pending queued items, not batches already in
 * flight.
 *
 * The export interval starts with the first push and stops once an export
 * empties the buffer, so an idle exporter keeps no timer pending. With
 * `exportEmpty` and batching disabled, it exports on every interval instead.
 *
 * Optional gzip compression uses `HttpClientRequest.compressBody` before the
 * retry loop, so retries reuse the compressed bytes. Bodies smaller than 1KB
 * remain uncompressed. Compression requires runtime `CompressionStream` support;
 * compression failures follow the same temporary-disable behavior as transport
 * failures and do not fail flushing or shutdown.
 *
 * @stability unstable
 * @category constructors
 * @since 4.0.0
 */
export declare const make: (options: {
    readonly url: string;
    readonly headers: Headers.Input | undefined;
    /** Gzip uses the default 1KB minimum body size; smaller batches remain uncompressed. */
    readonly compression?: "gzip" | "none" | undefined;
    readonly label: string;
    readonly exportInterval: Duration.Input;
    readonly maxBatchSize: number | "disabled";
    /**
     * Maximum number of pending items buffered in the queue. Does not count
     * items already dequeued into in-flight export batches. New items pushed
     * while the queue is full are dropped and reported to `onDrop`.
     *
     * Defaults to `2048` (or `maxBatchSize` if larger).
     */
    readonly maxQueueSize?: number | undefined;
    /**
     * Maximum number of export requests (including retries) allowed in flight
     * concurrently, or `"unbounded"` for no limit.
     *
     * Defaults to `4`.
     */
    readonly concurrency?: Concurrency | undefined;
    /**
     * Synchronous callback invoked when items are dropped due to queue overflow.
     */
    readonly onDrop?: ((count: number) => void) | undefined;
    readonly exportEmpty?: boolean | undefined;
    readonly body: (data: Array<any>) => readonly [body: HttpBody, onSuccess: Effect.Effect<void>];
    readonly shutdownTimeout: Duration.Input;
}) => Effect.Effect<{
    readonly push: (data: unknown) => void;
}, never, Flusher | HttpClient.HttpClient | Scope.Scope>;
export {};
//# sourceMappingURL=OtlpExporter.d.ts.map
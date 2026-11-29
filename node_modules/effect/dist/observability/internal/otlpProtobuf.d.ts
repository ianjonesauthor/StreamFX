/**
 * OTLP Protobuf encoding for traces, metrics, and logs.
 *
 * Writes the messages of https://github.com/open-telemetry/opentelemetry-proto
 * with a `ProtobufWriter`. Each `write*` function writes the fields of one
 * message and returns the writer, so nested messages chain:
 * `writeStatus(w.tag(15, LEN).fork(), status).join()`.
 */
export {};
//# sourceMappingURL=otlpProtobuf.d.ts.map
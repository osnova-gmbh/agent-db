import {
  context as otelContext,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
  type TextMapGetter,
  type TextMapSetter,
} from '@opentelemetry/api';
import {
  W3CTraceContextPropagator,
  ExportResultCode,
  type ExportResult,
} from '@opentelemetry/core';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  TracerProvider,
  type ReadableSpan,
  type SpanExporter,
} from '@opentelemetry/sdk-trace';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { parseTraceparent, type MessageTracer, type SpanAttributes } from '@agentdb/application';

/** The `tracing` block of the host settings; the same two keys configure the gateway. */
export interface TracingSettings {
  endpoint: string | null;
  sampleRatio: number;
}

export function parseTracingSettings(value: unknown): TracingSettings | undefined {
  if (value === undefined) return undefined;
  const record = (value ?? {}) as Record<string, unknown>;
  if (
    typeof value !== 'object' ||
    value === null ||
    Object.keys(record).some((key) => key !== 'endpoint' && key !== 'sampleRatio')
  )
    throw new Error('tracing settings must contain only endpoint and sampleRatio');
  const ratio = record['sampleRatio'];
  if (typeof ratio !== 'number' || !(ratio > 0 && ratio <= 1))
    throw new Error('tracing.sampleRatio must be above 0 and at most 1');
  const endpoint = record['endpoint'];
  if (endpoint !== null) {
    if (typeof endpoint !== 'string') throw new Error('tracing.endpoint must be a URL or null');
    const url = new URL(endpoint);
    if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname))
      throw new Error('tracing.endpoint must be plain http on a literal loopback address');
  }
  return { endpoint: endpoint as string | null, sampleRatio: ratio };
}

const getter: TextMapGetter<Record<string, string>> = {
  keys: (carrier) => Object.keys(carrier),
  get: (carrier, key) => carrier[key],
};
const setter: TextMapSetter<Record<string, string>> = {
  set: (carrier, key, value) => {
    carrier[key] = value;
  },
};

/** Counts failed exports; export never delays or fails a request or a delivery. */
class CountingExporter implements SpanExporter {
  errors = 0;
  constructor(private readonly inner: SpanExporter) {}
  export(spans: ReadableSpan[], done: (result: ExportResult) => void): void {
    try {
      this.inner.export(spans, (result) => {
        if (result.code !== ExportResultCode.SUCCESS) this.errors++;
        done(result);
      });
    } catch {
      this.errors++;
      done({ code: ExportResultCode.FAILED });
    }
  }
  shutdown(): Promise<void> {
    return this.inner.shutdown();
  }
  forceFlush(): Promise<void> {
    return this.inner.forceFlush?.() ?? Promise.resolve();
  }
}

export interface HostTracing {
  tracer: MessageTracer;
  exportErrors(): number;
  /** Flushes queued spans within the given time, never longer. */
  shutdown(timeoutMs: number): Promise<void>;
}

/**
 * The message host's OpenTelemetry SDK: W3C Trace Context only (no tracestate or baggage
 * is forwarded), the gateway's sampling decision followed through the parent, and OTLP over
 * HTTP through a bounded queue. With `endpoint: null` spans still exist so IDs propagate,
 * and nothing is exported.
 */
export function startHostTracing(settings: TracingSettings | undefined): HostTracing {
  const ratio = settings?.sampleRatio ?? 1;
  const exporter =
    settings?.endpoint !== undefined && settings.endpoint !== null
      ? new CountingExporter(new OTLPTraceExporter({ url: settings.endpoint, timeoutMillis: 5000 }))
      : undefined;
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ 'service.name': 'agentdb-message-host' }),
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(ratio) }),
    spanProcessors: exporter
      ? [
          new BatchSpanProcessor({
            exporter,
            maxQueueSize: 2048,
            maxExportBatchSize: 256,
            scheduledDelayMillis: 1000,
            exportTimeoutMillis: 5000,
          }),
        ]
      : [],
  });
  const tracer = provider.getTracer('agentdb-message-host');
  const propagator = new W3CTraceContextPropagator();
  const messageTracer: MessageTracer = {
    start(name, parent, attributes) {
      const carrier: Record<string, string> = {};
      if (parseTraceparent(parent)) carrier['traceparent'] = parent!;
      const parentContext = propagator.extract(ROOT_CONTEXT, carrier, getter);
      const span = tracer.startSpan(
        name,
        {
          kind: name === 'message.deliver' ? SpanKind.CLIENT : SpanKind.SERVER,
          ...(attributes ? { attributes } : {}),
        },
        parentContext,
      );
      const out: Record<string, string> = {};
      propagator.inject(trace.setSpan(otelContext.active(), span), out, setter);
      const traceparent = out['traceparent'] ?? '';
      return {
        traceparent,
        traceId: span.spanContext().traceId,
        end(extra?: SpanAttributes, failed?: boolean) {
          try {
            if (extra) span.setAttributes(extra);
            if (failed) span.setStatus({ code: SpanStatusCode.ERROR });
            span.end();
          } catch {
            /* Tracing never fails a request or a delivery. */
          }
        },
      };
    },
  };
  return {
    tracer: messageTracer,
    exportErrors: () => exporter?.errors ?? 0,
    async shutdown(timeoutMs) {
      await Promise.race([
        provider.shutdown().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs).unref()),
      ]);
    },
  };
}

export type ShutdownHandler = () => void | Promise<void>;
export type RuntimeServiceKind = 'api' | 'coordinator';

export type LifecycleEventName = 'startup' | 'shutdown';

export type LifecycleEvent = {
  event: LifecycleEventName;
  service: RuntimeServiceKind;
  state: 'running' | 'stopped';
  serving: false;
};

export function formatLifecycleEvent(event: LifecycleEvent): string {
  return JSON.stringify(event);
}

export function emitLifecycleEvent(
  event: LifecycleEvent,
  stream: { write(chunk: string): void } = process.stdout,
): void {
  stream.write(`${formatLifecycleEvent(event)}\n`);
}

export function installProcessShutdown(
  onStop: ShutdownHandler,
  signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'],
  proc: NodeJS.Process = process,
): () => void {
  const wrapped = (): void => {
    void Promise.resolve(onStop());
  };
  for (const signal of signals) {
    proc.once(signal, wrapped);
  }
  return () => {
    for (const signal of signals) {
      proc.off(signal, wrapped);
    }
  };
}

export function runProcessShell(options: {
  service: RuntimeServiceKind;
  hold?: boolean;
  onStop?: ShutdownHandler;
  proc?: NodeJS.Process;
  stdout?: { write(chunk: string): void };
}): () => void {
  const proc = options.proc ?? process;
  const stdout = options.stdout ?? proc.stdout;
  emitLifecycleEvent(
    { event: 'startup', service: options.service, state: 'running', serving: false },
    stdout,
  );

  let keepAlive: ReturnType<typeof setInterval> | undefined;
  if (options.hold) {
    keepAlive = setInterval(() => undefined, 1 << 30);
  }

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    stopped = true;
    if (keepAlive) {
      clearInterval(keepAlive);
      keepAlive = undefined;
    }
    await options.onStop?.();
    emitLifecycleEvent(
      { event: 'shutdown', service: options.service, state: 'stopped', serving: false },
      stdout,
    );
    proc.exitCode = 0;
    if (options.hold) {
      proc.exit(0);
    }
  };

  const onIpc = (message: unknown): void => {
    if (message === 'shutdown') {
      void stop();
    }
  };
  proc.on('message', onIpc);

  const uninstall = installProcessShutdown(
    () => {
      void stop();
    },
    ['SIGTERM', 'SIGINT'],
    proc,
  );
  return () => {
    uninstall();
    proc.off('message', onIpc);
  };
}

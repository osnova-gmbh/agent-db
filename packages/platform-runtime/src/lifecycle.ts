import type { RuntimeServiceKind } from './roles.js';

export type ShutdownHandler = () => void | Promise<void>;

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

export async function runProcessShell(options: {
  service: RuntimeServiceKind;
  hold?: boolean;
  onStart?: ShutdownHandler;
  onStop?: ShutdownHandler;
  proc?: NodeJS.Process;
  stdout?: { write(chunk: string): void };
}): Promise<() => void> {
  const proc = options.proc ?? process;
  const stdout = options.stdout ?? proc.stdout;

  let keepAlive: ReturnType<typeof setInterval> | undefined;
  if (options.hold) {
    keepAlive = setInterval(() => undefined, 1 << 30);
  }

  let stopped = false;
  let uninstall = (): void => undefined;
  const stop = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    stopped = true;
    let exitCode = 0;
    try {
      await options.onStop?.();
    } catch {
      exitCode = 1;
    } finally {
      emitLifecycleEvent(
        { event: 'shutdown', service: options.service, state: 'stopped', serving: false },
        stdout,
      );
      uninstall();
      proc.off('message', onIpc);
      if (keepAlive) {
        clearInterval(keepAlive);
        keepAlive = undefined;
      }
      proc.exitCode = exitCode;
    }
  };

  const onIpc = (message: unknown): void => {
    if (message === 'shutdown') {
      void stop();
    }
  };
  proc.on('message', onIpc);

  uninstall = installProcessShutdown(
    () => {
      void stop();
    },
    ['SIGTERM', 'SIGINT'],
    proc,
  );
  try {
    await options.onStart?.();
  } catch (error) {
    uninstall();
    proc.off('message', onIpc);
    if (keepAlive) {
      clearInterval(keepAlive);
    }
    throw error;
  }
  if (stopped) {
    return () => undefined;
  }
  emitLifecycleEvent(
    { event: 'startup', service: options.service, state: 'running', serving: false },
    stdout,
  );
  return () => {
    uninstall();
    proc.off('message', onIpc);
  };
}

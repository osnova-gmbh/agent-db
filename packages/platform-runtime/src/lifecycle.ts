export type ShutdownHandler = () => void | Promise<void>;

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

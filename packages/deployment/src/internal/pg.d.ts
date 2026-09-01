declare module 'pg' {
  export type ClientConfig = {
    host?: string;
    port?: number;
    database?: string;
    user?: string;
    password?: string;
  };

  export class Client {
    constructor(config?: ClientConfig);
    connect(): Promise<void>;
    query(text: string): Promise<{ rows: Record<string, unknown>[] }>;
    end(): Promise<void>;
  }

  const pg: { Client: typeof Client };
  export default pg;
}

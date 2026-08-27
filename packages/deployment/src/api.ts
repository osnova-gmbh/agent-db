import { createApi, type ApiFactoryOptions, type ApiServer } from '@agentdb/api';
/** Deployment composition root: configuration and credential wiring belong here. */
export function composeApi(options: ApiFactoryOptions): ApiServer {
  return createApi(options);
}

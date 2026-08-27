import {
  createCoordinator,
  type Coordinator,
  type CoordinatorFactoryOptions,
} from '@agentdb/coordinator';
/** Deployment composition root: configuration and credential wiring belong here. */
export function composeCoordinator(options: CoordinatorFactoryOptions): Coordinator {
  return createCoordinator(options);
}

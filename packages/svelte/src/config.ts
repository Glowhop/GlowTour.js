import type {
  BuiltinAction,
  ConfigValidationIssue,
  LifecycleActionRef as CoreLifecycleActionRef,
  StepActionRef as CoreStepActionRef,
  StepConfig as CoreStepConfig,
  StepHookActionRef as CoreStepHookActionRef,
  TargetEventConfig as CoreTargetEventConfig,
  WorkflowConfig as CoreWorkflowConfig,
  WorkflowDefinitionFromConfig as CoreWorkflowDefinitionFromConfig,
  CreateWorkflowFromConfigOptions,
  ValidateWorkflowConfigOptions,
} from "@glowhop/core-tour/config";
import {
  ConfigValidationError,
  createWorkflowFromConfig as createCoreWorkflowFromConfig,
  validateWorkflowConfig as validateCoreWorkflowConfig,
} from "@glowhop/core-tour/config";
import type { SvelteTourContent } from "./glow-tour.js";

export type {
  BuiltinAction,
  ConfigValidationIssue,
  CreateWorkflowFromConfigOptions,
  ValidateWorkflowConfigOptions,
};
export { ConfigValidationError };

/** Svelte workflow config: `WorkflowConfig` pre-bound to `SvelteTourContent`. */
export type WorkflowConfig = CoreWorkflowConfig<SvelteTourContent>;
/** Svelte step config: `StepConfig` pre-bound to `SvelteTourContent`. */
export type StepConfig = CoreStepConfig<SvelteTourContent>;
/** Svelte target event config: `TargetEventConfig` pre-bound to `SvelteTourContent`. */
export type TargetEventConfig = CoreTargetEventConfig<SvelteTourContent>;
/** Svelte step action reference: `StepActionRef` pre-bound to `SvelteTourContent`. */
export type StepActionRef = CoreStepActionRef<SvelteTourContent>;
/** Svelte step hook reference: `StepHookActionRef` pre-bound to `SvelteTourContent`. */
export type StepHookActionRef = CoreStepHookActionRef<SvelteTourContent>;
/** Svelte lifecycle action reference: `LifecycleActionRef` pre-bound to `SvelteTourContent`. */
export type LifecycleActionRef = CoreLifecycleActionRef<SvelteTourContent>;
/** Svelte workflow definition produced from config, pre-bound to `SvelteTourContent`. */
export type WorkflowDefinitionFromConfig = CoreWorkflowDefinitionFromConfig<SvelteTourContent>;

/**
 * Builds a Svelte `WorkflowDefinition` from a JSON-serializable config, pre-bound to
 * `SvelteTourContent` so the result is accepted by `createGlowTour().start(...)` with no generic
 * and no cast.
 * @param config The parsed JSON (or equivalent plain object) to build from.
 * @param options Options; see `CreateWorkflowFromConfigOptions`.
 * @throws {ConfigValidationError} When the config is invalid.
 * @returns A frozen `WorkflowDefinition` with `.source` attached.
 */
export function createWorkflowFromConfig(
  config: unknown,
  options: CreateWorkflowFromConfigOptions = {},
): WorkflowDefinitionFromConfig {
  return createCoreWorkflowFromConfig<SvelteTourContent>(config, options);
}

/**
 * Validates and narrows an unknown value to a Svelte `WorkflowConfig`.
 * @param config The parsed JSON (or equivalent plain object) to validate.
 * @param options Validation options; see `ValidateWorkflowConfigOptions`.
 * @throws {ConfigValidationError} When one or more issues are found.
 * @returns The same value, narrowed to `WorkflowConfig`.
 */
export function validateWorkflowConfig(
  config: unknown,
  options: ValidateWorkflowConfigOptions = {},
): WorkflowConfig {
  return validateCoreWorkflowConfig<SvelteTourContent>(config, options);
}

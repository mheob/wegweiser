// What an execution, or a checked week, found. Apart from both, which need it.

const EXECUTION_RESULTS = ['no_findings', 'defect'] as const;
type ExecutionResult = (typeof EXECUTION_RESULTS)[number];

export type { ExecutionResult };
export { EXECUTION_RESULTS };

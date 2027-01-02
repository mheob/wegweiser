import type { ExecutionResult, MessageKey } from '@wegweiser/shared';

const RESULT_KEYS: Readonly<Record<ExecutionResult, MessageKey>> = {
	defect: 'maintenance.record.defect',
	no_findings: 'maintenance.record.noFindings',
};

export { RESULT_KEYS };

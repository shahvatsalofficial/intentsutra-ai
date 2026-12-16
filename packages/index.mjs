// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Small public surface. Zero runtime dependencies. No build step.
import {buildRequirement} from './core/requirements.mjs';

export function parse(input, opts) {
  return buildRequirement(input, input && typeof input === 'object' ? input.id : undefined, opts).rec;
}

export {ingest} from './core/registry.mjs';
export {runAudit as audit, verifyAuditReport as verifyReport} from './core/assurance.mjs';
export {trace} from './core/trace.mjs';

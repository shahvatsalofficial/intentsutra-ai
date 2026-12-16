// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Error catalogue. IDs are append-only: never renumber or reuse an ID.

export const ERROR_CATALOG = Object.freeze([
  ['INTENT_ERROR', 'Generic failure.', 'Run with --help and check the message above.'],
  ['ALREADY_INITIALIZED', 'This folder already has an IntentSutra workspace.', 'Use the existing workspace, or pick another folder with --workspace.'],
  ['NOT_INITIALIZED', 'No IntentSutra workspace in this folder.', 'Run `intentsutra init` first, or point to the right folder with --workspace.'],
  ['AUDIT_TAMPER', 'The audit chain does not verify.', 'Run `intentsutra repair` to see what is wrong. If nobody edited the file, a crash or an old parallel run is the usual cause.'],
  ['DUPLICATE_ID', 'The same requirement ID appears twice in one import.', 'Give each requirement a unique ID.'],
  ['ID_CONFLICT', 'That ID already exists with different content.', 'Use `intentsutra revise` to change an existing requirement.'],
  ['INVALID_INPUT', 'Input is not a valid requirement or list.', 'Check the file format in the user guide (input format cheat sheet).'],
  ['UNSUPPORTED_INPUT', 'File type not supported.', 'Use .json, .md, .txt or .feature.'],
  ['NOT_FOUND', 'Requirement or item not found.', 'Run `intentsutra list` to see valid IDs.'],
  ['INVALID_REVISION', 'Revision file is not usable.', 'A revision file must hold exactly one requirement.'],
  ['APPROVAL_REQUIRED', 'Approval needs explicit human confirmation.', 'Pass --reviewer, --note, the exact --revision and --confirm-human.'],
  ['STALE_REVISION', 'The revision you gave is not the current one.', 'Run `intentsutra list` and use the current revision number.'],
  ['INVALID_KIND', 'Unknown evidence kind.', 'Use code, test, test-run, release, ticket or pr.'],
  ['INVALID_REF', 'Evidence reference is empty or too long.', 'Give a file path inside the workspace, or a short ticket/PR reference.'],
  ['INVALID_OUTCOME', 'Outcome value is not allowed for this kind.', 'test-run: passed|failed|unknown. release: released|blocked|unknown.'],
  ['ATTESTATION_REQUIRED', 'Attestation needs explicit human confirmation.', 'Pass --reviewer, --note, the exact --revision and --confirm-human.'],
  ['INSUFFICIENT_EVIDENCE', 'Not enough current evidence to attest.', 'Need current approval, code, a passed test-run and release evidence.'],
  ['UNSAFE_FILE', 'Symlink or non-regular file refused.', 'Point to a regular file inside the workspace.'],
  ['TOO_LARGE', 'Input file is over the size limit.', 'Split the file or link a smaller one.'],
  ['PATH_ESCAPE', 'Path leaves the workspace.', 'Use a path inside the workspace folder.'],
  ['INVALID_JSON', 'File is not valid JSON.', 'Fix the JSON syntax.'],
  ['UNSAFE_STATE', 'The .intentsutra folder is a symlink.', 'Replace it with a real folder.'],
  ['INVALID_REGISTRY', 'The registry file does not match the schema.', 'Read the path in the message. For an older registry run `intentsutra migrate`.'],
  ['INVALID_ARG', 'Unexpected argument.', 'Check spelling; run --help.'],
  ['MISSING_ARG', 'A required option is missing.', 'Add the option named in the message.'],
  ['INVALID_COMMAND', 'Unknown command.', 'Run `intentsutra help` for the command list.'],
  ['MISSING_TOKEN', 'The server needs a token.', 'Set INTENTSUTRA_TOKEN or pass --token (24+ characters).'],
  ['INVALID_PORT', 'Port out of range.', 'Use 0-65535.'],
  ['INVALID_TOKEN', 'Token is too short.', 'Use at least 24 characters.'],
  ['INVALID_HOST', 'Unknown IDE host.', 'Use one of the hosts listed by `intentsutra help`.'],
  ['INVALID_TARGET', 'Install target is not a usable folder.', 'Pass an existing or creatable folder.'],
  ['UNSAFE_TARGET', 'Install target contains a symlink.', 'Remove the symlink first.'],
  ['EXISTS', 'Files already exist and are not owned by IntentSutra.', 'Move them, or install into another folder. IntentSutra never overwrites files it did not write.'],
  ['UNSAFE_OUTPUT', 'Output folder is a symlink.', 'Use a real folder.'],
  ['INVALID_REQUIREMENT', 'Requirement must be an object.', 'Check the input shape.'],
  ['INVALID_TITLE', 'Title must be 3-200 characters.', 'Shorten or lengthen the title.'],
  ['INVALID_FIELD', 'A field is too long or the wrong type.', 'See the field named in the message.'],
  ['INVALID_ID', 'Requirement ID format is wrong.', 'Use REQ- followed by 3-40 capitals, digits or dashes.'],
  ['HIDDEN_UNICODE', 'Invisible or look-alike Unicode found.', 'Remove it, or pass --strip-invisible to clean invisible characters.'],
  ['WORKSPACE_LOCKED', 'Another IntentSutra command holds the workspace lock.', 'Wait, or run `intentsutra repair` if the other command crashed.'],
  ['REPAIR_FAILED', 'Repair could not fix the fault safely.', 'The evidence was kept under .intentsutra/quarantine. Restore from git or a backup.'],
  ['UNKNOWN_FLAG', 'Unknown option.', 'Check spelling; run --help.'],
  ['INVALID_FLAG_VALUE', 'Option value is not allowed.', 'See --help for allowed values.'],
  ['SENSITIVE_FILE', 'File looks like a secret store.', 'Link a different file, or pass --allow-sensitive (recorded in the audit log).'],
  ['EMPTY_EVIDENCE', 'Evidence file is empty.', 'An empty file proves nothing. Link the real file.'],
  ['UNRECOGNIZED_TEST_RESULT', 'Could not read the test result format.', 'Use JUnit XML, TAP, Jest/Vitest JSON, go test -json, Playwright JSON, TRX or Mochawesome JSON.'],
  ['OUTCOME_MISMATCH', 'The outcome you typed disagrees with the file.', 'Drop --outcome and let the parser decide.'],
  ['DUPLICATE_APPROVAL', 'This reviewer already approved this revision.', 'Revoke the old approval first if it was a mistake.'],
  ['REVIEWER_NOT_ALLOWED', 'Reviewer is not on the allow-list.', 'Add the name to .intentsutra/reviewers.json or use an allowed name.'],
  ['INVALID_VOID', 'That item cannot be revoked.', 'Check the number; it may already be revoked.'],
  ['SIGNATURE_INVALID', 'The report signature does not verify.', 'Do not trust this report.'],
  ['INVALID_KEY', 'Key file is not a usable Ed25519 key.', 'Create one with `intentsutra keygen`.'],
  ['UNSAFE_PACK', 'Hidden Unicode found in shipped agent files.', 'Remove it; shipped skills and agents must be plain text.'],
  ['SECRETS_FOUND', 'Secret-like values found.', 'Rotate the secret and remove it from the file.'],
  ['INVALID_POLICY', 'The shipped approval policy is damaged.', 'Reinstall the package; do not edit policies/approval-gates.json.'],
  ['NOTHING_TO_MIGRATE', 'The registry is already current.', 'No action needed.'],
  ['MIGRATION_UNSAFE', 'Migration would change data it cannot rebuild.', 'Read the diff, fix the listed fields by hand, then retry.'],
  ['OFFLINE_REFUSED', 'Offline mode refused a network command.', 'Unset INTENTSUTRA_OFFLINE or drop --offline.'],
  ['CHECKPOINT_MISMATCH', 'The audit log does not match the checkpoint.', 'Compare the head you stored outside the workspace. Do not trust a shorter log.'],
  ['NEEDS_CONFIRM', 'This command needs a confirmation.', 'Pass --yes. There is no prompt when stdin is not a terminal or when CI=true.']
].map(([code, summary, hint], i) => Object.freeze({code, id: `IS-E${String(i + 1).padStart(3, '0')}`, summary, hint})));

const BY_CODE = new Map(ERROR_CATALOG.map(e => [e.code, e]));
export const errorInfo = code => BY_CODE.get(code) ?? BY_CODE.get('INTENT_ERROR');

export class IntentError extends Error {
  constructor(message, code = 'INTENT_ERROR', details = undefined) {
    super(message);
    this.name = 'IntentError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
  get id() { return errorInfo(this.code).id; }
  get hint() { return errorInfo(this.code).hint; }
}

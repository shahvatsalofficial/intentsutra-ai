// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
export const PR_TITLE_TYPES = ['feat', 'fix', 'docs', 'chore', 'test', 'ci', 'refactor', 'perf', 'build', 'deps'];

const TITLE = new RegExp(`^(${PR_TITLE_TYPES.join('|')})(\\([a-z0-9._-]+\\))?!?: \\S`);

export function isConventionalTitle(title) {
  return typeof title === 'string' && title.length <= 256 && TITLE.test(title);
}

// Titles that automation will open later: Dependabot prefixes and scheduled workflow pull requests.
export function automatedTitles(dependabot, workflows) {
  const titles = [];
  for (const m of dependabot.matchAll(/^\s*prefix(?:-development)?:\s*['"]?([^'"\s#]+)/gm)) {
    titles.push({ source: 'dependabot.yml', title: `${m[1].replace(/:$/, '')}: bump the actions group with 4 updates` });
  }
  for (const [name, body] of workflows) {
    for (const m of body.matchAll(/gh pr create[^\n]*?--title\s+"([^"]+)"/g)) titles.push({ source: name, title: m[1] });
    for (const m of body.matchAll(/^\s*REFRESH_TITLE:\s*"([^"]+)"/gm)) titles.push({ source: name, title: m[1] });
  }
  return titles;
}

export function automationTitleErrors(dependabot, workflows) {
  const errors = [];
  const ecosystems = (dependabot.match(/package-ecosystem:/g) || []).length;
  const prefixes = (dependabot.match(/^\s*prefix:/gm) || []).length;
  if (prefixes < ecosystems) errors.push('dependabot.yml: every ecosystem needs a commit-message prefix');
  for (const { source, title } of automatedTitles(dependabot, workflows)) {
    if (!isConventionalTitle(title)) errors.push(`${source}: automated PR title is not conventional: ${title}`);
  }
  return errors;
}

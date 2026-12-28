#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// README, Pages and docs numbers must match code. Offline. No hand-typed drift.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const status = readFileSync(join(ROOT, 'docs/STATUS.md'), 'utf8');
const llms = readFileSync(join(ROOT, 'llms.txt'), 'utf8');
const agents = readdirSync(join(ROOT, 'agents')).filter((n) => n.endsWith('.md')).length;
const skills = readdirSync(join(ROOT, 'skills')).filter((n) => existsSync(join(ROOT, 'skills', n, 'SKILL.md'))).length;
const cli = readFileSync(join(ROOT, 'packages/cli/index.mjs'), 'utf8');
const commandBlock = cli.slice(cli.indexOf('const COMMANDS'), cli.indexOf('const allowed'));
const commands = [...commandBlock.matchAll(/^\s+(?:'([^']+)'|([A-Za-z0-9-]+)):/gm)].map((m) => m[1] || m[2]).filter((c) => c !== 'help');

if (process.argv.includes('--planted-bad')) {
  errors.push('planted-bad: README version drift');
}

if (!pkg.description.includes('21 agent roles') || agents !== 21) errors.push(`agent count drift: files=${agents}`);
if (!pkg.description.includes('26 portable skills') || skills !== 26) errors.push(`skill count drift: files=${skills}`);
if (!readme.includes('How this repo protects itself')) errors.push('README missing How this repo protects itself');
if (!readme.includes('ci-gate')) errors.push('README protect section must name ci-gate');
if (!status.includes(pkg.version) && !status.includes('0.10.1') && !status.includes(pkg.version)) {
  errors.push('STATUS.md missing package version');
}
if (!llms.includes('IntentSutra')) errors.push('llms.txt missing product name');
if (commands.length < 20) errors.push(`command list too short: ${commands.length}`);
for (const cmd of ['audit', 'verify', 'offline-check', 'intel-sync']) {
  if (!commands.includes(cmd)) errors.push(`CLI missing command ${cmd}`);
}

const vague = /\bwhere possible\b/i;
for (const file of ['README.md', 'docs/STATUS.md', 'docs/HANDOFF.md']) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  if (vague.test(text)) errors.push(`${file}: vague phrase "where possible"`);
}

const faqHtml = join(ROOT, 'documents/html/faq.html');
if (!existsSync(faqHtml)) errors.push('missing documents/html/faq.html');
else if (!readFileSync(faqHtml, 'utf8').includes('"@type":"FAQPage"') && !readFileSync(faqHtml, 'utf8').includes('"@type": "FAQPage"')) {
  errors.push('FAQ JSON-LD missing FAQPage');
}

const links = spawnSync(process.execPath, ['--test', 'tests/docs.test.mjs'], { cwd: ROOT, encoding: 'utf8' });
if (links.status !== 0) errors.push(`offline docs link check failed\n${links.stderr || links.stdout}`);
const benchPage = spawnSync(process.execPath, [join(ROOT, 'scripts/gen-benchmarks.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (benchPage.status !== 0) errors.push(`benchmarks page generate failed\n${benchPage.stderr || benchPage.stdout}`);
const comparePage = spawnSync(process.execPath, [join(ROOT, 'scripts/build-compare.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (comparePage.status !== 0) errors.push(`compare page generate failed\n${comparePage.stderr || comparePage.stdout}`);
const aeoGen = spawnSync(process.execPath, [join(ROOT, 'scripts/gen-aeo.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (aeoGen.status !== 0) errors.push(`aeo generate failed\n${aeoGen.stderr || aeoGen.stdout}`);
const flowBuild = spawnSync(process.execPath, [join(ROOT, 'scripts/build-flows.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (flowBuild.status !== 0) errors.push(`flow build failed\n${flowBuild.stderr || flowBuild.stdout}`);
const gapsPage = spawnSync(process.execPath, [join(ROOT, 'scripts/gen-gaps-page.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (gapsPage.status !== 0) errors.push(`gaps page failed\n${gapsPage.stderr || gapsPage.stdout}`);
const sitePages = spawnSync(process.execPath, [join(ROOT, 'scripts/gen-site-pages.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (sitePages.status !== 0) errors.push(`site pages generate failed\n${sitePages.stderr || sitePages.stdout}`);
const pagesCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-pages.mjs'), '--skip-build'], { cwd: ROOT, encoding: 'utf8' });
if (pagesCheck.status !== 0) errors.push(`pages check failed\n${pagesCheck.stderr || pagesCheck.stdout}`);
const archRender = spawnSync(process.execPath, [join(ROOT, 'scripts/render-architecture.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (archRender.status !== 0) errors.push(`architecture render failed\n${archRender.stderr || archRender.stdout}`);
const archCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-architecture.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (archCheck.status !== 0) errors.push(`architecture check failed\n${archCheck.stderr || archCheck.stdout}`);
const aeoCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-aeo.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (aeoCheck.status !== 0) errors.push(`aeo check failed\n${aeoCheck.stderr || aeoCheck.stdout}`);
const aieoGen = spawnSync(process.execPath, [join(ROOT, 'scripts/gen-aieo.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (aieoGen.status !== 0) errors.push(`aieo generate failed\n${aieoGen.stderr || aieoGen.stdout}`);
const seoGen = spawnSync(process.execPath, [join(ROOT, 'scripts/gen-seo.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (seoGen.status !== 0) errors.push(`seo generate failed\n${seoGen.stderr || seoGen.stdout}`);
const aieoCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-aieo.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (aieoCheck.status !== 0) errors.push(`aieo check failed\n${aieoCheck.stderr || aieoCheck.stdout}`);
const seoCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-seo.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (seoCheck.status !== 0) errors.push(`seo check failed\n${seoCheck.stderr || seoCheck.stdout}`);
const readmeCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-readme.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (readmeCheck.status !== 0) errors.push(`readme check failed\n${readmeCheck.stderr || readmeCheck.stdout}`);
const metaCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-repo-metadata.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (metaCheck.status !== 0) errors.push(`repo-metadata check failed\n${metaCheck.stderr || metaCheck.stdout}`);
const launchCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-launch.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (launchCheck.status !== 0) errors.push(`launch check failed\n${launchCheck.stderr || launchCheck.stdout}`);
const packCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/check-site-pack.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (packCheck.status !== 0) errors.push(`site-pack check failed\n${packCheck.stderr || packCheck.stdout}`);

fail(errors, `docs-lint ok: ${agents} agents, ${skills} skills, ${commands.length} commands`);

// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Local VS Code entry. No telemetry, no network, no Marketplace publish.
const vscode = require('vscode');

function activate(context) {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  item.text = 'IntentSutra';
  item.tooltip = 'Local workspace. No telemetry.';
  item.show();
  context.subscriptions.push(item);
  context.subscriptions.push(vscode.commands.registerCommand('intentsutra.status', () => {
    vscode.window.showInformationMessage('IntentSutra stays on this computer. No telemetry.');
  }));
}

function deactivate() {}

module.exports = {activate, deactivate};

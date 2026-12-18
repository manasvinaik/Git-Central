import * as vscode from 'vscode';
import { execFile } from 'child_process';
import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

interface GitResult {
  ok: boolean;
  out: string;
  missing?: boolean;
}

/**
 * Runs git with an argument array (no shell), so commit messages and URLs
 * can never be interpreted as shell commands.
 */
function git(cwd: string, args: string[]): Promise<GitResult> {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err && (err as NodeJS.ErrnoException).code === 'ENOENT') {
        resolve({
          ok: false,
          missing: true,
          out: 'git was not found. Install it from https://git-scm.com, then restart VS Code.',
        });
        return;
      }
      resolve({ ok: !err, out: `${stdout}${stderr}`.trim() });
    });
  });
}

/** Plain-English tips for the errors beginners hit most. */
function hintFor(out: string): string {
  if (/fetch first|non-fast-forward|\[rejected\]/i.test(out)) {
    return 'tip: the remote has commits you do not have yet. Click git pull, then git push again.';
  }
  if (/CONFLICT/.test(out)) {
    return 'tip: open the files marked CONFLICT, keep the version you want, then click git add . and git commit. During a rebase, click git rebase --continue instead.';
  }
  if (/\b403\b|Permission to .* denied|Authentication failed/i.test(out)) {
    return 'tip: GitHub rejected your login, or this account has no access to the repo. Sign in with the account that owns it.';
  }
  return '';
}

class GitPanelProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;

  constructor(private readonly extensionUri: vscode.Uri) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
    };
    view.webview.html = this.getHtml(view.webview);
    view.webview.onDidReceiveMessage((msg) => this.handle(msg));
    view.onDidChangeVisibility(() => {
      if (view.visible) {
        void this.refresh();
      }
    });
  }

  private cwd(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  }

  private post(message: unknown): void {
    void this.view?.webview.postMessage(message);
  }

  private log(cmd: string, out: string, ok: boolean, action?: string): void {
    this.post({ type: 'log', cmd, out, ok, action });
  }

  private async run(cwd: string, args: string[], display: string, action: string): Promise<GitResult> {
    const result = await git(cwd, args);
    const tip = result.ok ? '' : hintFor(result.out);
    this.log(display, tip ? `${result.out}\n\n${tip}` : result.out, result.ok, action);
    return result;
  }

  private async handle(msg: { type: string; message?: string; branch?: string }): Promise<void> {
    const cwd = this.cwd();
    if (!cwd) {
      if (msg.type !== 'ready' && msg.type !== 'refresh') {
        this.log('', 'Open a folder first: File > Open Folder.', false);
      }
      this.post({ type: 'state', hasFolder: false });
      return;
    }

    switch (msg.type) {
      case 'ready':
      case 'refresh':
        break;
      case 'init':
        await this.run(cwd, ['init'], 'git init', 'init');
        break;
      case 'connect':
        await this.connectRemote(cwd);
        break;
      case 'removeRepo':
        await this.removeRepo(cwd);
        break;
      case 'addAll':
        await this.run(cwd, ['add', '.'], 'git add .', 'addAll');
        break;
      case 'commit': {
        let text = (msg.message ?? '').trim();
        if (!text) {
          const typed = await vscode.window.showInputBox({
            title: 'Commit message',
            prompt: 'Describe what you changed',
            placeHolder: 'e.g. add homepage layout',
            ignoreFocusOut: true,
            validateInput: (v) => (v.trim() ? undefined : 'Enter a message'),
          });
          if (!typed) {
            break;
          }
          text = typed.trim();
        }
        await this.run(cwd, ['commit', '-m', text], `git commit -m "${text}"`, 'commit');
        break;
      }
      case 'push': {
        const remote = await git(cwd, ['remote', 'get-url', 'origin']);
        if (!remote.ok) {
          this.log('git push', 'No remote connected yet. Click git remote add origin first.', false);
          break;
        }
        const hasCommit = await git(cwd, ['rev-parse', '--verify', 'HEAD']);
        if (!hasCommit.ok) {
          this.log('git push', 'Nothing to push yet. Click git add . and git commit first.', false);
          break;
        }
        const upstream = await git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
        if (upstream.ok) {
          await this.run(cwd, ['push'], 'git push', 'push');
        } else {
          await this.run(cwd, ['push', '-u', 'origin', 'HEAD'], 'git push -u origin HEAD', 'push');
        }
        break;
      }
      case 'pull':
        await this.pull(cwd, false);
        break;
      case 'pullRebase':
        await this.pull(cwd, true);
        break;
      case 'switchBranch':
        await this.switchBranch(cwd, msg.branch);
        break;
      case 'newBranch':
        await this.newBranch(cwd);
        break;
      case 'deleteBranch':
        await this.deleteBranch(cwd, msg.branch);
        break;
      case 'rebase':
        await this.rebase(cwd, msg.branch);
        break;
      case 'rebaseContinue':
        // core.editor=true stops git from waiting on an editor that has no terminal here
        await this.run(cwd, ['-c', 'core.editor=true', 'rebase', '--continue'], 'git rebase --continue', 'rebaseContinue');
        break;
      case 'rebaseAbort':
        await this.run(cwd, ['rebase', '--abort'], 'git rebase --abort', 'rebaseAbort');
        break;
      case 'status':
        await this.run(cwd, ['status', '--short', '--branch'], 'git status', 'status');
        break;
      case 'log':
        await this.run(cwd, ['log', '--oneline', '--graph', '-n', '15'], 'git log --oneline --graph -n 15', 'log');
        break;
    }
    await this.refresh();
  }

  private async pull(cwd: string, rebase: boolean): Promise<void> {
    const upstream = await git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
    if (!upstream.ok) {
      // Branch is not linked to the remote yet: fetch, then link it if the remote has the branch.
      const branch = (await git(cwd, ['branch', '--show-current'])).out;
      const remote = await git(cwd, ['remote', 'get-url', 'origin']);
      if (!remote.ok) {
        this.log('git pull', 'No remote connected yet. Click git remote add origin first.', false);
        return;
      }
      if (!branch) {
        this.log('git pull', 'You are not on a branch (detached HEAD). Switch to a branch first.', false);
        return;
      }
      const fetched = await this.run(cwd, ['fetch', 'origin'], 'git fetch origin', 'fetch');
      if (!fetched.ok) {
        return;
      }
      const remoteBranch = await git(cwd, ['rev-parse', '--verify', `origin/${branch}`]);
      if (!remoteBranch.ok) {
        this.log('git pull', `The remote has no "${branch}" branch yet. Click git push to create it.`, false);
        return;
      }
      const linked = await this.run(
        cwd,
        ['branch', '--set-upstream-to', `origin/${branch}`],
        `git branch --set-upstream-to origin/${branch}`,
        'track',
      );
      if (!linked.ok) {
        return;
      }
    }

    const args = rebase ? ['pull', '--rebase'] : ['pull', '--no-rebase', '--no-edit'];
    const result = await this.run(cwd, args, `git ${args.join(' ')}`, 'pull');
    if (!result.ok && !rebase && /unrelated histories/i.test(result.out)) {
      const choice = await vscode.window.showWarningMessage(
        'The remote has its own separate history',
        {
          modal: true,
          detail:
            'This usually happens when the GitHub repo was created with a README or license that your local folder does not have. Merging combines both histories and keeps all files. If both sides have a file with the same name, you may need to resolve a conflict.',
        },
        'Merge anyway',
      );
      if (choice === 'Merge anyway') {
        const forced = [...args, '--allow-unrelated-histories'];
        await this.run(cwd, forced, `git ${forced.join(' ')}`, 'pull');
      }
    }
  }

  private async listBranches(cwd: string): Promise<string[]> {
    const r = await git(cwd, ['branch', '--format=%(refname:short)']);
    if (!r.ok || !r.out) {
      return [];
    }
    return r.out
      .split('\n')
      .map((b) => b.trim())
      .filter((b) => b && !b.startsWith('('));
  }

  private async isRebasing(cwd: string): Promise<boolean> {
    for (const dir of ['rebase-merge', 'rebase-apply']) {
      try {
        await fs.stat(path.join(cwd, '.git', dir));
        return true;
      } catch {
        // not present
      }
    }
    return false;
  }

  /** Accepts a branch name only if it really exists in this repo. */
  private async validBranch(cwd: string, name?: string): Promise<string | undefined> {
    if (!name) {
      this.log('', 'Pick a branch in the list first.', false);
      return undefined;
    }
    if (!(await this.listBranches(cwd)).includes(name)) {
      this.log('', `There is no local branch named "${name}".`, false);
      return undefined;
    }
    return name;
  }

  private async switchBranch(cwd: string, name?: string): Promise<void> {
    const branch = await this.validBranch(cwd, name);
    if (!branch) {
      return;
    }
    const current = (await git(cwd, ['branch', '--show-current'])).out;
    if (branch === current) {
      this.log('', `You are already on "${branch}".`, true);
      return;
    }
    await this.run(cwd, ['checkout', branch], `git checkout ${branch}`, 'switchBranch');
  }

  private async newBranch(cwd: string): Promise<void> {
    const name = await vscode.window.showInputBox({
      title: 'New branch',
      prompt: 'Name for the new branch (you will switch to it)',
      placeHolder: 'e.g. feature/login-page',
      ignoreFocusOut: true,
      validateInput: (v) => {
        const t = v.trim();
        if (!t) {
          return 'Enter a name';
        }
        if (!/^[A-Za-z0-9._/-]+$/.test(t) || t.startsWith('-') || t.endsWith('/') || t.includes('..')) {
          return 'Use letters, numbers, dots, dashes, underscores or slashes (no spaces)';
        }
        return undefined;
      },
    });
    if (!name) {
      return;
    }
    const clean = name.trim();
    await this.run(cwd, ['checkout', '-b', clean], `git checkout -b ${clean}`, 'newBranch');
  }

  private async deleteBranch(cwd: string, name?: string): Promise<void> {
    const branch = await this.validBranch(cwd, name);
    if (!branch) {
      return;
    }
    const current = (await git(cwd, ['branch', '--show-current'])).out;
    if (branch === current) {
      this.log('git branch -d', `You are on "${branch}". Switch to another branch before deleting it.`, false);
      return;
    }
    const ok = await vscode.window.showWarningMessage(
      `Delete the branch "${branch}"?`,
      { modal: true, detail: 'This removes the local branch only. A copy on GitHub is not touched.' },
      'Delete branch',
    );
    if (ok !== 'Delete branch') {
      this.log('', 'Cancelled. Nothing was deleted.', true);
      return;
    }
    const result = await this.run(cwd, ['branch', '-d', branch], `git branch -d ${branch}`, 'deleteBranch');
    if (!result.ok && /not fully merged/i.test(result.out)) {
      const force = await vscode.window.showWarningMessage(
        `Force delete "${branch}"?`,
        {
          modal: true,
          detail: 'This branch has commits that no other branch has. Deleting it will lose them.',
        },
        'Force delete',
      );
      if (force === 'Force delete') {
        await this.run(cwd, ['branch', '-D', branch], `git branch -D ${branch}`, 'deleteBranch');
      }
    }
  }

  private async rebase(cwd: string, name?: string): Promise<void> {
    const branch = await this.validBranch(cwd, name);
    if (!branch) {
      return;
    }
    const current = (await git(cwd, ['branch', '--show-current'])).out;
    if (branch === current) {
      this.log('git rebase', 'Pick a different branch in the list to rebase onto.', false);
      return;
    }
    await this.run(cwd, ['rebase', branch], `git rebase ${branch}`, 'rebase');
  }

  private async removeRepo(cwd: string): Promise<void> {
    const gitPath = path.join(cwd, '.git');
    let isDir = false;
    try {
      isDir = (await fs.stat(gitPath)).isDirectory();
    } catch {
      this.log('remove repo', 'There is no .git folder in this folder. If the repo is in a parent folder, open that folder instead.', false);
      return;
    }
    if (!isDir) {
      this.log('remove repo', 'The .git here is a file (submodule or worktree), so it was left alone.', false);
      return;
    }
    const choice = await vscode.window.showWarningMessage(
      'Remove the git repo from this folder?',
      {
        modal: true,
        detail: 'This deletes the .git folder: all commit history and remote settings. Your files stay as they are. This cannot be undone.',
      },
      'Delete .git',
    );
    if (choice !== 'Delete .git') {
      this.log('', 'Cancelled. Nothing was removed.', true);
      return;
    }
    try {
      await fs.rm(gitPath, { recursive: true, force: true, maxRetries: 3 });
      this.log('remove .git folder', 'Removed. Your files are untouched. Click git init to start a new repo.', true, 'removeRepo');
    } catch (e) {
      this.log('remove .git folder', `Could not delete .git: ${(e as Error).message}`, false);
    }
  }

  private async connectRemote(cwd: string): Promise<void> {
    const url = await vscode.window.showInputBox({
      title: 'Connect to a remote repository',
      prompt: 'Paste the repository URL',
      placeHolder: 'https://github.com/you/project.git',
      ignoreFocusOut: true,
      validateInput: (v) => (v.trim() ? undefined : 'Enter a URL'),
    });
    if (!url) {
      return;
    }
    const clean = url.trim();
    const existing = await git(cwd, ['remote', 'get-url', 'origin']);
    if (existing.ok) {
      await this.run(cwd, ['remote', 'set-url', 'origin', clean], `git remote set-url origin ${clean}`, 'connect');
    } else {
      await this.run(cwd, ['remote', 'add', 'origin', clean], `git remote add origin ${clean}`, 'connect');
    }
  }

  async refresh(): Promise<void> {
    const cwd = this.cwd();
    if (!cwd) {
      this.post({ type: 'state', hasFolder: false });
      return;
    }
    const inside = await git(cwd, ['rev-parse', '--is-inside-work-tree']);
    if (!inside.ok || inside.out !== 'true') {
      this.post({ type: 'state', hasFolder: true, isRepo: false, gitMissing: !!inside.missing });
      return;
    }
    const [branch, status, remote, branches, rebasing] = await Promise.all([
      git(cwd, ['branch', '--show-current']),
      git(cwd, ['status', '--porcelain']),
      git(cwd, ['remote', 'get-url', 'origin']),
      this.listBranches(cwd),
      this.isRebasing(cwd),
    ]);
    const changes = status.out ? status.out.split('\n').length : 0;
    this.post({
      type: 'state',
      hasFolder: true,
      isRepo: true,
      branch: branch.out || '(detached)',
      changes,
      remote: remote.ok ? remote.out : '',
      branches,
      rebasing,
    });
  }

  private getHtml(webview: vscode.Webview): string {
    const asset = (file: string) =>
      webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', file));
    const nonce = randomBytes(16).toString('base64');
    const csp = [
      "default-src 'none'",
      `style-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${asset('panel.css')}">
  <title>Git Central</title>
</head>
<body>
  <main>
    <div class="scroll">
    <header class="titlebar">
      <span>Git Central</span><span class="cursor" aria-hidden="true"></span>
    </header>

    <fieldset>
      <legend>repo</legend>
      <dl id="repo-info">
        <dt>branch</dt><dd id="i-branch">-</dd>
        <dt>changes</dt><dd id="i-changes">-</dd>
        <dt>remote</dt><dd id="i-remote">-</dd>
      </dl>
      <p id="notice" class="notice" hidden></p>
    </fieldset>

    <fieldset>
      <legend>set up</legend>
      <button data-action="init" data-needs="folder">
        <span class="cmd">$ git init</span>
        <span class="hint">make this folder a repo</span>
      </button>
      <button data-action="connect" data-needs="repo">
        <span class="cmd">$ git remote add origin</span>
        <span class="hint">connect to a GitHub URL</span>
      </button>
      <button data-action="removeRepo" data-needs="repo" class="danger">
        <span class="cmd">$ rm -rf .git</span>
        <span class="hint">remove the repo, keep your files</span>
      </button>
    </fieldset>

    <fieldset>
      <legend>save</legend>
      <button data-action="addAll" data-needs="repo">
        <span class="cmd">$ git add .</span>
        <span class="hint">stage every change</span>
      </button>
      <label for="msg" class="field-label">commit message:</label>
      <textarea id="msg" rows="3" placeholder="type here, e.g. add homepage" spellcheck="false"></textarea>
      <button data-action="commit" data-needs="repo">
        <span class="cmd">$ git commit</span>
        <span class="hint">save staged changes with your message</span>
      </button>
    </fieldset>

    <fieldset>
      <legend>sync</legend>
      <button data-action="push" data-needs="repo">
        <span class="cmd">$ git push</span>
        <span class="hint">send commits to the remote</span>
      </button>
      <button data-action="pull" data-needs="repo">
        <span class="cmd">$ git pull</span>
        <span class="hint">fetch and merge remote changes</span>
      </button>
    </fieldset>

    <fieldset>
      <legend>branches</legend>
      <label for="branch-select" class="field-label">branch:</label>
      <select id="branch-select" data-needs="repo"></select>
      <button data-action="switchBranch" data-needs="repo">
        <span class="cmd">$ git checkout &lt;branch&gt;</span>
        <span class="hint">go to the selected branch</span>
      </button>
      <button data-action="newBranch" data-needs="repo">
        <span class="cmd">$ git checkout -b</span>
        <span class="hint">create a branch and switch to it</span>
      </button>
      <button data-action="deleteBranch" data-needs="repo" class="danger">
        <span class="cmd">$ git branch -d &lt;branch&gt;</span>
        <span class="hint">delete the selected branch (asks first)</span>
      </button>
    </fieldset>

    <fieldset>
      <legend>rebase</legend>
      <button data-action="rebase" data-needs="repo">
        <span class="cmd">$ git rebase &lt;branch&gt;</span>
        <span class="hint">put your commits on top of the selected branch</span>
      </button>
      <button data-action="pullRebase" data-needs="repo">
        <span class="cmd">$ git pull --rebase</span>
        <span class="hint">pull remote work, then put yours on top</span>
      </button>
      <button data-action="rebaseContinue" data-needs="rebasing">
        <span class="cmd">$ git rebase --continue</span>
        <span class="hint">after fixing conflicts and git add .</span>
      </button>
      <button data-action="rebaseAbort" data-needs="rebasing">
        <span class="cmd">$ git rebase --abort</span>
        <span class="hint">cancel and go back to before the rebase</span>
      </button>
    </fieldset>

    <fieldset>
      <legend>look</legend>
      <button data-action="status" data-needs="repo">
        <span class="cmd">$ git status</span>
        <span class="hint">what changed and what is staged</span>
      </button>
      <button data-action="log" data-needs="repo">
        <span class="cmd">$ git log</span>
        <span class="hint">last 15 commits</span>
      </button>
    </fieldset>
    </div>

    <fieldset class="output">
      <legend>output</legend>
      <div id="out" role="log" aria-live="polite"><p class="line dim placeholder">waiting for a command...</p></div>
    </fieldset>
  </main>
  <script nonce="${nonce}" src="${asset('panel.js')}"></script>
</body>
</html>`;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new GitPanelProvider(context.extensionUri);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('retroGit.panel', provider),
    vscode.commands.registerCommand('retroGit.refresh', () => provider.refresh()),
    vscode.workspace.onDidSaveTextDocument(() => void provider.refresh()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => void provider.refresh()),
  );
}

export function deactivate(): void {}

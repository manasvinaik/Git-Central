<div align="center">

```
 ┌──────────────────────────────────────────┐
 │                                          │
 │   $ git-central_                         │
 │                                          │
 │   one-click git cmds                     |
 |   in a cohesive retro terminal         |
 │                                          │
 └──────────────────────────────────────────┘
```

**Stop memorizing git commands. Just click em.**
Every button shows the real command it runs, so you learn while you work.

</div>

&nbsp;

## $ screenshots

| the console | git init | functions | Working Demo |
|:---:|:---:|:---:|:---:|
| <img src="media/s1.png" width="260" alt="Git Central console panel"> | <img src="media/s2.png" width="260" alt="Git Repo Initiated"> | <img src="media/s3.png" width="260" alt="Functions of the extension"> | <img src="media/s4.png" width="260" alt="Working Demo"> |

&nbsp;

## $ what it does

Git Central adds a terminal-styled panel to the VS Code sidebar. Open a folder, click the icon, and use the buttons. The output log stays pinned at the bottom and shows each command and what git said back.

- Live repo info: current branch, number of changed files, and remote URL
- Plain-English hints under the errors beginners hit most (rejected push, conflicts, no access)
- Confirmation dialogs before anything destructive
- No shell is used to run commands, so commit messages and URLs are never run as code

&nbsp;

## $ buttons

| Button | What it runs |
|---|---|
| `git init` | `git init` |
| `git remote add origin` | `git remote add origin <url>` (or `set-url` if one exists) |
| `rm -rf .git` | deletes the `.git` folder after asking. Your files are kept |
| `git add .` | `git add .` |
| `git commit` | `git commit -m "<your message>"`. Asks for a message if the box is empty |
| `git push` | `git push` (the first push uses `git push -u origin HEAD`) |
| `git pull` | `git pull --no-rebase`. Links your branch to the remote one first if needed |
| `git checkout <branch>` | switches to the branch picked in the list |
| `git checkout -b` | creates a branch and switches to it |
| `git branch -d <branch>` | deletes the picked branch. Asks first, and offers force delete if it is unmerged |
| `git rebase <branch>` | rebases onto the picked branch |
| `git pull --rebase` | pulls, then puts your commits on top |
| `git rebase --continue` / `--abort` | only enabled while a rebase is in progress |
| `git status` | `git status --short --branch` |
| `git log` | `git log --oneline --graph -n 15` |

&nbsp;

## $ install

**From the Marketplace**
1. Open the Extensions panel (`Ctrl+Shift+X`)
2. Search for **Git Central**
3. Click **Install**, then click the terminal icon in the activity bar

**From a `.vsix` file**
1. Download the latest `.vsix` from the [Releases page](../../releases)
2. Extensions panel, then the `...` menu, then **Install from VSIX...**
3. Pick the file and reload the window

&nbsp;

## $ requirements

- [Git](https://git-scm.com) installed and on your PATH
- A signed-in GitHub account (or other host) if you want to push and pull, set up the same way you would for git in a terminal

&nbsp;

## $ notes

- Works on the first folder in your workspace
- Rebasing a branch you already pushed changes its history, so the next push will be rejected. Rebase branches you have not pushed yet
- There is no force-push button on purpose, since it can overwrite other people's work

&nbsp;

## $ development

```bash
git clone <this repo>
cd <this repo>
npm install
npm run compile
```

Open the folder in VS Code and press **F5** to launch a test window with the extension loaded.

To build an installable file:

```bash
npm run package
```

The UI lives in `media/panel.css` and `media/panel.js`. The git logic is in `src/extension.ts`.

&nbsp;

## $ license

MIT. See [LICENSE](LICENSE).
# Git Central

A green-terminal sidebar for VS Code with one-click git buttons. Each button shows the real git command it runs, so you learn the commands while you use them.

## Buttons

| Button | Runs |
| --- | --- |
| git init | `git init` |
| git remote add origin | `git remote add origin <url>` (or `set-url` if one exists) |
| rm -rf .git | deletes the `.git` folder after asking (your files are kept) |
| git add . | `git add .` |
| git commit | `git commit -m "<your message>"` |
| git push | `git push` (first push uses `git push -u origin HEAD`) |
| git checkout <branch> | switch to the branch picked in the list |
| git checkout -b | create a branch and switch to it |
| git branch -d <branch> | delete the picked branch (asks first) |
| git rebase <branch> | rebase onto the picked branch |
| git pull --rebase | pull, then put your commits on top |
| git rebase --continue / --abort | only enabled during a rebase |
| git pull | `git pull` |
| git status | `git status --short --branch` |
| git log | `git log --oneline --graph -n 15` |

## Requirements

[Git](https://git-scm.com) must be installed. You must be signed in to your remote (GitHub, etc.) the way you normally would for git in a terminal.

## Notes

- Works on the first folder in your workspace.
- Commands run without a shell, so commit messages and URLs are never interpreted as shell code.

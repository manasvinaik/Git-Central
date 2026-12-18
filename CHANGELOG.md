# Changelog

## 0.0.5
- New branches section: branch selector, checkout, create, delete (asks first; offers force delete when a branch is unmerged).
- New rebase section: rebase onto the selected branch, pull --rebase, and rebase --continue / --abort (only enabled during a rebase).
- The panel shows a notice while a rebase is in progress.

## 0.0.4
- Pull now links your branch to the remote automatically when it is not linked yet.
- Pull offers to merge when the remote has a separate history (for example a README created on GitHub).
- Plain-English tips under common errors: rejected push, merge conflicts, GitHub access denied.

## 0.0.3
- Output log is pinned to the bottom of the panel; the buttons scroll above it.
- Output reads oldest to newest, top to bottom, and follows the latest line.
- Green scrollbars.

## 0.0.2
- Output log now sits directly under the repo box, newest entry on top.
- Commit message box is easier to spot; clicking commit with it empty opens a prompt.
- Renamed to Git Central.
- New button to remove the repo (.git folder), with a confirmation.
- Push says "no remote connected yet" when origin is missing.
- Push says "nothing to push yet" instead of a git error when there are no commits.

## 0.0.1
- First version: init, connect remote, add, commit, push, pull, status, log.

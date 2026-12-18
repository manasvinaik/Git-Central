(function () {
  const vscode = acquireVsCodeApi();
  const out = document.getElementById('out');
  const msg = document.getElementById('msg');
  const branchSel = document.getElementById('branch-select');
  let selectCurrentNext = false;
  const notice = document.getElementById('notice');
  const MAX_ENTRIES = 40;

  const ui = {
    branch: document.getElementById('i-branch'),
    changes: document.getElementById('i-changes'),
    remote: document.getElementById('i-remote'),
  };

  function setEnabled(hasFolder, isRepo, rebasing) {
    document.querySelectorAll('[data-needs]').forEach((el) => {
      const needs = el.dataset.needs;
      if (needs === 'folder') el.disabled = !hasFolder || isRepo;
      else if (needs === 'rebasing') el.disabled = !isRepo || !rebasing;
      else el.disabled = !isRepo;
    });
  }

  function fillBranches(list, current) {
    const prev = branchSel.value;
    branchSel.textContent = '';
    list.forEach((name) => {
      const o = document.createElement('option');
      o.value = name;
      o.textContent = name === current ? name + ' (current)' : name;
      branchSel.appendChild(o);
    });
    if (selectCurrentNext && list.includes(current)) branchSel.value = current;
    else if (list.includes(prev)) branchSel.value = prev;
    else if (list.includes(current)) branchSel.value = current;
    selectCurrentNext = false;
  }

  function showNotice(text) {
    notice.hidden = !text;
    notice.textContent = text || '';
  }

  function addLine(group, text, cls) {
    const p = document.createElement('p');
    p.className = 'line ' + (cls || '');
    p.textContent = text;
    group.appendChild(p);
  }

  function onState(s) {
    if (!s.hasFolder) {
      ui.branch.textContent = ui.changes.textContent = ui.remote.textContent = '-';
      branchSel.textContent = '';
      showNotice('No folder open. Use File > Open Folder.');
      setEnabled(false, false, false);
      return;
    }
    if (!s.isRepo) {
      ui.branch.textContent = ui.changes.textContent = ui.remote.textContent = '-';
      branchSel.textContent = '';
      showNotice(s.gitMissing
        ? 'git is not installed. Get it at git-scm.com, then restart VS Code.'
        : 'This folder is not a git repo yet. Click git init.');
      setEnabled(true, false, false);
      return;
    }
    showNotice(s.rebasing
      ? 'Rebase in progress. Fix conflicts, click git add ., then git rebase --continue (or --abort).'
      : '');
    ui.branch.textContent = s.branch;
    ui.changes.textContent = s.changes === 0 ? 'clean' : s.changes + (s.changes === 1 ? ' file' : ' files');
    ui.remote.textContent = s.remote || 'none (click git remote add origin)';
    fillBranches(s.branches || [], s.branch);
    setEnabled(true, true, s.rebasing);
  }

  function onLog(m) {
    const placeholder = out.querySelector('.placeholder');
    if (placeholder) placeholder.remove();

    const group = document.createElement('div');
    group.className = 'entry';
    if (m.cmd) addLine(group, '$ ' + m.cmd, 'cmdline');
    if (m.out) addLine(group, m.out, m.ok ? 'dim' : 'err');
    else if (m.ok) addLine(group, 'done', 'dim');

    out.appendChild(group);
    while (out.children.length > MAX_ENTRIES) {
      out.removeChild(out.firstChild);
    }
    out.scrollTop = out.scrollHeight;
    if (m.action === 'commit' && m.ok) msg.value = '';
    if ((m.action === 'switchBranch' || m.action === 'newBranch') && m.ok) selectCurrentNext = true;
  }

  window.addEventListener('message', (event) => {
    const m = event.data;
    if (m.type === 'state') onState(m);
    if (m.type === 'log') onLog(m);
  });

  document.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.action;
      vscode.postMessage(type === 'commit' ? { type, message: msg.value } : { type, branch: branchSel.value });
    });
  });

  msg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      vscode.postMessage({ type: 'commit', message: msg.value });
    }
  });

  setEnabled(false, false);
  vscode.postMessage({ type: 'ready' });
})();

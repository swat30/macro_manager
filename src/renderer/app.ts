import { Macro, Action, Scope, KeyName, HoldTarget } from '../shared/types';
import { MacroApi, ProcessInfo, Notice } from '../shared/ipc';

declare global {
  interface Window {
    api: MacroApi;
  }
}

const api = window.api;

let macros: Macro[] = [];
let editingId: string | null = null;
let draftKeys: KeyName[] = [];
let draftActions: Action[] = [];
let draftScope: Scope = { type: 'global' };
let draftKind: 'actionChain' | 'holdToggle' = 'actionChain';
let draftHoldType: 'key' | 'mouseButton' = 'key';
let draftHoldKeys: KeyName[] = [];
let draftHoldButton: 'left' | 'middle' | 'right' = 'left';
let processes: ProcessInfo[] = [];
let processesLoaded = false;

const rowsEl = document.getElementById('macro-rows') as HTMLTableSectionElement;
const emptyEl = document.getElementById('empty-state') as HTMLDivElement;
const modalBackdropEl = document.getElementById('modal-backdrop') as HTMLDivElement;
const editorEl = document.getElementById('editor') as HTMLDivElement;
const newBtn = document.getElementById('new-macro-btn') as HTMLButtonElement;
const noticesEl = document.getElementById('notices') as HTMLDivElement;

newBtn.addEventListener('click', () => openEditor(null));

async function refresh(): Promise<void> {
  macros = await api.getMacros();
  renderTable();
  renderNotices(await api.getNotices());
}

api.onMacrosChanged((updated) => {
  macros = updated;
  renderTable();
});

api.onNoticesChanged((updated) => {
  renderNotices(updated);
});

function renderNotices(notices: Notice[]): void {
  noticesEl.innerHTML = '';
  for (const notice of notices) {
    const row = document.createElement('div');
    row.className = `notice ${notice.level}`;

    const text = document.createElement('span');
    text.textContent = notice.message;
    row.appendChild(text);

    const dismissBtn = document.createElement('button');
    dismissBtn.textContent = '×';
    dismissBtn.title = 'Dismiss';
    dismissBtn.addEventListener('click', async () => {
      await api.dismissNotice(notice.id);
    });
    row.appendChild(dismissBtn);

    noticesEl.appendChild(row);
  }
}

function summarizeScope(scope: Scope): string {
  return scope.type === 'global' ? 'Global' : `App: ${scope.match.processName}`;
}

function summarizeHold(hold: HoldTarget): string {
  return hold.type === 'key' ? `Hold: ${hold.keys.join('+')}` : `Hold: ${hold.button} click`;
}

function summarizeMacroBody(macro: Macro): string {
  if (macro.kind === 'holdToggle') return summarizeHold(macro.hold);
  return macro.actions.map((a) => a.type).join(' → ') || '(none)';
}

/** Translates a captured keyboard event into our canonical key-name vocabulary. */
function keyNameFromEvent(e: KeyboardEvent): KeyName {
  if (e.key === 'Control') return 'Ctrl';
  if (e.key === 'Alt') return 'Alt';
  if (e.key === 'Shift') return 'Shift';
  if (e.key === 'Meta') return 'Meta';
  if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase();
  return e.key.length === 1 ? e.key.toUpperCase() : e.key;
}

/**
 * Shared by trigger capture and hold-key-target capture — both are "press a
 * chord, hold briefly, release" with identical key-collection semantics.
 */
function attachChordCapture(
  button: HTMLButtonElement,
  display: HTMLDivElement,
  onCaptured: (keys: KeyName[]) => void
): void {
  button.addEventListener('click', () => {
    display.classList.add('capturing');
    display.classList.remove('empty');
    display.textContent = 'Press a chord now…';
    button.disabled = true;

    const held = new Set<string>();
    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      held.add(keyNameFromEvent(e));
    }
    function onKeyUp() {
      if (held.size > 0) {
        const keys = Array.from(held);
        display.classList.remove('capturing');
        display.textContent = keys.join('+');
        button.textContent = 'Re-capture';
        button.disabled = false;
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keyup', onKeyUp, true);
        onCaptured(keys);
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
  });
}

function renderTable(): void {
  rowsEl.innerHTML = '';

  if (macros.length === 0) {
    emptyEl.style.display = 'block';
    return;
  }
  emptyEl.style.display = 'none';

  for (const macro of macros) {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    tdName.textContent = macro.name;
    tr.appendChild(tdName);

    const tdTrigger = document.createElement('td');
    const pill = document.createElement('span');
    pill.className = 'chord-pill';
    pill.textContent = macro.trigger.keys.join('+');
    tdTrigger.appendChild(pill);
    tr.appendChild(tdTrigger);

    const tdScope = document.createElement('td');
    tdScope.textContent = summarizeScope(macro.scope);
    tr.appendChild(tdScope);

    const tdActions = document.createElement('td');
    tdActions.textContent = summarizeMacroBody(macro);
    tr.appendChild(tdActions);

    const tdEnabled = document.createElement('td');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = macro.enabled;
    checkbox.addEventListener('change', async () => {
      await api.saveMacro({ ...macro, enabled: checkbox.checked });
    });
    tdEnabled.appendChild(checkbox);
    tr.appendChild(tdEnabled);

    const tdButtons = document.createElement('td');
    tdButtons.className = 'actions-cell';
    const editBtn = document.createElement('button');
    editBtn.textContent = 'Edit';
    editBtn.className = 'icon-only';
    editBtn.addEventListener('click', () => openEditor(macro));
    const delBtn = document.createElement('button');
    delBtn.textContent = 'Delete';
    delBtn.className = 'icon-only danger';
    delBtn.addEventListener('click', async () => {
      if (confirm(`Delete macro "${macro.name}"?`)) {
        await api.deleteMacro(macro.id);
      }
    });
    tdButtons.appendChild(editBtn);
    tdButtons.appendChild(delBtn);
    tr.appendChild(tdButtons);

    rowsEl.appendChild(tr);
  }
}

function openEditor(macro: Macro | null): void {
  editingId = macro?.id ?? null;
  draftKeys = macro ? [...macro.trigger.keys] : [];
  draftScope = macro ? JSON.parse(JSON.stringify(macro.scope)) : { type: 'global' };

  if (macro?.kind === 'holdToggle') {
    draftKind = 'holdToggle';
    draftActions = [];
    draftHoldType = macro.hold.type;
    draftHoldKeys = macro.hold.type === 'key' ? [...macro.hold.keys] : [];
    draftHoldButton = macro.hold.type === 'mouseButton' ? macro.hold.button : 'left';
  } else {
    draftKind = 'actionChain';
    draftActions = macro ? JSON.parse(JSON.stringify(macro.actions)) : [];
    draftHoldType = 'key';
    draftHoldKeys = [];
    draftHoldButton = 'left';
  }

  renderEditor(macro);

  if (!processesLoaded) {
    void api.listProcesses().then((list) => {
      processes = list;
      processesLoaded = true;
      // Re-render only the app-select if the editor's still open.
      const appSelect = document.getElementById('app-select') as HTMLSelectElement | null;
      if (appSelect) populateAppSelect(appSelect);
    });
  }
}

function populateAppSelect(select: HTMLSelectElement): void {
  const previous = select.value;
  select.innerHTML = processes
    .map((p) => `<option value="${p.processName}">${p.processName}</option>`)
    .join('');
  if (previous) select.value = previous;
}

function renderEditor(macro: Macro | null): void {
  modalBackdropEl.style.display = 'flex';
  editorEl.innerHTML = '';

  // Header
  const header = document.createElement('div');
  header.className = 'modal-header';
  const title = document.createElement('h3');
  title.textContent = macro ? 'Edit macro' : 'New macro';
  header.appendChild(title);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close-btn';
  closeBtn.textContent = '×';
  closeBtn.title = 'Cancel';
  closeBtn.addEventListener('click', closeEditor);
  header.appendChild(closeBtn);
  editorEl.appendChild(header);

  // Body (scrollable)
  const body = document.createElement('div');
  body.className = 'modal-body';
  editorEl.appendChild(body);

  // Name + Enabled, one row
  const nameRow = document.createElement('div');
  nameRow.className = 'name-row field';
  const nameField = document.createElement('div');
  nameField.className = 'field';
  const nameLabel = document.createElement('label');
  nameLabel.textContent = 'Name';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.placeholder = 'e.g. Insert email signature';
  nameInput.value = macro?.name ?? '';
  nameField.appendChild(nameLabel);
  nameField.appendChild(nameInput);
  nameRow.appendChild(nameField);

  const enabledField = document.createElement('div');
  enabledField.className = 'field-inline';
  const enabledCheckbox = document.createElement('input');
  enabledCheckbox.type = 'checkbox';
  enabledCheckbox.id = 'enabled-checkbox';
  enabledCheckbox.checked = macro?.enabled ?? true;
  const enabledLabel = document.createElement('label');
  enabledLabel.htmlFor = 'enabled-checkbox';
  enabledLabel.textContent = 'Enabled';
  enabledField.appendChild(enabledCheckbox);
  enabledField.appendChild(enabledLabel);
  nameRow.appendChild(enabledField);
  body.appendChild(nameRow);

  // Macro type — segmented control
  const kindField = document.createElement('div');
  kindField.className = 'field';
  const kindLabel = document.createElement('label');
  kindLabel.textContent = 'Type';
  kindField.appendChild(kindLabel);

  const kindSegmented = document.createElement('div');
  kindSegmented.className = 'segmented';
  const actionChainBtn = document.createElement('button');
  actionChainBtn.type = 'button';
  actionChainBtn.textContent = 'Action chain';
  const holdToggleBtn = document.createElement('button');
  holdToggleBtn.type = 'button';
  holdToggleBtn.textContent = 'Hold';
  kindSegmented.appendChild(actionChainBtn);
  kindSegmented.appendChild(holdToggleBtn);
  kindField.appendChild(kindSegmented);

  const kindHint = document.createElement('div');
  kindHint.className = 'hint';
  kindHint.style.marginTop = '4px';
  kindField.appendChild(kindHint);
  body.appendChild(kindField);

  function updateKindUI() {
    actionChainBtn.classList.toggle('active', draftKind === 'actionChain');
    holdToggleBtn.classList.toggle('active', draftKind === 'holdToggle');
    kindHint.textContent =
      draftKind === 'actionChain'
        ? 'Type text, launch apps, or run commands, in order.'
        : 'Press the trigger to hold a key or mouse button down; Escape releases it.';
  }
  updateKindUI();
  actionChainBtn.addEventListener('click', () => {
    draftKind = 'actionChain';
    updateKindUI();
    renderBody();
  });
  holdToggleBtn.addEventListener('click', () => {
    draftKind = 'holdToggle';
    updateKindUI();
    renderBody();
  });

  // Trigger chord
  const triggerField = document.createElement('div');
  triggerField.className = 'field';
  const triggerLabel = document.createElement('label');
  triggerLabel.textContent = 'Trigger chord';
  triggerField.appendChild(triggerLabel);

  const chordRow = document.createElement('div');
  chordRow.className = 'chord-row';
  const triggerDisplay = document.createElement('div');
  triggerDisplay.className = 'chord-display' + (draftKeys.length ? '' : ' empty');
  triggerDisplay.textContent = draftKeys.length ? draftKeys.join('+') : 'No chord set';
  chordRow.appendChild(triggerDisplay);

  const captureBtn = document.createElement('button');
  captureBtn.type = 'button';
  captureBtn.textContent = draftKeys.length ? 'Re-capture' : 'Capture';
  attachChordCapture(captureBtn, triggerDisplay, (keys) => {
    draftKeys = keys;
  });
  chordRow.appendChild(captureBtn);
  triggerField.appendChild(chordRow);
  body.appendChild(triggerField);

  // Scope
  const scopeField = document.createElement('div');
  scopeField.className = 'field';
  const scopeLabel = document.createElement('label');
  scopeLabel.textContent = 'Scope';
  scopeField.appendChild(scopeLabel);

  const scopeSelect = document.createElement('select');
  scopeSelect.innerHTML = '<option value="global">Global (fires anywhere)</option><option value="app">Only when this app is focused</option>';
  scopeSelect.value = draftScope.type;
  scopeField.appendChild(scopeSelect);

  const appField = document.createElement('div');
  appField.className = 'sub-field';
  appField.style.display = draftScope.type === 'app' ? 'block' : 'none';
  const appSelect = document.createElement('select');
  appSelect.id = 'app-select';
  if (processesLoaded) {
    populateAppSelect(appSelect);
  } else {
    appSelect.innerHTML = '<option>Loading running apps…</option>';
    appSelect.disabled = true;
    void api.listProcesses().then((list) => {
      processes = list;
      processesLoaded = true;
      appSelect.disabled = false;
      populateAppSelect(appSelect);
      if (draftScope.type === 'app') appSelect.value = draftScope.match.processName;
    });
  }
  if (processesLoaded && draftScope.type === 'app') appSelect.value = draftScope.match.processName;
  appField.appendChild(appSelect);
  scopeField.appendChild(appField);
  body.appendChild(scopeField);

  scopeSelect.addEventListener('change', () => {
    appField.style.display = scopeSelect.value === 'app' ? 'block' : 'none';
  });

  // Body content: either the action chain or the hold-target picker, depending on kind.
  const bodyContainer = document.createElement('div');
  body.appendChild(bodyContainer);

  function renderBody() {
    bodyContainer.innerHTML = '';
    if (draftKind === 'holdToggle') {
      bodyContainer.appendChild(buildHoldTargetField());
    } else {
      bodyContainer.appendChild(buildActionChainField());
    }
  }
  renderBody();

  // Footer
  const footer = document.createElement('div');
  footer.className = 'modal-footer';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', closeEditor);
  footer.appendChild(cancelBtn);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = 'Save';
  saveBtn.className = 'primary';
  saveBtn.addEventListener('click', async () => {
    if (!nameInput.value.trim()) return alert('Name is required.');
    if (draftKeys.length === 0) return alert('Capture a trigger chord.');
    if (draftKind === 'actionChain' && draftActions.length === 0) return alert('Add at least one action.');
    if (draftKind === 'holdToggle' && draftHoldType === 'key' && draftHoldKeys.length === 0) {
      return alert('Capture a key/combo to hold.');
    }

    const scope: Scope =
      scopeSelect.value === 'global'
        ? { type: 'global' }
        : { type: 'app', match: { processName: appSelect.value } };

    const toSave: Macro =
      draftKind === 'holdToggle'
        ? {
            id: editingId ?? '',
            name: nameInput.value.trim(),
            enabled: enabledCheckbox.checked,
            kind: 'holdToggle',
            trigger: { type: 'chord', keys: draftKeys },
            scope,
            hold:
              draftHoldType === 'key' ? { type: 'key', keys: draftHoldKeys } : { type: 'mouseButton', button: draftHoldButton },
          }
        : {
            id: editingId ?? '',
            name: nameInput.value.trim(),
            enabled: enabledCheckbox.checked,
            kind: 'actionChain',
            trigger: { type: 'chord', keys: draftKeys },
            scope,
            actions: draftActions,
          };

    let result = await api.saveMacro(toSave);
    if (result.status === 'conflict') {
      const replace = confirm(
        `Chord ${draftKeys.join('+')} is already used by "${result.conflictingMacroName}". OK to delete that binding and use it here, or Cancel to keep editing.`
      );
      if (!replace) return;
      result = await api.saveMacro(toSave, { replaceConflict: true });
    }
    closeEditor();
  });
  footer.appendChild(saveBtn);
  editorEl.appendChild(footer);
}

function buildHoldTargetField(): HTMLDivElement {
  const field = document.createElement('div');
  field.className = 'field';
  const label = document.createElement('label');
  label.textContent = 'What to hold';
  field.appendChild(label);

  const typeSelect = document.createElement('select');
  typeSelect.innerHTML = `
    <option value="key">Keyboard key / combo</option>
    <option value="mouseButton">Mouse button</option>`;
  typeSelect.value = draftHoldType;
  field.appendChild(typeSelect);

  const subField = document.createElement('div');
  subField.style.marginTop = '8px';
  field.appendChild(subField);

  function renderSub() {
    subField.innerHTML = '';
    if (draftHoldType === 'key') {
      const row = document.createElement('div');
      row.className = 'chord-row';
      const display = document.createElement('div');
      display.className = 'chord-display' + (draftHoldKeys.length ? '' : ' empty');
      display.textContent = draftHoldKeys.length ? draftHoldKeys.join('+') : 'No key set';
      row.appendChild(display);

      const captureBtn = document.createElement('button');
      captureBtn.type = 'button';
      captureBtn.textContent = draftHoldKeys.length ? 'Re-capture' : 'Capture';
      attachChordCapture(captureBtn, display, (keys) => {
        draftHoldKeys = keys;
      });
      row.appendChild(captureBtn);
      subField.appendChild(row);
    } else {
      const buttonSelect = document.createElement('select');
      buttonSelect.innerHTML = `
        <option value="left">Left button</option>
        <option value="middle">Middle button</option>
        <option value="right">Right button</option>`;
      buttonSelect.value = draftHoldButton;
      buttonSelect.addEventListener('change', () => {
        draftHoldButton = buttonSelect.value as 'left' | 'middle' | 'right';
      });
      subField.appendChild(buttonSelect);
    }
  }
  renderSub();

  typeSelect.addEventListener('change', () => {
    draftHoldType = typeSelect.value as 'key' | 'mouseButton';
    renderSub();
  });

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.style.marginTop = '6px';
  hint.textContent = 'Pressing the trigger starts holding this down. Press Escape to release it — Escape releases every active hold, not just this one.';
  field.appendChild(hint);

  return field;
}

function buildActionChainField(): HTMLDivElement {
  const field = document.createElement('div');
  field.className = 'field';
  const label = document.createElement('label');
  label.textContent = 'Actions (run in order)';
  field.appendChild(label);

  const actionsContainer = document.createElement('div');
  field.appendChild(actionsContainer);
  renderActions(actionsContainer);

  const addRow = document.createElement('div');
  addRow.className = 'add-action-row';
  const typeSelect = document.createElement('select');
  typeSelect.innerHTML = `
    <option value="keystroke">Keystroke / text</option>
    <option value="launchApp">Launch app</option>
    <option value="shellCommand">Shell command</option>`;
  const addActionBtn = document.createElement('button');
  addActionBtn.type = 'button';
  addActionBtn.textContent = '+ Add action';
  addActionBtn.addEventListener('click', () => {
    const type = typeSelect.value as Action['type'];
    if (type === 'shellCommand') {
      // Confirm-before-add guard for shell-command actions (PRD §9.6) — no
      // runtime/per-fire confirmation, just a one-time catch at authoring time.
      const ok = confirm('This action will run an arbitrary shell command with your full user permissions whenever the macro fires. Add it?');
      if (!ok) return;
    }
    if (type === 'keystroke') draftActions.push({ type, mode: 'text', text: '' });
    else if (type === 'launchApp') draftActions.push({ type, path: '' });
    else draftActions.push({ type, command: '' });
    renderActions(actionsContainer);
  });
  addRow.appendChild(typeSelect);
  addRow.appendChild(addActionBtn);
  field.appendChild(addRow);

  return field;
}

function renderActions(container: HTMLDivElement): void {
  container.innerHTML = '';

  if (draftActions.length === 0) {
    const empty = document.createElement('div');
    empty.style.color = 'var(--muted)';
    empty.style.fontStyle = 'italic';
    empty.style.padding = '8px 0';
    empty.textContent = 'No actions yet — add one below.';
    container.appendChild(empty);
  }

  draftActions.forEach((action, index) => {
    const row = document.createElement('div');
    row.className = 'action-row';

    const label = document.createElement('span');
    label.className = 'action-label';
    label.textContent = `${index + 1}. ${actionLabel(action.type)}`;
    row.appendChild(label);

    if (action.type === 'keystroke') {
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = 'Text to type';
      input.value = action.text ?? '';
      input.addEventListener('input', () => {
        (draftActions[index] as Extract<Action, { type: 'keystroke' }>).text = input.value;
        (draftActions[index] as Extract<Action, { type: 'keystroke' }>).mode = 'text';
      });
      row.appendChild(input);
    } else if (action.type === 'launchApp') {
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = 'Executable path (e.g. C:\\Windows\\notepad.exe)';
      input.value = action.path ?? '';
      input.addEventListener('input', () => {
        (draftActions[index] as Extract<Action, { type: 'launchApp' }>).path = input.value;
      });
      row.appendChild(input);
    } else {
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = 'Shell command';
      input.value = action.command ?? '';
      input.addEventListener('input', () => {
        (draftActions[index] as Extract<Action, { type: 'shellCommand' }>).command = input.value;
      });
      row.appendChild(input);
    }

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.textContent = '×';
    removeBtn.className = 'icon-only';
    removeBtn.title = 'Remove this action';
    removeBtn.addEventListener('click', () => {
      draftActions.splice(index, 1);
      renderActions(container);
    });
    row.appendChild(removeBtn);

    container.appendChild(row);
  });
}

function actionLabel(type: Action['type']): string {
  if (type === 'keystroke') return 'Type';
  if (type === 'launchApp') return 'Launch';
  return 'Shell';
}

function closeEditor(): void {
  modalBackdropEl.style.display = 'none';
  editingId = null;
}

void refresh();

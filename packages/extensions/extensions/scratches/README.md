# Scratches Extension

JetBrains-style scratch files for AiderDesk.

## Features

- **Shortcut**: `Ctrl+Shift+Alt+Insert` (also `Cmd+Shift+Alt+Insert` on macOS) opens a searchable language selector, JetBrains-style.
- **Selector**: type to filter languages, `↑`/`↓` to navigate, `Enter` to create, `Esc` to close.
- **Workspace panel**: a "Scratches" section in the workspace sidebar lists all scratch files with open (click) and delete (two-click confirm) actions.
- **Per-project storage**: scratch files live in `{projectDir}/.aider-desk/scratches/`.
- Created scratch files are opened in the built-in file editor immediately.

File naming follows JetBrains convention: `scratch.<ext>`, then `scratch_1.<ext>`, `scratch_2.<ext>`, ...

## Core requirements

Requires the core `openFileInEditor` UI component prop (injected by the renderer's ExtensionsContext). Without a matching core build, creation works but files won't open automatically in the editor.

## API usage

- `getUIComponents` — registers the `workspace-section` component
- `getUIExtensionData` — provides the scratch file list and language catalog
- `executeUIExtensionAction` — handles `create` / `delete` actions
- `triggerUIDataRefresh` — refreshes the section after create/delete

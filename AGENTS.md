                                                                            # AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Critical Project-Specific Patterns

### Import Extensions
Always use `.ts` extensions in imports, even for TypeScript files:
```typescript
import { gateway } from './gateway/server.ts';
import type { Message } from '../types.ts';
```

### Electron Architecture
- Main process loads TypeScript directly via `require('tsx/cjs')` at top of [`electron/main.cjs`](electron/main.cjs:2)
- Services are dynamically imported using `pathToFileURL` for ESM compatibility in Electron
- Renderer-to-main communication ONLY through `window.electronAPI` (exposed in [`electron/preload.cjs`](electron/preload.cjs:5))
- NEVER use raw `ipcRenderer` or `require('electron')` in renderer code

### Environment Detection
Use this pattern to detect Electron vs browser:
```typescript
const isElectron = typeof window !== 'undefined' && !!(window as any).electronAPI;
const isRenderer = typeof window !== 'undefined' && typeof window.document !== 'undefined';
```

### Gateway WebSocket
- Server runs on port **18789** (hardcoded in [`src/services/gateway/server.ts`](src/services/gateway/server.ts:20))
- Server auto-skips startup in renderer process via `isRenderer` check
- Token auth generated automatically if not provided

### Skills System
- Skills defined in `SKILL.md` files with YAML frontmatter
- Built-in skills directory: `e:/Code/Code/omniclaw/openclaw/skills` (hardcoded in [`src/services/skills/registry.ts`](src/services/skills/registry.ts:20))
- User skills directory: `~/.omniclaw/skills`

### Tailwind v4 Configuration
- Uses CSS-based config with `@theme` directive (not tailwind.config.js)
- Custom colors defined as CSS variables in [`src/index.css`](src/index.css:9-11)
- Merge utilities: `clsx` + `tailwind-merge` via `cn()` helper pattern

### File System Access
All file operations MUST go through `window.electronAPI.fs*` methods:
- `fsReadFile`, `fsWriteFile`, `fsReadDirectory`, `fsExists`
- `fsAllowDirectory` - user must explicitly grant directory permission first

### Build Commands
- `npm run dev` - Vite dev server on port 3000
- `npm run electron:dev` - Runs Vite + Electron concurrently
- `npm run electron:build` - Production build with electron-builder
- `npm run lint` - TypeScript check only (tsc --noEmit, no eslint)

### Provider System
- New providers extend `BaseProvider` in [`src/services/providers/base.ts`](src/services/providers/base.ts)
- Must implement `generateResponse()`, `generateStream()`, `getAvailableModels()`
- CLI provider exists for wrapping local AI CLI tools (ollama, etc.)

### TypeScript Config
- `"type": "module"` in package.json - all code is ESM
- `allowImportingTsExtensions: true` - enables .ts imports
- `moduleResolution: "bundler"` - Vite-compatible resolution
- `noEmit: true` - TypeScript only for type checking

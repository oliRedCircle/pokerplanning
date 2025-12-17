# Poker Plan (Planning Poker)

A lightweight Planning Poker card chooser built with Vite + React + TypeScript. Includes ESLint, Prettier, and Vitest + Testing Library.

Now includes a lightweight WebSocket server for multi-user, multi-room sessions with roles (voter/observer).

## Scripts

- `dev`: Start the Vite dev server
- `build`: Type-check and build for production
- `preview`: Preview the production build locally
- `test`: Run unit tests with Vitest
- `lint`: Lint the codebase
- `format`: Format code with Prettier

## Getting Started

```bash
# Install dependencies
npm install

# Start WebSocket server
npm run server

# Run client dev server
npm run dev

# Or start both together
npm run dev:all

# Run tests
npm test

# Build and preview
npm run build
npm run preview
```

Node.js >= 18 is required.

# Poker Plan (Planning Poker)

A lightweight Planning Poker card chooser built with Vite + React + TypeScript. Includes ESLint, Prettier, and Vitest + Testing Library.

Now includes a lightweight WebSocket server for multi-user, multi-room sessions with roles (voter/observer).

## Features

- **Room code**: the person who creates a room is its master and gets a 6-character code to share (footer, click to copy). Everybody else must enter it to join an existing room. The master role (and code) passes to the next participant if the master leaves.
- **Card decks**: the master picks the deck (Scrum, Fibonacci, T-shirt, Powers of 2, Linear). Changing it clears the current votes. Decks are defined in `server/decks.ts`.
- **Reveal**: cards are laid out on an ellipse in front of their owner (and shrink when the room is crowded). The highest/lowest estimates get a ▲/▼ badge, and a consensus triggers confetti.
- **Projectiles**: click an avatar (voter or observer) to throw an emoji at it from your own seat.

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

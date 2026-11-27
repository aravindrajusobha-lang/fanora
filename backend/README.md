# Fanora backend

The backend is maintained separately from the frontend.

## Layout

- `src/` contains the Express application, server, API routes, controllers, models, services, middleware, configuration, sockets, validators, and utilities.
- `tests/` contains the Jest tests.
- `uploads/` stores local uploaded files.
- The shared project-root `.env` holds backend settings and `VITE_` variables for the frontend; copy the backend `.env.example` template to the project root as `.env`.
- `package.json` and `package-lock.json` define backend dependencies and commands.

## Commands

Run these from the `backend/` directory:

- `npm install` installs backend dependencies.
- `npm run dev` starts the API with Nodemon.
- `npm start` starts the API.
- `npm test` runs the test suite.

The frontend lives in the sibling `frontend/` directory and is served by the backend from that location.

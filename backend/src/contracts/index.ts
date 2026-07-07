/**
 * API + real-time CONTRACT — the SOURCE OF TRUTH.
 *
 * Types, Zod schemas, and Socket.IO event names shared between the backend and
 * the frontend. The frontend keeps a mirror at `frontend/src/contracts/`; when
 * you change anything here, update that copy too.
 */
export * from './enums';
export * from './types';
export * from './schemas';
export * from './events';

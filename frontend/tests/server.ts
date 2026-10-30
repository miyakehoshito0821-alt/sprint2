// MSW server for the Vitest runs. Each test adds the handlers it needs with server.use(); an
// unhandled request fails the test so no call silently reaches the network.
import { setupServer } from 'msw/node';

export const server = setupServer();

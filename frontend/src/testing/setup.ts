import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// The app renders in Strict Mode, so do the tests: it runs effects twice and catches a missing cleanup.
configure({ reactStrictMode: true });

// Vitest runs without globals, so Testing Library does not register its cleanup by itself.
afterEach(() => {
  cleanup();
});

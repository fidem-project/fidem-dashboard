import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { mockReactFlow } from "@/testing/mock-react-flow";

// The app renders in Strict Mode, so do the tests: it runs effects twice and catches a missing cleanup.
configure({ reactStrictMode: true });

// The graphs are on many pages: the role graph and the pages of commands and events.
mockReactFlow();

// jsdom has no canvas, so the charts draw into a fake that keeps their data for the tests.
vi.mock("uplot", () => import("@/testing/fake-uplot"));

// jsdom lays nothing out, so it has no scrolling: the catalog scrolls to the entry of the address.
Element.prototype.scrollIntoView = () => undefined;

// jsdom has no pointer capture, which the select of Radix releases on a press of its trigger.
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => undefined;

// Vitest runs without globals, so Testing Library does not register its cleanup by itself.
afterEach(() => {
  cleanup();
});

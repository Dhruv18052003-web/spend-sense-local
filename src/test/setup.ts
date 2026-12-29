import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

vi.stubGlobal("__APP_VERSION__", "0.0.0-test");

// The screens read a database before they draw. On a slow or busy machine (a shared CI runner) that can take
// longer than the default one second, so wait up to five. A passing test is never slower for this.
configure({ asyncUtilTimeout: 5000 });
afterEach(cleanup);

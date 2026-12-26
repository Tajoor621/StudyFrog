import { assertStudioConfiguration } from "./lib/services/local-request";

// Next runs this hook when a server instance starts, including standalone builds.
export function register() {
  assertStudioConfiguration();
}

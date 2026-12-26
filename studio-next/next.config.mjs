import { PHASE_PRODUCTION_SERVER, PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';
import { assertStudioConfiguration } from './lib/services/local-request.ts';

export default function config(phase) {
  if (phase === PHASE_PRODUCTION_SERVER || phase === PHASE_DEVELOPMENT_SERVER) {
    assertStudioConfiguration();
  }
  return {};
}

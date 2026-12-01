/**
 * Messages between the frontend and the backend.
 */

import type { Layout, VNSettings } from './settings';

export type FrontendToBackend =
  | { type: 'get_state' }
  | { type: 'save_settings'; settings: VNSettings };

export type BackendToFrontend =
  | { type: 'state'; settings: VNSettings }
  /** Command palette: open the settings tab. */
  | { type: 'focus_tab' }
  /** Command palette: switch to this layout (or the next one when omitted). */
  | { type: 'set_layout'; layout?: Layout };

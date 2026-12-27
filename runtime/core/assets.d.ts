import type { IconManifest } from './types.js';
/** Only bounded, non-interlaced 8-bit RGB/RGBA PNG. No SVG/scripts/remote assets. */
export declare function validateIcon(m: IconManifest): Buffer;

// Regenerates src/lib/logo.ts (base64 module) from assets/logo-512.png.
import { readFileSync, writeFileSync } from 'node:fs';
const b64 = readFileSync('assets/logo-512.png').toString('base64');
writeFileSync(
  'src/lib/logo.ts',
  `// Generated from assets/logo-512.png (the 404less mark). Run: node scripts/gen-logo.mjs\n` +
    `export const LOGO_PNG_BASE64 = ${JSON.stringify(b64)};\n`,
);

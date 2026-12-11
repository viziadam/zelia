import { writeFileSync } from 'node:fs';
import { generateTokensCss } from '../src/design/tokens';

writeFileSync(new URL('../src/styles/tokens.css', import.meta.url), generateTokensCss());
console.log('src/styles/tokens.css written');

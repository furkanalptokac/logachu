import { fileURLToPath } from 'url';
import { resolve, dirname, join } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const pkgPath = join(__dirname, '../package.json');
const destination = join(__dirname, '../dist/package.json');

fs.copyFile(resolve(pkgPath), destination, (err) => {
  if (err) {
    throw err;
  }
  console.log('🚚 Logachu is ready to ship!');
});

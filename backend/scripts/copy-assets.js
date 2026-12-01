const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'src', 'redis', 'scripts');
const destDir = path.join(__dirname, '..', 'dist', 'redis', 'scripts');

fs.mkdirSync(destDir, { recursive: true });
const files = fs.readdirSync(srcDir);
for (const file of files) {
  fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
}
console.log(`Copied ${files.length} Lua scripts to dist/redis/scripts/`);


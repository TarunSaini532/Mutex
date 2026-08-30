const fs = require('fs');
const path = require('path');

let code = fs.readFileSync(path.join(__dirname, '../src/app/staff/login/page.tsx'), 'utf-8');

// Change CHITKARA_DOMAIN to '@mutex.com' for testing
code = code.replace("const CHITKARA_DOMAIN = '@chitkara.edu.in';", "const CHITKARA_DOMAIN = '@mutex.com';");

fs.writeFileSync(path.join(__dirname, '../src/app/staff/login/page.tsx'), code, 'utf-8');
console.log("Updated CHITKARA_DOMAIN to @mutex.com");

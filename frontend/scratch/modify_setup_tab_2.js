const fs = require('fs');
const path = require('path');

let code = fs.readFileSync(path.join(__dirname, '../src/app/coordinator/SetupTab.tsx'), 'utf-8');

// Remove Step 0
code = code.replace(/\{\/\* Step 0: Drive Management Landing \*\/\}[\s\S]*?(?=\{\/\* Step 1 \*\/|\/\* Step 1 \*\/)/g, '');

// Remove Start New Drive Modal
code = code.replace(/\{\/\* Start New Drive Modal \*\/\}[\s\S]*?(?=\{\/\* End Drive Confirmation Modal \*\/)/g, '');

// Save changes
fs.writeFileSync(path.join(__dirname, '../src/app/coordinator/SetupTab.tsx'), code, 'utf-8');
console.log("Removed Step 0 from SetupTab.tsx");

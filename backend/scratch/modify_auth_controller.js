const fs = require('fs');
const path = require('path');

let code = fs.readFileSync(path.join(__dirname, '../src/controllers/auth.controller.ts'), 'utf-8');

// 1. Hard-fail JWT_SECRET
code = code.replace("const JWT_SECRET = process.env.JWT_SECRET || 'supersecret';", `if (!process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const JWT_SECRET = process.env.JWT_SECRET;`);

// 2. Set-Cookie logic
const cookieLogic = `    res.cookie('mutex_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    });`;

code = code.replace(/(return res\.status\(200\)\.json\(\{\s*success: true,\s*token,\s*data: \{[\s\S]*?\}\s*\}\);)/g, cookieLogic + '\n$1');

fs.writeFileSync(path.join(__dirname, '../src/controllers/auth.controller.ts'), code, 'utf-8');
console.log("Updated auth.controller.ts");

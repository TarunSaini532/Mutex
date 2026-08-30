const jwt = require('jsonwebtoken');

async function run() {
  const spcToken = jwt.sign({ role: 'spc', panelId: 'fake-panel' }, process.env.JWT_SECRET || 'supersecret');
  
  try {
    const res = await fetch('http://localhost:3001/api/actions/callNext', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${spcToken}`
      },
      body: JSON.stringify({ panelId: 'fake-panel' })
    });
    
    const body = await res.json();
    console.log(`Status: ${res.status}`);
    console.log(`Body: ${JSON.stringify(body)}`);
  } catch (err) {
    console.error('Error hitting backend:', err.message);
  }
}
run();



async function testGetAllDrivesStats() {
  const url = 'http://127.0.0.1:3001';
  let token = '';

  const loginRes = await fetch(`${url}/api/auth/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'coord@chitkara.edu.in', password: 'password123' })
  });
  const loginData = await loginRes.json();
  if (!loginData.success) throw new Error('Login failed: ' + loginData.error);
  token = loginData.token;

  const res = await fetch(`${url}/api/setup/drives`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  console.log(JSON.stringify(data.data[0], null, 2));
}

testGetAllDrivesStats().catch(console.error);

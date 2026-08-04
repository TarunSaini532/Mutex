async function testLoginApi() {
  try {
    const res = await fetch('http://localhost:3001/api/auth/interviewer/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Interviewer A',
        password: 'password123',
        panelId: 'fake-panel'
      })
    });
    const data = await res.json();
    console.log('Response:', res.status, data);
  } catch (err: any) {
    console.error('Error:', err);
  }
}
testLoginApi();

const http = require('http');

http.get('http://localhost:3000/admin/setlists', (res) => {
    console.log('Status code:', res.statusCode);
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
        console.log('Headers location:', res.headers.location);
        console.log('Body length:', data.length);
        console.log('Route is live and responding!');
    });
}).on('error', (err) => {
    console.error('HTTP error:', err.message);
});

const http = require('http');

const postData = 'username=diaz_pathi&password=123';
const req = http.request({
    hostname: 'localhost',
    port: 3000,
    path: '/admin/login',
    method: 'POST',
    headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData)
    }
}, (res) => {
    const cookie = res.headers['set-cookie'];
    console.log('Login status:', res.statusCode);

    http.get({
        hostname: 'localhost',
        port: 3000,
        path: '/admin/songs?success=' + encodeURIComponent('Track "Test Song" added successfully!'),
        headers: { 'Cookie': cookie }
    }, (res2) => {
        let html = '';
        res2.on('data', c => html += c);
        res2.on('end', () => {
            console.log('Songs page status:', res2.statusCode);
            console.log('Has id="successBanner":', html.includes('id="successBanner"'));
            console.log('Has class="alert-success-banner":', html.includes('class="alert-success-banner"'));
            console.log('Has message text:', html.includes('Track "Test Song" added successfully!'));
            console.log('Has script.js link:', html.includes('/js/script.js'));
            console.log('Has style.css link:', html.includes('/css/style.css'));
        });
    });
});

req.write(postData);
req.end();

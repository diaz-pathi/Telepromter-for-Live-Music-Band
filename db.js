const mysql = require('mysql2');

// Use Connection Pool to prevent PROTOCOL_CONNECTION_LOST on idle timeouts
const db = mysql.createPool({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'playback_sys',
    waitForConnections: true,
    connectionLimit: 15,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000
});

// Initial connection check
db.getConnection((err, connection) => {
    if (err) {
        console.error('Error connecting with MySQL Database:', err);
        return;
    }
    console.log('Successfully connected With XAMPP MySQL Database (Pool Active)');

    // Ensure setlists table has time_signature column
    connection.query("SHOW COLUMNS FROM setlists LIKE 'time_signature'", (cErr, cRows) => {
        if (!cErr && cRows && cRows.length === 0) {
            connection.query("ALTER TABLE setlists ADD COLUMN time_signature VARCHAR(10) NOT NULL DEFAULT '4/4'", (aErr) => {
                if (aErr) console.error('Error adding time_signature column to setlists:', aErr);
                else console.log('Auto-migration: Added time_signature column to setlists table');
            });
        }
    });

    // Ensure session_setlists table has time_signature column
    connection.query("SHOW COLUMNS FROM session_setlists LIKE 'time_signature'", (sErr, sRows) => {
        if (!sErr && sRows && sRows.length === 0) {
            connection.query("ALTER TABLE session_setlists ADD COLUMN time_signature VARCHAR(10) NOT NULL DEFAULT '4/4'", (aErr) => {
                if (aErr) console.error('Error adding time_signature column to session_setlists:', aErr);
                else console.log('Auto-migration: Added time_signature column to session_setlists table');
            });
        }
    });

    connection.release();
});

module.exports = db;

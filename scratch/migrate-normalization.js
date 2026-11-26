const mysql = require('mysql2/promise');

async function migrate() {
    const db = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '',
        database: 'playback_sys'
    });

    try {
        console.log('Connected to MySQL playback_sys.');

        // 1. Check if custom_arrangement_lines exists
        const [tables] = await db.query("SHOW TABLES LIKE 'custom_arrangement_lines'");
        if (tables.length === 0) {
            console.log('Creating custom_arrangement_lines table...');
            await db.query(`
                CREATE TABLE IF NOT EXISTS \`custom_arrangement_lines\` (
                  \`line_id\` int(11) NOT NULL AUTO_INCREMENT,
                  \`ca_id\` int(11) NOT NULL,
                  \`order_number\` int(11) NOT NULL,
                  \`lyrics_text\` text DEFAULT NULL,
                  \`chords_text\` varchar(100) DEFAULT NULL,
                  PRIMARY KEY (\`line_id\`),
                  KEY \`ca_id\` (\`ca_id\`),
                  CONSTRAINT \`fk_cal_arrangement\` FOREIGN KEY (\`ca_id\`) REFERENCES \`setlists_custom_arrangements\` (\`ca_id\`) ON DELETE CASCADE ON UPDATE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
            `);
            console.log('custom_arrangement_lines table created successfully.');
        } else {
            console.log('custom_arrangement_lines table already exists.');
        }

        // 2. Check if lyrics_text column exists in setlists_custom_arrangements
        const [cols] = await db.query("SHOW COLUMNS FROM setlists_custom_arrangements LIKE 'lyrics_text'");
        if (cols.length > 0) {
            console.log('Migrating existing data from setlists_custom_arrangements...');
            const [rows] = await db.query('SELECT * FROM setlists_custom_arrangements ORDER BY setlist_id ASC, sequence_order ASC, ca_id ASC');
            console.log(`Found ${rows.length} rows in setlists_custom_arrangements.`);

            // Group by setlist_id, sequence_order, ca_name
            const groups = {};
            for (const row of rows) {
                const key = `${row.setlist_id}_${row.sequence_order}_${row.ca_name}`;
                if (!groups[key]) groups[key] = [];
                groups[key].push(row);
            }

            for (const key of Object.keys(groups)) {
                const groupRows = groups[key];
                const primaryCaId = groupRows[0].ca_id;
                console.log(`Processing group '${key}' with primary ca_id: ${primaryCaId} (${groupRows.length} lines)`);

                // Insert into custom_arrangement_lines
                for (let i = 0; i < groupRows.length; i++) {
                    const r = groupRows[i];
                    await db.query(
                        'INSERT INTO custom_arrangement_lines (ca_id, order_number, lyrics_text, chords_text) VALUES (?, ?, ?, ?)',
                        [primaryCaId, i + 1, r.lyrics_text || '', r.chords_text || '']
                    );
                }

                // Delete duplicate secondary rows from setlists_custom_arrangements
                if (groupRows.length > 1) {
                    const secondaryIds = groupRows.slice(1).map(r => r.ca_id);
                    await db.query('DELETE FROM setlists_custom_arrangements WHERE ca_id IN (?)', [secondaryIds]);
                    console.log(`Removed duplicate rows: ${secondaryIds.join(', ')}`);
                }
            }

            // Drop columns lyrics_text and chords_text from setlists_custom_arrangements
            console.log('Dropping lyrics_text and chords_text from setlists_custom_arrangements...');
            await db.query('ALTER TABLE setlists_custom_arrangements DROP COLUMN lyrics_text, DROP COLUMN chords_text');
            console.log('Columns dropped successfully.');
        } else {
            console.log('lyrics_text column already dropped from setlists_custom_arrangements.');
        }

        // 3. Verify final state
        console.log('\n--- Final state of setlists_custom_arrangements ---');
        const [finalCas] = await db.query('SELECT * FROM setlists_custom_arrangements');
        console.log(finalCas);

        console.log('\n--- Final state of custom_arrangement_lines ---');
        const [finalLines] = await db.query('SELECT * FROM custom_arrangement_lines');
        console.log(finalLines);

        console.log('\nMigration completed successfully!');
    } catch (err) {
        console.error('Migration error:', err);
    } finally {
        await db.end();
    }
}

migrate();

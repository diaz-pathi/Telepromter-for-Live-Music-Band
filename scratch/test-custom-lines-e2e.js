const mysql = require('mysql2');

const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'playback_sys'
});

db.connect((err) => {
    if (err) {
        console.error('MySQL connection error:', err);
        process.exit(1);
    }
    console.log('Connected to MySQL database playback_sys');

    // 1. Fetch song 3 sequences and lines
    const songId = 3;
    const seqSql = `
        SELECT 
            ss.sequence_id,
            ss.section_type,
            ss.sequence_number,
            sl.line_id,
            sl.order_number,
            sl.lyrics_text,
            sl.chords_text
        FROM song_sequences ss
        LEFT JOIN section_lines sl ON ss.sequence_id = sl.sequence_id
        WHERE ss.song_id = ?
        ORDER BY ss.sequence_number ASC, sl.order_number ASC
    `;

    db.query(seqSql, [songId], (sErr, rows) => {
        if (sErr) {
            console.error('Error fetching sequences:', sErr);
            process.exit(1);
        }

        console.log(`Fetched ${rows.length} line records for song ${songId}`);
        const chorusRows = rows.filter(r => r.section_type === 'Chorus');
        console.log(`Chorus section has ${chorusRows.length} lines`);

        // Build sample edited custom lines
        const editedLines = chorusRows.map((r, i) => ({
            order: i + 1,
            chords: (r.chords_text || 'C') + ' (Mod)',
            lyrics: (r.lyrics_text || '') + ' [Live Altered]'
        }));

        console.log('Sample edited lines to save:');
        console.log(editedLines.slice(0, 2));

        // 2. Pick a setlist to test insertion
        db.query('SELECT setlist_id FROM setlists LIMIT 1', (setErr, setlists) => {
            if (setErr || !setlists.length) {
                console.error('No setlists found');
                process.exit(1);
            }
            const testSetlistId = setlists[0].setlist_id;

            const finalLyrics = JSON.stringify(editedLines);
            const finalChords = editedLines.map(l => l.chords).filter(Boolean).join(' / ');

            // Insert custom arrangement
            const insertSql = `
                INSERT INTO setlists_custom_arrangements 
                (setlist_id, ca_name, arrangement_type, song_id, sequence_order, lyrics_text, chords_text)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `;

            db.query(
                insertSql,
                [testSetlistId, 'Test Custom Chorus Mod Studio', 'IN_SONG_CUSTOM', songId, 999, finalLyrics, finalChords],
                (insErr, insRes) => {
                    if (insErr) {
                        console.error('Insert error:', insErr);
                        process.exit(1);
                    }
                    const insertedCaId = insRes.insertId;
                    console.log(`Inserted custom arrangement ca_id = ${insertedCaId}`);

                    // 3. Verify record was stored with proper JSON and chords
                    db.query('SELECT * FROM setlists_custom_arrangements WHERE ca_id = ?', [insertedCaId], (vErr, vRows) => {
                        if (vErr || !vRows.length) {
                            console.error('Verification query failed:', vErr);
                            process.exit(1);
                        }

                        const record = vRows[0];
                        console.log('Stored lyrics_text length:', record.lyrics_text.length);
                        console.log('Stored chords_text:', record.chords_text);

                        const parsed = JSON.parse(record.lyrics_text);
                        console.log(`Successfully parsed stored JSON back into ${parsed.length} line items!`);
                        console.log('First parsed line:', parsed[0]);

                        // 4. Test Edit update with modified line 1
                        parsed[0].lyrics = 'Line 1 edited live in studio';
                        parsed[0].chords = 'F#m';
                        const updatedLyrics = JSON.stringify(parsed);
                        const updatedChords = parsed.map(l => l.chords).join(' / ');

                        db.query(
                            'UPDATE setlists_custom_arrangements SET lyrics_text = ?, chords_text = ? WHERE ca_id = ?',
                            [updatedLyrics, updatedChords, insertedCaId],
                            (updErr) => {
                                if (updErr) {
                                    console.error('Update error:', updErr);
                                    process.exit(1);
                                }
                                console.log('Updated arrangement with edited line 1');

                                // 5. Clean up test record
                                db.query('DELETE FROM setlists_custom_arrangements WHERE ca_id = ?', [insertedCaId], (delErr) => {
                                    console.log('Cleaned up test record. All checks PASSED!');
                                    db.end();
                                });
                            }
                        );
                    });
                }
            );
        });
    });
});

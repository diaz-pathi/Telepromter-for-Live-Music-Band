const db = require('../db.js');

async function runTest() {
    console.log('Testing session line insertion, update, delete...');

    // 1. Get first line of session 1
    db.query('SELECT * FROM session_lines WHERE session_id = 1 ORDER BY line_order ASC LIMIT 5', (err, rows) => {
        if (err) {
            console.error('Query error:', err);
            process.exit(1);
        }
        console.log(`Found ${rows.length} lines. First line ID: ${rows[0]?.session_line_id}, line_order: ${rows[0]?.line_order}`);
        const target = rows[0];
        if (!target) {
            console.log('No lines to test with.');
            process.exit(0);
        }

        const initialLineOrder = target.line_order;

        // Simulate insertion AFTER target line
        db.getConnection((connErr, conn) => {
            if (connErr) {
                console.error('Conn error:', connErr);
                process.exit(1);
            }

            conn.beginTransaction((txErr) => {
                if (txErr) {
                    conn.release();
                    console.error('Tx error:', txErr);
                    process.exit(1);
                }

                const newOrder = initialLineOrder + 1;
                conn.query('UPDATE session_lines SET line_order = line_order + 1 WHERE session_id = 1 AND line_order >= ?', [newOrder], (shiftErr) => {
                    if (shiftErr) {
                        return conn.rollback(() => { conn.release(); console.error('Shift err:', shiftErr); });
                    }

                    const insSql = `
                        INSERT INTO session_lines (
                            session_id, session_setlist_id, setlist_id, set_order, item_order,
                            line_order, item_type, target_id, source_line_id, song_id,
                            song_title, section_name, artist, chords_text, lyrics_text,
                            ableton_position, notes
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, NULL)
                    `;

                    conn.query(insSql, [
                        1, target.session_setlist_id, target.setlist_id, target.set_order, target.item_order,
                        newOrder, target.item_type || 'STANDARD', target.target_id, target.song_id,
                        target.song_title, target.section_name, target.artist,
                        'C#m7 Bsus4', 'Test inserted line lyrics', '45.3'
                    ], (insErr, insRes) => {
                        if (insErr) {
                            return conn.rollback(() => { conn.release(); console.error('Ins err:', insErr); });
                        }

                        const insertedId = insRes.insertId;
                        console.log(`Successfully inserted line ID: ${insertedId} at line_order: ${newOrder}`);

                        // Now verify subsequent line orders
                        conn.query('SELECT session_line_id, line_order, chords_text, lyrics_text, ableton_position FROM session_lines WHERE session_id = 1 ORDER BY line_order ASC LIMIT 6', (chkErr, chkRows) => {
                            if (chkErr) {
                                return conn.rollback(() => { conn.release(); console.error('Chk err:', chkErr); });
                            }
                            console.log('Lines after insert:');
                            console.table(chkRows);

                            // Now delete the inserted line
                            conn.query('DELETE FROM session_lines WHERE session_line_id = ? AND session_id = 1', [insertedId], (delErr) => {
                                if (delErr) {
                                    return conn.rollback(() => { conn.release(); console.error('Del err:', delErr); });
                                }
                                conn.query('UPDATE session_lines SET line_order = line_order - 1 WHERE session_id = 1 AND line_order > ?', [newOrder], (shiftBackErr) => {
                                    if (shiftBackErr) {
                                        return conn.rollback(() => { conn.release(); console.error('Shift back err:', shiftBackErr); });
                                    }

                                    conn.commit((commitErr) => {
                                        if (commitErr) {
                                            return conn.rollback(() => { conn.release(); console.error('Commit err:', commitErr); });
                                        }
                                        conn.release();
                                        console.log('Transaction committed successfully! Restored clean state.');

                                        db.query('SELECT session_line_id, line_order, chords_text, lyrics_text FROM session_lines WHERE session_id = 1 ORDER BY line_order ASC LIMIT 5', (finErr, finRows) => {
                                            console.log('Lines after restore:');
                                            console.table(finRows);
                                            process.exit(0);
                                        });
                                    });
                                });
                            });
                        });
                    });
                });
            });
        });
    });
}

runTest();

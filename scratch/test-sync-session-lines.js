const db = require('../db.js');

function syncSessionLines(sessionId, callback) {
    const querySetlists = `
        SELECT ss.session_setlist_id, ss.session_id, ss.setlist_id, ss.set_order, s.setlist_name
        FROM session_setlists ss
        JOIN setlists s ON ss.setlist_id = s.setlist_id
        WHERE ss.session_id = ?
        ORDER BY ss.set_order ASC, ss.session_setlist_id ASC
    `;

    db.query(querySetlists, [sessionId], (err, sessionSetlists) => {
        if (err) return callback(err);
        if (!sessionSetlists || sessionSetlists.length === 0) {
            db.query('DELETE FROM session_lines WHERE session_id = ?', [sessionId], (delErr) => {
                if (delErr) return callback(delErr);
                return callback(null, { syncedCount: 0, itemsCount: 0 });
            });
            return;
        }

        db.query('SELECT * FROM session_lines WHERE session_id = ?', [sessionId], (exErr, existingRows) => {
            if (exErr) return callback(exErr);

            const primaryMap = new Map();
            const fallbackMap = new Map();

            (existingRows || []).forEach(row => {
                if (row.ableton_position || row.notes) {
                    const val = {
                        ableton_position: row.ableton_position || null,
                        notes: row.notes || null
                    };
                    primaryMap.set(`${row.session_setlist_id}_${row.item_order}_${row.source_line_id}`, val);
                    fallbackMap.set(`${row.setlist_id}_${row.source_line_id}`, val);
                }
            });

            let compiledLines = [];
            let processedSetlists = 0;

            sessionSetlists.forEach((ss, ssIndex) => {
                const qStandard = `
                    SELECT 
                        si.item_id, 
                        si.sequence_order,
                        'STANDARD' AS item_type,
                        sq.sequence_id AS target_id,
                        sq.song_id,
                        s.title AS song_title,
                        s.artist,
                        sq.section_type AS section_name,
                        sql_l.line_id AS source_line_id,
                        sql_l.line_number,
                        sql_l.chords_text,
                        sql_l.lyrics_text
                    FROM setlist_items si
                    JOIN song_sequences sq ON si.sequence_id = sq.sequence_id
                    JOIN songs s ON sq.song_id = s.id
                    LEFT JOIN song_sequence_lines sql_l ON sq.sequence_id = sql_l.sequence_id
                    WHERE si.setlist_id = ?
                    ORDER BY si.sequence_order ASC, sql_l.line_number ASC
                `;

                const qCustom = `
                    SELECT 
                        ci.custom_item_id AS item_id,
                        ci.sequence_order,
                        ci.item_type,
                        ci.custom_item_id AS target_id,
                        ci.song_id,
                        COALESCE(s.title, ci.title) AS song_title,
                        s.artist,
                        COALESCE(ci.section_name, ci.item_type) AS section_name,
                        cl.custom_line_id AS source_line_id,
                        cl.line_number,
                        cl.chords_text,
                        cl.lyrics_text
                    FROM setlist_custom_items ci
                    LEFT JOIN songs s ON ci.song_id = s.id
                    LEFT JOIN setlist_custom_lines cl ON ci.custom_item_id = cl.custom_item_id
                    WHERE ci.setlist_id = ?
                    ORDER BY ci.sequence_order ASC, cl.line_number ASC
                `;

                db.query(qStandard, [ss.setlist_id], (stdErr, stdRows) => {
                    if (stdErr) return callback(stdErr);

                    db.query(qCustom, [ss.setlist_id], (cErr, custRows) => {
                        if (cErr) return callback(cErr);

                        const allItemsMap = new Map();

                        (stdRows || []).forEach(r => {
                            const key = `STD_${r.item_id}`;
                            if (!allItemsMap.has(key)) {
                                allItemsMap.set(key, {
                                    sequence_order: r.sequence_order,
                                    item_type: r.item_type,
                                    target_id: r.target_id,
                                    song_id: r.song_id,
                                    song_title: r.song_title,
                                    artist: r.artist,
                                    section_name: r.section_name,
                                    lines: []
                                });
                            }
                            if (r.source_line_id) {
                                allItemsMap.get(key).lines.push({
                                    source_line_id: r.source_line_id,
                                    line_number: r.line_number,
                                    chords_text: r.chords_text || '',
                                    lyrics_text: r.lyrics_text || ''
                                });
                            }
                        });

                        (custRows || []).forEach(r => {
                            const key = `CUST_${r.item_id}`;
                            if (!allItemsMap.has(key)) {
                                allItemsMap.set(key, {
                                    sequence_order: r.sequence_order,
                                    item_type: r.item_type,
                                    target_id: r.target_id,
                                    song_id: r.song_id,
                                    song_title: r.song_title,
                                    artist: r.artist,
                                    section_name: r.section_name,
                                    lines: []
                                });
                            }
                            if (r.source_line_id) {
                                allItemsMap.get(key).lines.push({
                                    source_line_id: r.source_line_id,
                                    line_number: r.line_number,
                                    chords_text: r.chords_text || '',
                                    lyrics_text: r.lyrics_text || ''
                                });
                            }
                        });

                        const sortedItems = Array.from(allItemsMap.values()).sort((a, b) => a.sequence_order - b.sequence_order);

                        const thisSetlistLines = [];
                        let itemCounter = 0;

                        sortedItems.forEach(item => {
                            itemCounter++;
                            if (item.lines.length === 0) {
                                thisSetlistLines.push({
                                    session_id: ss.session_id,
                                    session_setlist_id: ss.session_setlist_id,
                                    setlist_id: ss.setlist_id,
                                    set_order: ss.set_order,
                                    item_order: itemCounter,
                                    item_type: item.item_type,
                                    target_id: item.target_id,
                                    source_line_id: null,
                                    song_id: item.song_id,
                                    song_title: item.song_title,
                                    section_name: item.section_name,
                                    artist: item.artist,
                                    chords_text: '',
                                    lyrics_text: ''
                                });
                            } else {
                                item.lines.forEach(l => {
                                    thisSetlistLines.push({
                                        session_id: ss.session_id,
                                        session_setlist_id: ss.session_setlist_id,
                                        setlist_id: ss.setlist_id,
                                        set_order: ss.set_order,
                                        item_order: itemCounter,
                                        item_type: item.item_type,
                                        target_id: item.target_id,
                                        source_line_id: l.source_line_id,
                                        song_id: item.song_id,
                                        song_title: item.song_title,
                                        section_name: item.section_name,
                                        artist: item.artist,
                                        chords_text: l.chords_text,
                                        lyrics_text: l.lyrics_text
                                    });
                                });
                            }
                        });

                        compiledLines[ssIndex] = thisSetlistLines;
                        processedSetlists++;

                        if (processedSetlists === sessionSetlists.length) {
                            const flatLines = compiledLines.flat();

                            const finalLines = flatLines.map((fl, idx) => {
                                const pKey = `${fl.session_setlist_id}_${fl.item_order}_${fl.source_line_id}`;
                                const fKey = `${fl.setlist_id}_${fl.source_line_id}`;
                                const preserved = primaryMap.get(pKey) || fallbackMap.get(fKey) || {};

                                return [
                                    fl.session_id,
                                    fl.session_setlist_id,
                                    fl.setlist_id,
                                    fl.set_order,
                                    fl.item_order,
                                    idx + 1,
                                    fl.item_type,
                                    fl.target_id,
                                    fl.source_line_id,
                                    fl.song_id,
                                    fl.song_title,
                                    fl.section_name,
                                    fl.artist,
                                    fl.chords_text,
                                    fl.lyrics_text,
                                    preserved.ableton_position || null,
                                    preserved.notes || null
                                ];
                            });

                            if (finalLines.length === 0) {
                                db.query('DELETE FROM session_lines WHERE session_id = ?', [sessionId], (delErr) => {
                                    if (delErr) return callback(delErr);
                                    return callback(null, { syncedCount: 0 });
                                });
                                return;
                            }

                            db.getConnection((connErr, conn) => {
                                if (connErr) return callback(connErr);

                                conn.beginTransaction((txErr) => {
                                    if (txErr) {
                                        conn.release();
                                        return callback(txErr);
                                    }

                                    conn.query('DELETE FROM session_lines WHERE session_id = ?', [sessionId], (dErr) => {
                                        if (dErr) {
                                            return conn.rollback(() => {
                                                conn.release();
                                                callback(dErr);
                                            });
                                        }

                                        const insertSql = `
                                            INSERT INTO session_lines (
                                                session_id, session_setlist_id, setlist_id, set_order, item_order,
                                                line_order, item_type, target_id, source_line_id, song_id,
                                                song_title, section_name, artist, chords_text, lyrics_text,
                                                ableton_position, notes
                                            ) VALUES ?
                                        `;

                                        conn.query(insertSql, [finalLines], (insErr, insRes) => {
                                            if (insErr) {
                                                return conn.rollback(() => {
                                                    conn.release();
                                                    callback(insErr);
                                                });
                                            }

                                            conn.commit((cErr) => {
                                                if (cErr) {
                                                    return conn.rollback(() => {
                                                        conn.release();
                                                        callback(cErr);
                                                    });
                                                }
                                                conn.release();
                                                console.log(`Synced ${finalLines.length} lines for session #${sessionId}`);
                                                return callback(null, { syncedCount: finalLines.length });
                                            });
                                        });
                                    });
                                });
                            });
                        }
                    });
                });
            });
        });
    });
}

// Test sync and setting Ableton beat positions like 12.1, 12.2
syncSessionLines(1, (err, res) => {
    if (err) {
        console.error('Sync failed:', err);
        process.exit(1);
    }
    console.log('Sync successful:', res);

    // Test saving an Ableton position like 12.1 and 12.2
    db.query('SELECT session_line_id, line_order, song_title, section_name FROM session_lines WHERE session_id = 1 ORDER BY line_order ASC LIMIT 2', (qErr, lines) => {
        if (qErr) throw qErr;
        console.log('Sample lines:', lines);
        if (lines.length >= 2) {
            db.query('UPDATE session_lines SET ableton_position = ? WHERE session_line_id = ?', ['12.1', lines[0].session_line_id], (uErr1) => {
                if (uErr1) throw uErr1;
                db.query('UPDATE session_lines SET ableton_position = ? WHERE session_line_id = ?', ['12.2', lines[1].session_line_id], (uErr2) => {
                    if (uErr2) throw uErr2;
                    console.log('Updated sample lines with Ableton positions 12.1 and 12.2!');

                    // Verify re-sync preserves these positions!
                    syncSessionLines(1, (sync2Err, sync2Res) => {
                        if (sync2Err) throw sync2Err;
                        console.log('Re-sync completed:', sync2Res);

                        db.query('SELECT session_line_id, line_order, song_title, section_name, ableton_position FROM session_lines WHERE session_id = 1 ORDER BY line_order ASC LIMIT 2', (chkErr, chkRows) => {
                            if (chkErr) throw chkErr;
                            console.log('Preserved positions after sync:', chkRows);
                            process.exit(0);
                        });
                    });
                });
            });
        } else {
            process.exit(0);
        }
    });
});

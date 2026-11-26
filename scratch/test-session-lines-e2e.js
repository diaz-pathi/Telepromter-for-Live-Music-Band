const db = require('../db.js');
const http = require('http');

console.log('--- Testing session_lines in MySQL database ---');

db.query('SELECT COUNT(*) AS total_count FROM session_lines WHERE session_id = 1', (err, res) => {
    if (err) {
        console.error('Error querying session_lines:', err);
        process.exit(1);
    }
    console.log('Total lines in session_lines for Session #1:', res[0].total_count);

    db.query(`
        SELECT 
            session_line_id, session_id, set_order, item_order, line_order, 
            song_title, section_name, chords_text, lyrics_text, 
            ableton_beat, ableton_position, ableton_cue_marker 
        FROM session_lines 
        WHERE session_id = 1 
        ORDER BY line_order ASC 
        LIMIT 5
    `, (err2, rows) => {
        if (err2) {
            console.error('Error fetching sample rows:', err2);
            process.exit(1);
        }
        console.log('Sample 5 lines from session_lines table:');
        rows.forEach(r => {
            console.log(`[#${r.line_order}] Set #${r.set_order} | ${r.song_title} (${r.section_name}) | Chords: "${r.chords_text}" | Lyrics: "${r.lyrics_text}" | Ableton POS: ${r.ableton_position} | BEAT: ${r.ableton_beat} | CUE: ${r.ableton_cue_marker}`);
        });

        // Test updating Ableton timing on line #1
        const testLineId = rows[0].session_line_id;
        const testBeat = '4';
        const testPos = '1.1.1';
        const testCue = 'Intro Start';

        db.query(`
            UPDATE session_lines 
            SET ableton_beat = ?, ableton_position = ?, ableton_cue_marker = ? 
            WHERE session_line_id = ?
        `, [testBeat, testPos, testCue, testLineId], (updErr, updRes) => {
            if (updErr) {
                console.error('Update error:', updErr);
                process.exit(1);
            }
            console.log(`\nUpdated session_line_id ${testLineId} with Beat="${testBeat}", Pos="${testPos}", Cue="${testCue}"`);

            db.query('SELECT session_line_id, ableton_beat, ableton_position, ableton_cue_marker FROM session_lines WHERE session_line_id = ?', [testLineId], (chkErr, chkRes) => {
                if (chkErr) console.error(chkErr);
                console.log('Verified updated record in session_lines:', chkRes[0]);
                process.exit(0);
            });
        });
    });
});

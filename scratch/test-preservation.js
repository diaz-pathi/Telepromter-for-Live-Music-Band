const db = require('../db.js');
const { execSync } = require('child_process');

db.query(
    'UPDATE session_lines SET ableton_position = ?, ableton_beat = ?, ableton_cue_marker = ? WHERE session_id = 1 AND line_order = 5',
    ['16.2.1', '3', 'Verse Cue'],
    (err, res) => {
        if (err) throw err;
        console.log('1. Set Ableton data on line 5');

        // Now run test-sync-session-lines.js
        console.log('2. Running sync...');
        execSync('node scratch/test-sync-session-lines.js', { stdio: 'inherit' });

        // Check if line 5 preserved the values!
        db.query(
            'SELECT line_order, song_title, section_name, chords_text, lyrics_text, ableton_beat, ableton_position, ableton_cue_marker FROM session_lines WHERE session_id = 1 AND line_order = 5',
            (err2, rows) => {
                if (err2) throw err2;
                console.log('3. Line 5 after re-sync:');
                console.log(rows);
                process.exit(0);
            }
        );
    }
);

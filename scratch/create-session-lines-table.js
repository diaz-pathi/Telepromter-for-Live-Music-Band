const db = require('../db.js');

const sql = `
CREATE TABLE IF NOT EXISTS \`session_lines\` (
  \`session_line_id\` int(11) NOT NULL AUTO_INCREMENT,
  \`session_id\` int(11) NOT NULL,
  \`session_setlist_id\` int(11) NOT NULL,
  \`setlist_id\` int(11) NOT NULL,
  \`set_order\` int(11) NOT NULL DEFAULT 1,
  \`item_order\` int(11) NOT NULL DEFAULT 1,
  \`line_order\` int(11) NOT NULL,
  \`item_type\` varchar(50) NOT NULL DEFAULT 'STANDARD',
  \`target_id\` int(11) DEFAULT NULL,
  \`source_line_id\` int(11) DEFAULT NULL,
  \`song_id\` int(11) DEFAULT NULL,
  \`song_title\` varchar(255) DEFAULT NULL,
  \`section_name\` varchar(255) DEFAULT NULL,
  \`artist\` varchar(255) DEFAULT NULL,
  \`chords_text\` varchar(255) DEFAULT NULL,
  \`lyrics_text\` text DEFAULT NULL,
  \`ableton_beat\` varchar(50) DEFAULT NULL,
  \`ableton_position\` varchar(50) DEFAULT NULL,
  \`ableton_cue_marker\` varchar(100) DEFAULT NULL,
  \`notes\` varchar(255) DEFAULT NULL,
  \`created_at\` timestamp NOT NULL DEFAULT current_timestamp(),
  \`updated_at\` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (\`session_line_id\`),
  KEY \`idx_sl_session\` (\`session_id\`),
  KEY \`idx_sl_session_setlist\` (\`session_setlist_id\`),
  KEY \`idx_sl_setlist\` (\`setlist_id\`),
  KEY \`idx_sl_order\` (\`session_id\`, \`line_order\`),
  CONSTRAINT \`fk_sl_session\` FOREIGN KEY (\`session_id\`) REFERENCES \`sessions\` (\`session_id\`) ON DELETE CASCADE,
  CONSTRAINT \`fk_sl_session_setlist\` FOREIGN KEY (\`session_setlist_id\`) REFERENCES \`session_setlists\` (\`session_setlist_id\`) ON DELETE CASCADE,
  CONSTRAINT \`fk_sl_setlist\` FOREIGN KEY (\`setlist_id\`) REFERENCES \`setlists\` (\`setlist_id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
`;

db.query(sql, (err, res) => {
    if (err) {
        console.error('Error creating session_lines table:', err);
        process.exit(1);
    }
    console.log('session_lines table created successfully!');
    db.query('DESCRIBE session_lines', (err2, desc) => {
        if (err2) console.error(err2);
        else console.log('session_lines schema:', desc);
        process.exit(0);
    });
});

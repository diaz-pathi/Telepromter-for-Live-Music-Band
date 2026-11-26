const db = require('../db');
const sql = `
    SELECT 
        ss.session_id, 
        ss.session_setlist_id, 
        ss.set_order, 
        ss.setlist_id, 
        s.setlist_name, 
        ss.time_signature, 
        s.time_signature as orig_sig, 
        MIN(CAST(SUBSTRING_INDEX(sl.ableton_position, '.', 1) AS UNSIGNED)) as min_bar, 
        MAX(CAST(SUBSTRING_INDEX(sl.ableton_position, '.', 1) AS UNSIGNED)) as max_bar 
    FROM session_setlists ss 
    JOIN setlists s ON ss.setlist_id = s.setlist_id 
    LEFT JOIN session_lines sl ON ss.session_setlist_id = sl.session_setlist_id 
        AND sl.ableton_position IS NOT NULL AND sl.ableton_position != '' 
    GROUP BY ss.session_setlist_id 
    ORDER BY ss.session_id, ss.set_order
`;
db.query(sql, (err, rows) => {
    if (err) console.error(err);
    else console.log(JSON.stringify(rows, null, 2));
    process.exit(0);
});

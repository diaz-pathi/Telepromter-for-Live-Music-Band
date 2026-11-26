const db = require('../db');
const sessId = 2;
const setlistsSql = `
    SELECT 
        ss.session_setlist_id,
        ss.session_id,
        ss.set_order,
        s.setlist_id,
        s.setlist_name,
        COALESCE(
            (SELECT so.time_signature FROM session_lines sl JOIN songs so ON sl.song_id = so.song_id WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
            '4/4'
        ) AS time_signature,
        COALESCE(
            (SELECT so.default_bpm FROM session_lines sl JOIN songs so ON sl.song_id = so.song_id WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
            95
        ) AS default_bpm,
        COALESCE(
            (SELECT so.default_key FROM session_lines sl JOIN songs so ON sl.song_id = so.song_id WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
            'C'
        ) AS default_key,
        COALESCE(
            (SELECT sl.song_title FROM session_lines sl WHERE sl.session_id = ss.session_id AND sl.setlist_id = ss.setlist_id LIMIT 1),
            s.setlist_name
        ) AS song_title
    FROM session_setlists ss
    JOIN setlists s ON ss.setlist_id = s.setlist_id
    WHERE ss.session_id = ?
    ORDER BY ss.set_order ASC
`;

db.query(setlistsSql, [sessId], (setErr, setlistRows) => {
    const setlists = setlistRows || [];
    const currentSetlist = setlists.length > 0 ? setlists[0] : null;
    const nextSetlist = setlists.length > 1 ? setlists[1] : null;

    const linesSql = `
        SELECT 
            session_line_id,
            session_id,
            setlist_id,
            set_order,
            item_order,
            line_order,
            song_id,
            song_title,
            section_name,
            chords_text,
            lyrics_text,
            ableton_position
        FROM session_lines
        WHERE session_id = ?
        ORDER BY set_order ASC, item_order ASC, line_order ASC, session_line_id ASC
    `;

    db.query(linesSql, [sessId], (linesErr, lineRows) => {
        const lines = lineRows || [];
        console.log('CURRENT SETLIST:', currentSetlist);
        console.log('NEXT SETLIST:', nextSetlist);
        console.log('LINES COUNT:', lines.length);
        console.log('TIME SIGNATURE:', currentSetlist ? currentSetlist.time_signature : '4/4');
        console.log('BPM:', currentSetlist ? currentSetlist.default_bpm : 95);
        process.exit();
    });
});

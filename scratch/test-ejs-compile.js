const ejs = require('ejs');
const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../views/admin-setlists.ejs');
const content = fs.readFileSync(filePath, 'utf8');

// Mock data matching server.js
const mockData = {
    pageTitle: 'Manage Setlists',
    isAdminPage: true,
    activeTab: 'setlists',
    adminUser: 'Admin',
    setlists: [
        {
            setlist_id: 1,
            setlist_name: 'Main Show Test Set',
            standard_count: 2,
            transition_count: 1,
            in_song_count: 1,
            total_items: 4,
            items: [
                {
                    item_id: 101,
                    setlist_id: 1,
                    sequence_order: 1,
                    is_custom: 0,
                    song_id: 3,
                    song_title: 'හිනැහෙන්නේ මන්',
                    song_artist: 'Artist',
                    section_type: 'Verse 1',
                    first_lyric: 'Line 1 preview',
                    default_bpm: 110,
                    default_key: 'C'
                },
                {
                    ca_id: 201,
                    setlist_id: 1,
                    sequence_order: 2,
                    is_custom: 1,
                    arrangement_type: 'TRANSITION',
                    ca_name: 'Drum Segue',
                    song_id: 3,
                    song_title: 'හිනැහෙන්නේ මන්',
                    song_artist: 'Artist',
                    lyrics_text: JSON.stringify([
                        { order: 1, chords: 'Em', lyrics: 'Bridge to chorus' },
                        { order: 2, chords: 'D', lyrics: 'Fade drums' }
                    ]),
                    chords_text: 'Em / D',
                    default_bpm: 110
                },
                {
                    ca_id: 202,
                    setlist_id: 1,
                    sequence_order: 3,
                    is_custom: 1,
                    arrangement_type: 'IN_SONG_CUSTOM',
                    ca_name: 'Custom Chorus Mod',
                    song_id: 4,
                    song_title: 'පියමැන්නේ',
                    song_artist: 'Artist',
                    lyrics_text: JSON.stringify([
                        { order: 1, chords: 'C', lyrics: 'Custom lyric line 1' },
                        { order: 2, chords: 'G', lyrics: 'Custom lyric line 2' }
                    ]),
                    chords_text: 'C / G',
                    default_bpm: 120
                }
            ]
        }
    ],
    songs: [
        {
            song_id: 3,
            title: 'හිනැහෙන්නේ මන්',
            artist: 'Artist',
            default_bpm: 110,
            sections: [
                {
                    sequence_id: 50,
                    section_type: 'Chorus',
                    sequence_number: 1,
                    first_lyric: 'හිනැහෙන්නේ මන්',
                    lines: [
                        { line_id: 1, order_number: 1, chords_text: 'G', lyrics_text: 'හිනැහෙන්නේ මන්' },
                        { line_id: 2, order_number: 2, chords_text: 'D', lyrics_text: 'නුඹ දැකලා' }
                    ]
                }
            ]
        }
    ],
    setlistCount: 1,
    totalItemsCount: 4,
    totalSectionsCount: 2,
    totalCustomCount: 2,
    songCount: 1,
    memberCount: 5,
    sessionCount: 2,
    connectedClients: 1,
    success: null,
    error: null,
    selectedSetlistId: 1
};

try {
    const rendered = ejs.render(content, mockData, {
        views: [path.join(__dirname, '../views')]
    });
    console.log('EJS compiled successfully! Length:', rendered.length);
    if (rendered.includes('2 Lines') && rendered.includes('Custom Chorus Mod') && rendered.includes('CLIENT_SONGS')) {
        console.log('SUCCESS: All elements rendered correctly!');
    } else {
        console.log('WARNING: Some expected strings were not in rendered output');
    }
} catch (err) {
    console.error('EJS compilation error:', err);
    process.exit(1);
}

const http = require('http');
const db = require('../db');
const ejs = require('ejs');
const path = require('path');

async function runTests() {
    console.log('=== 1. TESTING EJS TEMPLATE COMPILATION ===');
    
    // Test admin-songs.ejs rendering with sample data
    const mockSongs = [
        {
            song_id: 3,
            id: 3,
            title: 'හිනැහෙන්නේ මන්',
            artist: 'Ranindu',
            default_bpm: 95,
            default_key: 'Cm',
            time_signature: '4/4',
            lyrics_count: 5,
            chords_count: 5
        },
        {
            song_id: 4,
            id: 4,
            title: 'පියමැන්නේ',
            artist: 'Jaya Sri',
            default_bpm: 130,
            default_key: 'Gm',
            time_signature: '4/4',
            lyrics_count: 4,
            chords_count: 0
        }
    ];

    try {
        const rendered = await ejs.renderFile(path.join(__dirname, '..', 'views', 'admin-songs.ejs'), {
            activeTab: 'songs',
            songs: mockSongs,
            songCount: mockSongs.length,
            memberCount: 6,
            sessionCount: 2,
            success: 'Track "හිනැහෙන්නේ මන්" details updated successfully!',
            connectedClients: 1,
            isAdminPage: true,
            adminUser: 'diaz_pathi',
            adminName: 'Lakshitha Kaveen Diaz Pathinayake'
        });

        console.log('✅ admin-songs.ejs compiled successfully! Length:', rendered.length);
        
        // Assertions
        const hasEditModal = rendered.includes('id="editSongModal"');
        const hasEditCardBtn = rendered.includes('btn-song-card-edit');
        const hasTagEditBtn = rendered.includes('tag-edit-btn');
        const hasOpenEditScript = rendered.includes('openEditSongModal');
        const hasBpmEditWarning = rendered.includes('editBpmWarningMessage');
        const hasSuccessBanner = rendered.includes('id="successBanner"');
        const hasNotoSinhala = rendered.includes('Noto+Sans+Sinhala');

        console.log('Check hasEditModal:', hasEditModal ? 'PASS' : 'FAIL');
        console.log('Check hasEditCardBtn:', hasEditCardBtn ? 'PASS' : 'FAIL');
        console.log('Check hasTagEditBtn:', hasTagEditBtn ? 'PASS' : 'FAIL');
        console.log('Check hasOpenEditScript:', hasOpenEditScript ? 'PASS' : 'FAIL');
        console.log('Check hasBpmEditWarning:', hasBpmEditWarning ? 'PASS' : 'FAIL');
        console.log('Check hasSuccessBanner:', hasSuccessBanner ? 'PASS' : 'FAIL');
        console.log('Check hasNotoSinhala in header:', hasNotoSinhala ? 'PASS' : 'FAIL');

        if (!hasEditModal || !hasEditCardBtn || !hasTagEditBtn || !hasOpenEditScript || !hasBpmEditWarning || !hasSuccessBanner || !hasNotoSinhala) {
            throw new Error('One or more EJS template assertions failed!');
        }
    } catch (err) {
        console.error('❌ EJS Render Error:', err);
        process.exit(1);
    }

    console.log('\n=== 2. TESTING DATABASE UPDATE ROUTE LOGIC ===');
    
    // Save original song 3 values
    db.query('SELECT * FROM songs WHERE song_id = 3', (err, rows) => {
        if (err || !rows || rows.length === 0) {
            console.error('Failed to get song 3:', err);
            process.exit(1);
        }
        const original = rows[0];
        console.log('Original song 3:', original);

        // Test update query directly with updated values
        const updatedTitle = 'හිනැහෙන්නේ මන් (Live Version)';
        const updatedBpm = 98;
        const updatedKey = 'Cm';
        const updatedMeter = '4/4';
        const updatedArtist = 'Ranindu ft. Neon Vibes';

        db.query(
            'UPDATE songs SET title = ?, artist = ?, default_bpm = ?, default_key = ?, time_signature = ? WHERE song_id = ?',
            [updatedTitle, updatedArtist, updatedBpm, updatedKey, updatedMeter, 3],
            (updateErr, updateRes) => {
                if (updateErr) {
                    console.error('Update error:', updateErr);
                    process.exit(1);
                }
                console.log('✅ Update query executed successfully. Rows affected:', updateRes.affectedRows);

                // Verify updated data in DB
                db.query('SELECT * FROM songs WHERE song_id = 3', (verifyErr, updatedRows) => {
                    if (verifyErr || !updatedRows || updatedRows.length === 0) {
                        console.error('Verification error:', verifyErr);
                        process.exit(1);
                    }
                    console.log('✅ Verified updated song row in MySQL:', updatedRows[0]);

                    // Restore original data so user DB is clean
                    db.query(
                        'UPDATE songs SET title = ?, artist = ?, default_bpm = ?, default_key = ?, time_signature = ? WHERE song_id = ?',
                        [original.title, original.artist, original.default_bpm, original.default_key, original.time_signature, 3],
                        (restoreErr) => {
                            if (restoreErr) console.error('Restore error:', restoreErr);
                            else console.log('✅ Restored song 3 to original state.');
                            db.end();
                            console.log('\n🎉 ALL TESTS PASSED SUCCESSFULLY!');
                            process.exit(0);
                        }
                    );
                });
            }
        );
    });
}

runTests();

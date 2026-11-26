const mysql = require('mysql2/promise');

async function testNormalized() {
    const db = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '',
        database: 'playback_sys'
    });

    try {
        console.log('Testing Normalized Custom Arrangements Schema & Operations...');

        // 1. Check existing arrangement
        const [existingCas] = await db.query('SELECT * FROM setlists_custom_arrangements WHERE ca_id = 20');
        console.log('Existing CA row 20:', existingCas[0]);

        const [existingLines] = await db.query('SELECT * FROM custom_arrangement_lines WHERE ca_id = 20 ORDER BY order_number ASC');
        console.log(`Existing lines for CA 20 (${existingLines.length} lines):`);
        existingLines.forEach(l => console.log(`  Line ${l.order_number}: [${l.chords_text}] ${l.lyrics_text}`));

        if (existingLines.length !== 8) {
            throw new Error(`Expected 8 lines for CA 20, got ${existingLines.length}`);
        }

        // 2. Test ADD new custom arrangement
        console.log('\n--- Testing INSERT (Add New Arrangement with 3 lines) ---');
        const [addRes] = await db.query(
            'INSERT INTO setlists_custom_arrangements (setlist_id, song_id, ca_name, arrangement_type, sequence_order) VALUES (?, ?, ?, ?, ?)',
            [1, null, 'Test Transition Normalize', 'TRANSITION', 99]
        );
        const testCaId = addRes.insertId;
        console.log(`Created test arrangement with ca_id: ${testCaId}`);

        const testLines = [
            [testCaId, 1, 'Intro line 1', 'C | G'],
            [testCaId, 2, 'Intro line 2', 'Am | F'],
            [testCaId, 3, 'Intro line 3', 'G | C']
        ];
        await db.query(
            'INSERT INTO custom_arrangement_lines (ca_id, order_number, lyrics_text, chords_text) VALUES ?',
            [testLines]
        );

        // Verify child lines inserted
        const [insertedChild] = await db.query('SELECT * FROM custom_arrangement_lines WHERE ca_id = ? ORDER BY order_number', [testCaId]);
        console.log(`Verified ${insertedChild.length} child lines in custom_arrangement_lines.`);
        if (insertedChild.length !== 3) throw new Error('Add lines failed');

        // 3. Test UPDATE (Edit)
        console.log('\n--- Testing UPDATE (Edit to 2 lines) ---');
        await db.query(
            'UPDATE setlists_custom_arrangements SET ca_name = ?, arrangement_type = ?, sequence_order = ? WHERE ca_id = ?',
            ['Updated Transition Name', 'TRANSITION', 100, testCaId]
        );
        await db.query('DELETE FROM custom_arrangement_lines WHERE ca_id = ?', [testCaId]);
        const updatedLines = [
            [testCaId, 1, 'Updated line 1', 'Em | C'],
            [testCaId, 2, 'Updated line 2', 'D | G']
        ];
        await db.query(
            'INSERT INTO custom_arrangement_lines (ca_id, order_number, lyrics_text, chords_text) VALUES ?',
            [updatedLines]
        );

        const [afterUpdateParent] = await db.query('SELECT * FROM setlists_custom_arrangements WHERE ca_id = ?', [testCaId]);
        const [afterUpdateChild] = await db.query('SELECT * FROM custom_arrangement_lines WHERE ca_id = ?', [testCaId]);
        console.log('Updated Parent:', afterUpdateParent[0].ca_name, afterUpdateParent[0].sequence_order);
        console.log(`Updated Child count: ${afterUpdateChild.length}`);
        if (afterUpdateParent[0].ca_name !== 'Updated Transition Name' || afterUpdateChild.length !== 2) {
            throw new Error('Update failed');
        }

        // 4. Test DELETE (Check Cascade)
        console.log('\n--- Testing DELETE (Check ON DELETE CASCADE) ---');
        await db.query('DELETE FROM setlists_custom_arrangements WHERE ca_id = ?', [testCaId]);

        const [verifyParentGone] = await db.query('SELECT * FROM setlists_custom_arrangements WHERE ca_id = ?', [testCaId]);
        const [verifyChildGone] = await db.query('SELECT * FROM custom_arrangement_lines WHERE ca_id = ?', [testCaId]);

        console.log(`Parent exists: ${verifyParentGone.length > 0}`);
        console.log(`Child lines exist: ${verifyChildGone.length > 0}`);

        if (verifyParentGone.length !== 0 || verifyChildGone.length !== 0) {
            throw new Error('Cascade delete failed');
        }

        console.log('\nAll tests passed successfully! Original data is safe and intact.');
    } catch (e) {
        console.error('Test error:', e);
    } finally {
        await db.end();
    }
}

testNormalized();

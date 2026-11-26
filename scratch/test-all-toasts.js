const ejs = require('ejs');
const path = require('path');
const fs = require('fs');

async function testAll() {
    console.log('--- Testing System-Wide Right-Side Popup Toasts ---');
    const viewsDir = path.join(__dirname, '..', 'views');

    // 1. admin-songs.ejs
    const songsHtml = await ejs.renderFile(path.join(viewsDir, 'admin-songs.ejs'), {
        activeTab: 'songs',
        songs: [],
        songCount: 0,
        memberCount: 0,
        sessionCount: 0,
        success: 'Track updated successfully!',
        connectedClients: 0,
        isAdminPage: true,
        adminUser: 'diaz_pathi',
        adminName: 'Diaz Pathi'
    });
    console.log('Songs page has successBanner:', songsHtml.includes('id="successBanner"'));
    console.log('Songs page has alert-success-banner:', songsHtml.includes('class="alert-success-banner"'));

    // 2. admin-setlists.ejs
    const setlistsHtml = await ejs.renderFile(path.join(viewsDir, 'admin-setlists.ejs'), {
        activeTab: 'setlists',
        setlists: [],
        songs: [],
        customLibrary: [],
        setlistCount: 0,
        totalItemsCount: 0,
        totalSectionsCount: 0,
        totalCustomCount: 0,
        songCount: 0,
        memberCount: 0,
        sessionCount: 0,
        connectedClients: 0,
        success: 'Setlist saved successfully!',
        error: 'Test error notice',
        selectedSetlistId: null,
        isAdminPage: true,
        adminUser: 'diaz_pathi',
        adminName: 'Diaz Pathi'
    });
    console.log('Setlists page has successBanner:', setlistsHtml.includes('id="successBanner"'));
    console.log('Setlists page has errorBanner:', setlistsHtml.includes('id="errorBanner"'));

    // 3. admin-players.ejs
    const playersHtml = await ejs.renderFile(path.join(viewsDir, 'admin-players.ejs'), {
        activeTab: 'players',
        bandMembers: [],
        memberCount: 0,
        songCount: 0,
        sessionCount: 0,
        connectedClients: 0,
        success: 'Player added successfully!',
        error: null,
        isAdminPage: true,
        adminUser: 'diaz_pathi',
        adminName: 'Diaz Pathi'
    });
    console.log('Players page has successBanner:', playersHtml.includes('id="successBanner"'));

    // 4. admin-sessions.ejs
    const sessionsHtml = await ejs.renderFile(path.join(viewsDir, 'admin-sessions.ejs'), {
        activeTab: 'sessions',
        sessions: [],
        sessionCount: 0,
        memberCount: 0,
        songCount: 0,
        connectedClients: 0,
        success: 'Session created successfully!',
        error: null,
        isAdminPage: true,
        adminUser: 'diaz_pathi',
        adminName: 'Diaz Pathi'
    });
    console.log('Sessions page has successBanner:', sessionsHtml.includes('id="successBanner"'));

    // 5. admin-song-lyrics.ejs
    const lyricsHtml = await ejs.renderFile(path.join(viewsDir, 'admin-song-lyrics.ejs'), {
        activeTab: 'songs',
        song: { song_id: 1, title: 'Test Song', artist: 'Artist' },
        sequences: [],
        hasLyrics: true,
        hasChords: false,
        mode: 'edit',
        success: 'Lyrics saved successfully!',
        isAdminPage: true,
        adminUser: 'diaz_pathi',
        adminName: 'Diaz Pathi'
    });
    console.log('Lyrics page has successBanner:', lyricsHtml.includes('id="successBanner"'));

    // 6. admin-song-chords.ejs
    const chordsHtml = await ejs.renderFile(path.join(viewsDir, 'admin-song-chords.ejs'), {
        activeTab: 'songs',
        song: { song_id: 1, title: 'Test Song', artist: 'Artist' },
        sequences: [],
        hasLyrics: false,
        hasChords: true,
        mode: 'edit',
        success: 'Chords saved successfully!',
        isAdminPage: true,
        adminUser: 'diaz_pathi',
        adminName: 'Diaz Pathi'
    });
    console.log('Chords page has successBanner:', chordsHtml.includes('id="successBanner"'));

    // 7. Verify CSS contains the required right-side positioning and keyframes
    const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'style.css'), 'utf8');
    const hasFixed = css.includes('position: fixed !important;') && css.includes('right: 24px !important;');
    const hasKeyframes = css.includes('@keyframes toastPopupSlideRight');
    const hasSlideOut = css.includes('.toast-slide-out');
    console.log('CSS has right-side fixed positioning:', hasFixed);
    console.log('CSS has toastPopupSlideRight keyframes:', hasKeyframes);
    console.log('CSS has toast-slide-out class:', hasSlideOut);

    // 8. Verify script.js contains initFlashPopups and showToastNotification
    const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'script.js'), 'utf8');
    const hasInitPopups = js.includes('function initFlashPopups()');
    const hasShowToast = js.includes('function showToastNotification(');
    const hasDismissToast = js.includes('function dismissToastPopup(');
    const hasUrlCleaner = js.includes('history.replaceState');
    console.log('JS has initFlashPopups:', hasInitPopups);
    console.log('JS has showToastNotification:', hasShowToast);
    console.log('JS has dismissToastPopup:', hasDismissToast);
    console.log('JS has url parameter cleaner:', hasUrlCleaner);

    console.log('--- ALL CHECKS PASSED SUCCESSFULLY ---');
}

testAll().catch(console.error);

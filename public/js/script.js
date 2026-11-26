/**
 * NEON VIBES - STAGE PLAYBACK SYSTEM
 * Client-Side Application Script
 * Diaz Pathi Playback Systems
 */

// ============================================================
// 1. ADMIN MODAL CONTROLS
// ============================================================

/**
 * Open or close the Admin Login modal
 * @param {boolean} show 
 */
function toggleAdminModal(show) {
    const modal = document.getElementById('adminLoginModal');
    if (!modal) return;

    if (show) {
        modal.classList.add('active');
        const focusField = document.getElementById('adminFullName') || 
                           document.getElementById('adminRegUsername') || 
                           document.getElementById('adminUsername');
        if (focusField) {
            setTimeout(() => focusField.focus(), 150);
        }
    } else {
        modal.classList.remove('active');
    }
}

/**
 * Close modal when clicking on dark backdrop overlay
 * @param {MouseEvent} e 
 */
function handleModalOverlayClick(e) {
    if (e.target.id === 'adminLoginModal') {
        toggleAdminModal(false);
    }
}

// Global Escape key listener to dismiss modal
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        toggleAdminModal(false);
        if (typeof closeConfirmDeleteModal === 'function') {
            closeConfirmDeleteModal();
        }
        if (typeof dismissStageAlertModal === 'function') {
            dismissStageAlertModal();
        }
    }
});


// ============================================================
// 2. BAND MEMBER ROLE SELECTION (INDEX PAGE)
// ============================================================

function initRoleButtons() {
    const roleButtons = document.querySelectorAll('.role-card');
    roleButtons.forEach(button => {
        button.addEventListener('mouseenter', () => {
            // Subtle sound effect or hover highlight if needed
        });

        button.addEventListener('click', (e) => {
            const role = button.getAttribute('data-role');
            if (role) {
                console.log(`🎵 Selected Stage Role: ${role}`);
            }
        });
    });
}


// 3. PLAYER TELEPROMPTER & ABLETON LIVE HUD ENGINE
// ============================================================

// Global Web Audio Context for zero-latency metronome click
let metronomeAudioCtx = null;
let clickAudioEnabled = false;

// Stage Teleprompter State
let teleprompterState = {
    session: null,
    role: '',
    isKeyboardist: false,
    setlists: [],
    currentSetlist: null,
    nextSetlist: null,
    sessionLines: [],
    currentLineIndex: -1,
    timeSignature: '4/4',
    beatsPerBar: 4,
    bpm: 95,
    bar: 1,
    beat: 1,
    position: '1.1',
    playing: false
};

/**
 * Initialize Web Audio API synthesizer for metronome click sound
 */
function initMetronomeAudio() {
    if (!metronomeAudioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
            metronomeAudioCtx = new AudioContextClass();
        }
    }
    if (metronomeAudioCtx && metronomeAudioCtx.state === 'suspended') {
        metronomeAudioCtx.resume();
    }
}

/**
 * Play a high-precision synthesized click tone
 * Downbeat (Beat 1): 880Hz accented bell-like ping
 * Other beats: 440Hz standard click
 */
function playMetronomeClickTone(isDownbeat) {
    if (!clickAudioEnabled) return;
    initMetronomeAudio();
    if (!metronomeAudioCtx) return;

    try {
        const osc = metronomeAudioCtx.createOscillator();
        const gain = metronomeAudioCtx.createGain();

        const now = metronomeAudioCtx.currentTime;
        const freq = isDownbeat ? 880 : 440;
        const volume = isDownbeat ? 0.35 : 0.2;
        const duration = isDownbeat ? 0.05 : 0.035;

        osc.type = isDownbeat ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        osc.connect(gain);
        gain.connect(metronomeAudioCtx.destination);

        osc.start(now);
        osc.stop(now + duration);
    } catch (e) {
        console.warn('Audio click error:', e);
    }
}

/**
 * Toggle Metronome audio click on/off
 */
function toggleMetronomeAudio() {
    initMetronomeAudio();
    clickAudioEnabled = !clickAudioEnabled;

    const btn = document.getElementById('btnToggleClickAudio');
    const icon = document.getElementById('clickAudioIcon');
    const label = document.getElementById('clickAudioLabel');

    if (btn && icon && label) {
        if (clickAudioEnabled) {
            btn.classList.add('active');
            icon.className = 'ri-volume-up-fill';
            label.innerText = 'CLICK AUDIO: ON';
            // Play test click
            playMetronomeClickTone(true);
        } else {
            btn.classList.remove('active');
            icon.className = 'ri-volume-mute-line';
            label.innerText = 'CLICK AUDIO: OFF';
        }
    }
}

/**
 * Dynamically render Metronome beat dots according to the Time Signature
 * (e.g. 4 dots for 4/4 with beat 1 accented; 3 dots for 3/4; 6 dots for 6/8)
 */
function renderMetronomeDots(sigString) {
    const container = document.getElementById('metronomeDotsContainer');
    const badge = document.getElementById('hudTimeSigDisplay');
    if (!container) return;

    const timeSig = (sigString && typeof sigString === 'string') ? sigString.trim() : '4/4';
    teleprompterState.timeSignature = timeSig;

    // Parse numerator & denominator from time signature string (e.g. "4/4" -> 4, "3/4" -> 3, "6/8" -> 6)
    const parts = timeSig.split('/');
    const num = parseInt(parts[0], 10);
    const den = parseInt(parts[1], 10) || 4;
    const beatsCount = (num && num > 0 && num <= 16) ? num : 4;
    teleprompterState.beatsPerBar = beatsCount;
    teleprompterState.timeSignatureDenominator = den;

    if (badge) {
        badge.innerText = timeSig;
    }

    container.innerHTML = '';
    for (let i = 1; i <= beatsCount; i++) {
        const dot = document.createElement('div');
        dot.className = `beat-dot ${i === 1 ? 'downbeat' : 'regular'}`;
        dot.id = `metronomeDot_${i}`;
        dot.setAttribute('data-beat', i);
        dot.innerText = i;
        container.appendChild(dot);
    }
}

/**
 * Trigger visual flash and audio click on the active beat dot
 */
function triggerMetronomeBeat(beatNum, barNum) {
    const beatsCount = teleprompterState.beatsPerBar || 4;
    const safeBeat = ((beatNum - 1) % beatsCount) + 1;
    const isDownbeat = (safeBeat === 1);

    // Update beat number readout
    const beatValEl = document.getElementById('metronomeBeatNum');
    if (beatValEl) {
        beatValEl.innerText = safeBeat;
    }

    // Update Bar readout if provided
    if (barNum !== undefined) {
        const barValEl = document.getElementById('abletonBarDisplay');
        if (barValEl) {
            barValEl.innerText = barNum;
        }
    }

    // Update LCD position readout (e.g. "1.1", "1.2", "1.3"..)
    const posDisplay = document.getElementById('abletonPositionDisplay');
    if (posDisplay) {
        const displayBar = (barNum !== undefined && barNum !== null) ? barNum : (teleprompterState.bar || 1);
        posDisplay.innerText = `${displayBar}.${safeBeat}`;
        teleprompterState.position = `${displayBar}.${safeBeat}`;
        teleprompterState.bar = displayBar;
        teleprompterState.beat = safeBeat;
    }

    // Highlight active dot
    for (let i = 1; i <= beatsCount; i++) {
        const dot = document.getElementById(`metronomeDot_${i}`);
        if (dot) {
            if (i === safeBeat) {
                dot.classList.add('active');
            } else {
                dot.classList.remove('active');
            }
        }
    }

    // Play click sound
    playMetronomeClickTone(isDownbeat);
}

/**
 * Update the Now Playing Setlist Tag and Next Playing Setlist Tag in the HUD
 */
function updateSetlistHudTags(currentSetlist, nextSetlist) {
    if (currentSetlist) {
        teleprompterState.currentSetlist = currentSetlist;
        
        const nowNameEl = document.getElementById('nowPlayingSetlistName');
        const nowOrderEl = document.getElementById('nowPlayingOrderBadge');
        const nowSongEl = document.getElementById('nowPlayingSongTitle');
        const nowKeyEl = document.getElementById('nowPlayingKeyTag');

        if (nowNameEl) nowNameEl.innerText = currentSetlist.setlist_name || 'Active Set';
        if (nowOrderEl) nowOrderEl.innerText = `SET ${currentSetlist.set_order || 1}`;
        if (nowSongEl) nowSongEl.innerText = currentSetlist.song_title || currentSetlist.setlist_name || 'Live Track';
        if (nowKeyEl) nowKeyEl.innerText = currentSetlist.default_key || 'C';

        // Check if setlist has a time signature that differs from current
        if (currentSetlist.time_signature && currentSetlist.time_signature !== teleprompterState.timeSignature) {
            console.log(`⏱️ Setlist Time Signature Changed to: ${currentSetlist.time_signature}`);
            renderMetronomeDots(currentSetlist.time_signature);
        }

        // Update BPM if available
        if (currentSetlist.default_bpm) {
            updateAbletonBpm(currentSetlist.default_bpm);
        }
    }

    if (nextSetlist !== undefined) {
        teleprompterState.nextSetlist = nextSetlist;

        const nextNameEl = document.getElementById('nextPlayingSetlistName');
        const nextOrderEl = document.getElementById('nextPlayingOrderBadge');
        const nextMetaEl = document.getElementById('nextSetlistMeta');

        if (nextSetlist) {
            if (nextNameEl) {
                nextNameEl.innerText = nextSetlist.setlist_name || '';
                nextNameEl.classList.remove('hud-name-muted');
            }
            if (nextOrderEl) nextOrderEl.innerText = `SET ${nextSetlist.set_order || 2}`;
            if (nextMetaEl) {
                nextMetaEl.innerHTML = `<i class="ri-time-line"></i> ${nextSetlist.time_signature || '4/4'} • ${nextSetlist.default_bpm || 95} BPM`;
                nextMetaEl.classList.remove('muted');
            }
        } else {
            if (nextNameEl) {
                nextNameEl.innerText = 'End of Session';
                nextNameEl.classList.add('hud-name-muted');
            }
            if (nextOrderEl) nextOrderEl.innerText = 'FINAL';
            if (nextMetaEl) {
                nextMetaEl.innerHTML = `<i class="ri-flag-2-line"></i> Session Complete`;
                nextMetaEl.classList.add('muted');
            }
        }
    }
}

/**
 * Update Ableton BPM Tag Display
 */
function updateAbletonBpm(bpmVal) {
    const el = document.getElementById('abletonBpmDisplay');
    if (el && bpmVal) {
        const rounded = Math.round(parseFloat(bpmVal));
        if (rounded > 0) {
            el.innerText = rounded;
            teleprompterState.bpm = rounded;
        }
    }
}

/**
 * Vertically center the active prompter line on stage
 * ("always hilight wena lyric eka mada thiyenna one")
 */
function scrollToActiveLine(element, smooth = true) {
    const container = document.getElementById('teleprompterFeedContainer');
    if (!container || !element) return;

    const containerRect = container.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const relativeTop = elementRect.top - containerRect.top + container.scrollTop;
    const targetTop = relativeTop - (container.clientHeight / 2) + (element.clientHeight / 2);

    container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: smooth ? 'smooth' : 'auto'
    });
}
window.scrollToActiveLine = scrollToActiveLine;

/**
 * Select and highlight a specific session line in the teleprompter feed
 * Keeps the highlighted lyric and chord perfectly centered on the screen
 * If clicked by Keyboardist, moves Ableton Live Playhead to that line's position!
 */
function selectPrompterLineByIdx(idx, smooth = true, force = false, fromUserClick = false, timeSignatureOverride = null) {
    const lines = teleprompterState.sessionLines || [];
    if (idx < 0 || idx >= lines.length) return;

    const currentLine = lines[idx];
    // STOP cues must never be selected as a visible lyric line in the prompter
    if ((currentLine.lyrics_text || '').trim().toUpperCase() === 'STOP') {
        return;
    }

    // Performance Optimization: If already active and not forced and not user click, skip
    if (teleprompterState.currentLineIndex === idx && !force && !fromUserClick) return;

    teleprompterState.currentLineIndex = idx;

    // Resolve target Ableton timing position for this line
    let targetPos = (currentLine.ableton_position || '').trim();
    const currentSlId = currentLine.session_setlist_id ? Number(currentLine.session_setlist_id) : null;
    const sameSetlist = (line) => currentSlId && line.session_setlist_id
        ? Number(line.session_setlist_id) === currentSlId
        : Number(line.setlist_id) === Number(currentLine.setlist_id);

    if (!targetPos) {
        // 1. Prefer nearest preceding timed line within the same setlist (skipping STOP cues)
        for (let i = idx - 1; i >= 0; i--) {
            if (!sameSetlist(lines[i])) break;
            if ((lines[i].lyrics_text || '').trim().toUpperCase() === 'STOP') continue;
            if (lines[i].ableton_position && lines[i].ableton_position.trim()) {
                targetPos = lines[i].ableton_position.trim();
                break;
            }
        }
    }
    if (!targetPos) {
        // 2. If none before in this setlist, check forward within the same setlist (skipping STOP cues)
        for (let i = idx + 1; i < lines.length; i++) {
            if (!sameSetlist(lines[i])) break;
            if ((lines[i].lyrics_text || '').trim().toUpperCase() === 'STOP') continue;
            if (lines[i].ableton_position && lines[i].ableton_position.trim()) {
                targetPos = lines[i].ableton_position.trim();
                break;
            }
        }
    }
    if (!targetPos) {
        // 3. Final fallback: nearest preceding timed line anywhere in session (skipping STOP cues)
        for (let i = idx - 1; i >= 0; i--) {
            if ((lines[i].lyrics_text || '').trim().toUpperCase() === 'STOP') continue;
            if (lines[i].ableton_position && lines[i].ableton_position.trim()) {
                targetPos = lines[i].ableton_position.trim();
                break;
            }
        }
    }

    // Update Position LCD display immediately for all users
    if (targetPos) {
        const norm = normalizePosition(targetPos);
        const displayPos = norm ? norm.key : targetPos;
        const posDisplay = document.getElementById('abletonPositionDisplay');
        if (posDisplay) {
            posDisplay.innerText = displayPos;
            teleprompterState.position = displayPos;
        }
        if (norm) {
            teleprompterState.bar = norm.bar;
            teleprompterState.beat = norm.beat;
            const barDisplay = document.getElementById('abletonBarDisplay');
            if (barDisplay) barDisplay.innerText = norm.bar;
        }
    }

    // Master Ableton Seek: If clicked by Keyboardist, jump Ableton playhead using the proper meter
    if (fromUserClick && teleprompterState.isKeyboardist) {
        if (teleprompterState.isMidiConfigured === false) {
            console.warn('⚠️ [Line Click Blocked] MIDI Ports are not configured.');
            if (typeof showToastNotification === 'function') {
                showToastNotification('⚠️ MIDI Ports Not Configured! Please configure MIDI in Admin Settings before running.', 'warning');
            }
            return;
        }

        if (targetPos) {
            let lineSetlistMeter = null;
            if (currentLine && currentLine.session_setlist_id && teleprompterState.setlists) {
                const matchedSl = teleprompterState.setlists.find(s => Number(s.session_setlist_id) === Number(currentLine.session_setlist_id));
                if (matchedSl && matchedSl.time_signature) lineSetlistMeter = matchedSl.time_signature;
            }
            const sigToUse = timeSignatureOverride || lineSetlistMeter || teleprompterState.timeSignature || (teleprompterState.currentSetlist ? teleprompterState.currentSetlist.time_signature : '4/4');
            console.log(`🎹 [Keyboardist Master Seek] Line ${idx + 1} clicked -> Moving Ableton to ${targetPos} (meter: ${sigToUse})`);
            seekAbletonPlayhead(targetPos, currentLine.session_line_id, sigToUse);
        } else {
            console.log(`ℹ️ [Keyboardist Master Seek] Line ${idx + 1} has no configured timing position`);
        }
    }

    // Remove active-line from all prompter lines
    const allItems = document.querySelectorAll('.prompter-line-item');
    allItems.forEach(item => item.classList.remove('active-line'));

    // Highlight active element and center it
    const activeEl = document.getElementById(`prompterLine_${currentLine.session_line_id}`);
    if (activeEl) {
        activeEl.classList.add('active-line');
        scrollToActiveLine(activeEl, smooth);
    }

    // Highlight row in full session lines drawer if opened
    const allRows = document.querySelectorAll('.drawer-line-row');
    allRows.forEach(r => r.classList.remove('active-cue-row'));
    const targetRow = document.getElementById(`drawerRow_${currentLine.session_line_id}`);
    if (targetRow) {
        targetRow.classList.add('active-cue-row');
    }

    // Automatically synchronize active Setlist indicator & HUD when passing into a new setlist
    const activeSlId = teleprompterState.currentSetlist ? teleprompterState.currentSetlist.session_setlist_id : null;
    const isDifferentSetlist = !teleprompterState.currentSetlist ||
        (activeSlId && currentLine.session_setlist_id
            ? Number(activeSlId) !== Number(currentLine.session_setlist_id)
            : Number(teleprompterState.currentSetlist.setlist_id) !== Number(currentLine.setlist_id));

    if (currentLine.setlist_id && isDifferentSetlist) {
        const setlists = teleprompterState.setlists || [];
        const targetIdx = setlists.findIndex(s =>
            currentLine.session_setlist_id && s.session_setlist_id
                ? Number(s.session_setlist_id) === Number(currentLine.session_setlist_id)
                : Number(s.setlist_id) === Number(currentLine.setlist_id)
        );
        if (targetIdx !== -1) {
            const curr = setlists[targetIdx];
            const next = (targetIdx + 1 < setlists.length) ? setlists[targetIdx + 1] : null;
            teleprompterState.currentSetlist = curr;
            teleprompterState.nextSetlist = next;

            // Update active state in left sidebar
            document.querySelectorAll('.sidebar-setlist-item').forEach(item => item.classList.remove('active-setlist'));
            const activeSidebarItem = (curr.session_setlist_id
                ? document.querySelector(`.sidebar-setlist-item[data-session-setlist-id="${curr.session_setlist_id}"]`)
                : null) || document.getElementById(`sidebarSetlist_${curr.setlist_id}`);
            if (activeSidebarItem) {
                activeSidebarItem.classList.add('active-setlist');
            }

            // Update HUD
            updateSetlistHudTags(curr, next);
            if (curr.time_signature) renderMetronomeDots(curr.time_signature);
            if (curr.default_bpm) updateAbletonBpm(curr.default_bpm);

            // Inform server & sync all connected band members' monitors to new setlist meter
            if (window.teleprompterSocket && window.teleprompterSocket.readyState === WebSocket.OPEN) {
                window.teleprompterSocket.send(JSON.stringify({
                    action: 'SWITCH_ACTIVE_SETLIST',
                    setlistId: curr.setlist_id,
                    sessionSetlistId: curr.session_setlist_id,
                    timeSignature: curr.time_signature || '4/4',
                    bpm: curr.default_bpm || 95,
                    setlistName: curr.setlist_name,
                    currentSetlist: curr,
                    nextSetlist: next
                }));
            }
        }
    }
}
window.selectPrompterLineByIdx = selectPrompterLineByIdx;

/**
 * Jump Ableton Live Playhead to a target position (Bar.Beat)
 * Only Keyboardist role has master authority to send this.
 */
function seekAbletonPlayhead(pos, lineId, timeSignature = null) {
    if (!pos) return;
    if (teleprompterState.isMidiConfigured === false) {
        console.warn('⚠️ [Playhead Seek Blocked] MIDI Ports are not configured.');
        return;
    }
    const cleanPos = String(pos).trim();
    const norm = normalizePosition(cleanPos);
    const displayPos = norm ? norm.key : cleanPos;
    const timeSigToSend = timeSignature || teleprompterState.timeSignature || (teleprompterState.currentSetlist ? teleprompterState.currentSetlist.time_signature : '4/4');

    // Save as last selected cue position for rehearsal rewind
    teleprompterState.lastCuePosition = displayPos;
    teleprompterState.lastCueLineId = lineId || null;

    // Update local Position LCD immediately for responsive stage feedback
    const posDisplay = document.getElementById('abletonPositionDisplay');
    if (posDisplay && displayPos) {
        posDisplay.innerText = displayPos;
        teleprompterState.position = displayPos;
    }
    if (norm) {
        teleprompterState.bar = norm.bar;
        teleprompterState.beat = norm.beat;
        const barDisplay = document.getElementById('abletonBarDisplay');
        if (barDisplay) barDisplay.innerText = norm.bar;
    }

    // 1. Send via WebSocket if connected
    if (window.teleprompterSocket && window.teleprompterSocket.readyState === WebSocket.OPEN) {
        window.teleprompterSocket.send(JSON.stringify({
            action: 'SEEK_ABLETON_POSITION',
            position: cleanPos,
            role: teleprompterState.role || 'Keyboardist',
            lineId: lineId,
            timeSignature: timeSigToSend
        }));
    } else {
        // 2. HTTP Fallback
        fetch('/api/player/seek-position', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                position: cleanPos,
                role: teleprompterState.role || 'Keyboardist',
                lineId: lineId,
                timeSignature: timeSigToSend
            })
        })
        .then(r => r.json())
        .then(resData => {
            if (resData && resData.success && posDisplay && resData.position) {
                posDisplay.innerText = resData.position;
                teleprompterState.position = resData.position;
            }
        })
        .catch(err => console.error('Failed to seek Ableton playhead via HTTP:', err));
    }
}
window.seekAbletonPlayhead = seekAbletonPlayhead;

/**
 * Trigger Ableton Live Playback Transport (Play / Pause)
 * Strictly restricted to Keyboardist role
 * - When PLAY is clicked while playing or stopped, starts from the last clicked line's position
 * - When PAUSE is clicked a second time (or when already paused), duplicate signal is strictly suppressed
 */
let lastPauseSentTimestamp = 0;

function triggerAbletonTransport(action) {
    if (!teleprompterState.isKeyboardist) {
        console.warn('Only Keyboardist has authority to control Ableton transport');
        return;
    }

    // STRICT GUARD: Block running / playback if MIDI ports are not configured
    if (teleprompterState.isMidiConfigured === false) {
        console.warn('⚠️ [Transport Blocked] Cannot run playback: MIDI Ports are not configured.');
        if (typeof showToastNotification === 'function') {
            showToastNotification('⚠️ MIDI Ports Not Configured! Please configure MIDI in Admin Settings before running.', 'warning');
        }
        return;
    }

    const cleanAction = String(action || '').toUpperCase();
    const now = Date.now();

    // 1. Guard for PAUSE / STOP: If already paused or duplicate click, suppress signal completely
    if (cleanAction === 'PAUSE' || cleanAction === 'STOP') {
        if (!teleprompterState.playing || (now - lastPauseSentTimestamp < 800)) {
            console.log('⏸️ [Keyboardist Transport] Pause clicked while already stopped/paused or duplicate click. Signal suppressed.');
            return;
        }
        lastPauseSentTimestamp = now;
        teleprompterState.playing = false;
    }

    // 2. Retrigger for PLAY: If pressed while playing or stopped, resume from last clicked line
    if (cleanAction === 'PLAY') {
        teleprompterState.playing = true;
        if (teleprompterState.lastCuePosition) {
            const posDisplay = document.getElementById('abletonPositionDisplay');
            if (posDisplay) {
                posDisplay.innerText = teleprompterState.lastCuePosition;
                teleprompterState.position = teleprompterState.lastCuePosition;
            }
            if (teleprompterState.lastCueLineId) {
                const cueIdx = (teleprompterState.sessionLines || []).findIndex(
                    l => Number(l.session_line_id) === Number(teleprompterState.lastCueLineId)
                );
                if (cueIdx !== -1) {
                    selectPrompterLineByIdx(cueIdx, true, false, false);
                }
            }
        }
    }

    console.log(`🎹 [Keyboardist Transport Action] Triggered: ${cleanAction}`);

    if (teleprompterState.isMidiConfigured === false && typeof showToastNotification === 'function') {
        showToastNotification('⚠️ MIDI Ports are not configured! Please configure in Admin Settings.', 'warning');
    }

    // Update UI immediately for zero-latency visual response
    updateTransportButtonsUI(cleanAction === 'PLAY');

    // 1. Send via WebSocket if connected
    if (window.teleprompterSocket && window.teleprompterSocket.readyState === WebSocket.OPEN) {
        window.teleprompterSocket.send(JSON.stringify({
            action: 'ABLETON_TRANSPORT_CONTROL',
            transportAction: cleanAction,
            cuePosition: teleprompterState.lastCuePosition || null,
            cueLineId: teleprompterState.lastCueLineId || null,
            role: teleprompterState.role || 'Keyboardist'
        }));
    } else {
        // 2. HTTP Fallback
        fetch('/api/player/transport-control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: cleanAction,
                cuePosition: teleprompterState.lastCuePosition || null,
                cueLineId: teleprompterState.lastCueLineId || null,
                role: teleprompterState.role || 'Keyboardist'
            })
        }).catch(err => console.error('Failed to send transport via HTTP:', err));
    }
}
window.triggerAbletonTransport = triggerAbletonTransport;

/**
 * Update the visual active state of HUD Play / Pause buttons
 */
function updateTransportButtonsUI(isPlaying) {
    const playBtn = document.getElementById('btnAbletonPlay');
    const pauseBtn = document.getElementById('btnAbletonPause');
    if (playBtn && pauseBtn) {
        if (isPlaying) {
            playBtn.classList.add('active-playing');
            pauseBtn.classList.remove('active-paused');
        } else {
            playBtn.classList.remove('active-playing');
            pauseBtn.classList.add('active-paused');
        }
    }
}
window.updateTransportButtonsUI = updateTransportButtonsUI;

/**
 * ============================================================
 * METRONOME AUDIO CONTROLS (MUTE & VOLUME FADER)
 * Sends MIDI CC #20 for Mute, MIDI CC #21 for Volume to Ableton
 * ============================================================
 */
let isMetronomeMuted = false;
let metronomeVolume = 102; // default ~80%
let lastMetroVolSendTime = 0;

function updateMetronomeMuteUI(muted) {
    isMetronomeMuted = Boolean(muted);
    const muteBtn = document.getElementById('btnMetronomeMute');
    const muteIcon = document.getElementById('metroMuteIcon');
    const muteLabel = document.getElementById('metroMuteLabel');

    if (muteBtn) {
        if (isMetronomeMuted) {
            muteBtn.classList.add('active-muted');
            if (muteIcon) muteIcon.className = 'ri-volume-mute-fill';
            if (muteLabel) muteLabel.innerText = 'MUTED';
            muteBtn.setAttribute('title', 'Metronome Click Muted (Click to Unmute - MIDI CC #20)');
        } else {
            muteBtn.classList.remove('active-muted');
            if (muteIcon) muteIcon.className = 'ri-volume-up-fill';
            if (muteLabel) muteLabel.innerText = 'MUTE';
            muteBtn.setAttribute('title', 'Mute Metronome Click (MIDI CC #20)');
        }
    }
}
window.updateMetronomeMuteUI = updateMetronomeMuteUI;

function updateMetronomeVolUI(val) {
    const num = Math.min(127, Math.max(0, parseInt(val, 10) || 0));
    metronomeVolume = num;

    const slider = document.getElementById('metroVolSlider');
    const display = document.getElementById('metroVolValDisplay');

    if (slider && Number(slider.value) !== num) {
        slider.value = num;
    }

    if (display) {
        display.innerText = num;
    }

    const percent = Math.round((num / 127) * 100);
    if (slider) {
        slider.style.background = `linear-gradient(90deg, #00f0ff 0%, #00f0ff ${percent}%, rgba(255, 255, 255, 0.12) ${percent}%, rgba(255, 255, 255, 0.12) 100%)`;
    }
}
window.updateMetronomeVolUI = updateMetronomeVolUI;

function toggleMetronomeMute() {
    if (!teleprompterState.isKeyboardist) {
        console.warn('Only Keyboardist has authority to control metronome audio');
        return;
    }
    const nextMuted = !isMetronomeMuted;
    updateMetronomeMuteUI(nextMuted);

    const payload = {
        action: 'METRONOME_MUTE',
        muted: nextMuted,
        role: teleprompterState.role || 'Keyboardist'
    };

    if (window.teleprompterSocket && window.teleprompterSocket.readyState === WebSocket.OPEN) {
        window.teleprompterSocket.send(JSON.stringify(payload));
    } else {
        fetch('/api/player/metronome-control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(err => console.error('Failed to send metronome mute via HTTP:', err));
    }
}
window.toggleMetronomeMute = toggleMetronomeMute;

function handleMetronomeVolumeInput(val) {
    if (!teleprompterState.isKeyboardist) return;
    const num = Math.min(127, Math.max(0, parseInt(val, 10)));
    updateMetronomeVolUI(num);

    const now = Date.now();
    if (now - lastMetroVolSendTime > 40) {
        lastMetroVolSendTime = now;
        sendMetronomeVolume(num);
    }
}
window.handleMetronomeVolumeInput = handleMetronomeVolumeInput;

function handleMetronomeVolumeChange(val) {
    if (!teleprompterState.isKeyboardist) return;
    const num = Math.min(127, Math.max(0, parseInt(val, 10)));
    updateMetronomeVolUI(num);
    sendMetronomeVolume(num);
}
window.handleMetronomeVolumeChange = handleMetronomeVolumeChange;

function sendMetronomeVolume(vol) {
    const payload = {
        action: 'METRONOME_VOLUME',
        volume: vol,
        role: teleprompterState.role || 'Keyboardist'
    };

    if (window.teleprompterSocket && window.teleprompterSocket.readyState === WebSocket.OPEN) {
        window.teleprompterSocket.send(JSON.stringify(payload));
    } else {
        fetch('/api/player/metronome-control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(err => console.error('Failed to send metronome volume via HTTP:', err));
    }
}
window.sendMetronomeVolume = sendMetronomeVolume;

/**
 * Handle MIDI Configuration & Connection Status Notification for Keyboardist
 */
function updateKeyboardistMidiNotification(status) {
    if (!teleprompterState.isKeyboardist) return;
    const isReady = Boolean(status && status.configured && status.connected);
    teleprompterState.isMidiConfigured = isReady;

    const banner = document.getElementById('keyboardistMidiAlertBanner');
    const desc = document.getElementById('keyboardistMidiAlertDesc');

    if (banner) {
        if (!isReady) {
            banner.classList.remove('d-none');
            if (desc) {
                desc.innerText = (status && status.warningMessage) 
                    ? status.warningMessage 
                    : 'Ableton Live sync & playhead control are offline. Please configure MIDI IN/OUT ports in Admin Settings.';
            }
        } else {
            banner.classList.add('d-none');
        }
    }

    // Visually reflect disabled status on Transport HUD buttons
    const playBtn = document.getElementById('btnAbletonPlay');
    const pauseBtn = document.getElementById('btnAbletonPause');
    if (playBtn) {
        if (!isReady) {
            playBtn.classList.add('btn-transport-disabled');
            playBtn.setAttribute('title', 'MIDI Ports Not Configured! Please configure MIDI in Admin Settings before running.');
        } else {
            playBtn.classList.remove('btn-transport-disabled');
            playBtn.setAttribute('title', 'Start Ableton Live Playback');
        }
    }
    if (pauseBtn) {
        if (!isReady) {
            pauseBtn.classList.add('btn-transport-disabled');
            pauseBtn.setAttribute('title', 'MIDI Ports Not Configured! Please configure MIDI in Admin Settings before running.');
        } else {
            pauseBtn.classList.remove('btn-transport-disabled');
            pauseBtn.setAttribute('title', 'Pause / Stop Ableton Live Playback');
        }
    }
}
window.updateKeyboardistMidiNotification = updateKeyboardistMidiNotification;

/**
 * Normalize any position string into bar and beat numbers
 * Handles: "4.0" -> { bar: 4, beat: 1 }, "4.1" -> { bar: 4, beat: 1 }, "4" -> { bar: 4, beat: 1 }
 * "8.4" -> { bar: 8, beat: 4 }, "15.3" -> { bar: 15, beat: 3 }
 */
function normalizePosition(pos) {
    if (!pos || typeof pos !== 'string') return null;
    const clean = pos.trim();
    if (!clean) return null;
    const parts = clean.split('.');
    const bar = parseInt(parts[0], 10);
    if (isNaN(bar)) return null;
    let beat = 1;
    if (parts.length > 1) {
        const b = parseInt(parts[1], 10);
        // If beat is 0, in musical bar notation that's beat 1 (downbeat)
        beat = (!isNaN(b) && b > 0) ? b : 1;
    }
    return { bar, beat, key: `${bar}.${beat}` };
}

/**
 * Convert bar and beat into absolute cumulative beats for exact chronological comparison
 */
function getAbsoluteBeats(bar, beat, beatsPerBar = 4) {
    return (bar - 1) * beatsPerBar + (beat - 1);
}

/**
 * Process incoming WebSocket position update or explicit Keyboardist playhead seek
 */
function handleIncomingAbletonPosition(data) {
    if (!data) return;
    if (data.action === 'RESET_TO_TOP') {
        const posDisplay = document.getElementById('abletonPositionDisplay');
        const barDisplay = document.getElementById('abletonBarDisplay');
        if (posDisplay) {
            posDisplay.innerText = '1.1';
            teleprompterState.position = '1.1';
        }
        if (barDisplay) {
            barDisplay.innerText = '1';
            teleprompterState.bar = 1;
        }
        teleprompterState.lastCuePosition = '1.1';
        teleprompterState.lastCueLineId = null;
        selectPrompterLineByIdx(0, true, true, false);
        return;
    }
    // Setlist switch broadcast only updates tags and meter; ignore position matching to prevent bouncing across songs
    if (data.action === 'SWITCH_ACTIVE_SETLIST' || data.action === 'SETLIST_TIME_SIGNATURE_CHANGE') {
        return;
    }
    if (data.action === 'PLAYHEAD_SEEK' && data.seekLineId) {
        const posDisplay = document.getElementById('abletonPositionDisplay');
        const barDisplay = document.getElementById('abletonBarDisplay');
        if (posDisplay && data.position) {
            posDisplay.innerText = data.position;
            teleprompterState.position = data.position;
        }
        if (barDisplay && data.bar !== undefined) {
            barDisplay.innerText = data.bar;
            teleprompterState.bar = data.bar;
        }
        const seekIdx = (teleprompterState.sessionLines || []).findIndex(l => Number(l.session_line_id) === Number(data.seekLineId));
        if (seekIdx !== -1) {
            selectPrompterLineByIdx(seekIdx, true, false, false);
            return;
        }
    }
    if (data.position) {
        syncPositionWithPrompterLines(data.position, data.bar, data.beat);
    }
}

/**
 * Match Ableton Beat Position (e.g. "12.1", "12.2", "4.0", "8.4") with Session Lines
 * Highlights the matching chord and lyric line and keeps it always centered
 */
function syncPositionWithPrompterLines(posString, barNum, beatNum) {
    const posDisplay = document.getElementById('abletonPositionDisplay');
    const barDisplay = document.getElementById('abletonBarDisplay');

    if (posDisplay && posString) {
        posDisplay.innerText = posString;
        teleprompterState.position = posString;
    }
    if (barDisplay && barNum !== undefined) {
        barDisplay.innerText = barNum;
        teleprompterState.bar = barNum;
    }

    const lines = teleprompterState.sessionLines;
    if (!lines || lines.length === 0) return;

    const beatsPerBar = teleprompterState.beatsPerBar || 4;
    let currentBar = barNum;
    let currentBeat = beatNum || 1;

    if (posString) {
        const parsed = normalizePosition(posString);
        if (parsed) {
            currentBar = parsed.bar;
            currentBeat = parsed.beat;
        }
    }

    if (!currentBar || isNaN(currentBar)) return;
    const currentBeats = getAbsoluteBeats(currentBar, currentBeat, beatsPerBar);
    const activeSetlistId = teleprompterState.currentSetlist ? teleprompterState.currentSetlist.setlist_id : null;

    // Check if current position hits an active STOP cue to update UI transport if playing
    const stopCueHit = (lines || []).some(l =>
        (l.lyrics_text || '').trim().toUpperCase() === 'STOP' &&
        l.ableton_position &&
        normalizePosition(l.ableton_position)?.key === normalizePosition(posString)?.key
    );
    if (stopCueHit && teleprompterState.playing) {
        console.log(`🛑 [Auto-Stop UI] Hit STOP cue at ${posString}! Halting client transport state.`);
        teleprompterState.playing = false;
        updateTransportButtonsUI(false);
    }

    // 1. Search in active setlist lines first: Find latest timed line where lineBeats <= currentBeats (skipping STOP cues)
    let matchIdx = -1;
    let maxBeats = -1;

    for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if ((l.lyrics_text || '').trim().toUpperCase() === 'STOP') continue;
        if (activeSetlistId !== null && l.setlist_id !== activeSetlistId) continue;
        if (!l.ableton_position) continue;

        const norm = normalizePosition(l.ableton_position);
        if (!norm) continue;

        const lineBeats = getAbsoluteBeats(norm.bar, norm.beat, beatsPerBar);
        if (lineBeats <= currentBeats && lineBeats >= maxBeats) {
            maxBeats = lineBeats;
            matchIdx = i;
        }
    }

    // 2. Fallback: Search globally across all session lines (skipping STOP cues)
    if (matchIdx === -1 && activeSetlistId !== null) {
        for (let i = 0; i < lines.length; i++) {
            const l = lines[i];
            if ((l.lyrics_text || '').trim().toUpperCase() === 'STOP') continue;
            if (!l.ableton_position) continue;

            const norm = normalizePosition(l.ableton_position);
            if (!norm) continue;

            const lineBeats = getAbsoluteBeats(norm.bar, norm.beat, beatsPerBar);
            if (lineBeats <= currentBeats && lineBeats >= maxBeats) {
                maxBeats = lineBeats;
                matchIdx = i;
            }
        }
    }

    if (matchIdx !== -1) {
        const targetLine = lines[matchIdx];
        // If line is in a different setlist, switch setlist view automatically ONLY while playing
        if (activeSetlistId && targetLine.setlist_id && targetLine.setlist_id !== activeSetlistId) {
            // Never auto-switch setlists when playback is stopped / paused, or right after user clicks a setlist
            if (!teleprompterState.playing) {
                return;
            }
            if (Date.now() < (teleprompterState.suppressAutoSetlistSwitchUntil || 0)) {
                return;
            }
            const setlistObj = (teleprompterState.setlists || []).find(s => s.setlist_id === targetLine.setlist_id);
            if (setlistObj) {
                switchCurrentSetlistView(setlistObj.setlist_id, setlistObj.time_signature, setlistObj.default_bpm, setlistObj.setlist_name, false);
            }
        }
        selectPrompterLineByIdx(matchIdx, true);
    }
}

/**
 * Display specific session line at index on the teleprompter stage (backward compatibility)
 */
function displayPrompterLineAtIndex(idx) {
    selectPrompterLineByIdx(idx, true);
}

/**
 * Manually select a prompter line from the View All Session Lines drawer
 * Highlights the line in both drawer & main teleprompter and seeks Ableton playhead (Keyboardist)
 * Keeps drawer window open as requested
 */
function manuallySelectPrompterLine(idx) {
    const parsedIdx = parseInt(idx, 10);
    if (isNaN(parsedIdx)) return;

    selectPrompterLineByIdx(parsedIdx, true, true, true);
}
window.manuallySelectPrompterLine = manuallySelectPrompterLine;

/**
 * Toggle Full Session Lines Drawer Overlay
 */
function toggleSessionLinesDrawer(forceOpen) {
    const drawer = document.getElementById('sessionLinesDrawer');
    if (!drawer) return;
    if (forceOpen === undefined) {
        drawer.classList.toggle('open');
    } else if (forceOpen) {
        drawer.classList.add('open');
    } else {
        drawer.classList.remove('open');
    }

    if (drawer.classList.contains('open')) {
        const activeRow = drawer.querySelector('.drawer-line-row.active-cue-row');
        if (activeRow) {
            setTimeout(() => {
                activeRow.scrollIntoView({ block: 'center', behavior: 'smooth' });
            }, 80);
        }
    }
}
window.toggleSessionLinesDrawer = toggleSessionLinesDrawer;

/**
 * Toggle Fullscreen Stage Mode for maximum visibility
 */
function toggleStageFullscreen() {
    const fsIcon = document.getElementById('fsIcon');
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(err => {
            console.warn(`Error attempting to enable fullscreen: ${err.message}`);
        });
        if (fsIcon) fsIcon.className = 'ri-fullscreen-exit-line';
    } else {
        if (document.exitFullscreen) {
            document.exitFullscreen();
        }
        if (fsIcon) fsIcon.className = 'ri-fullscreen-line';
    }
}

/**
 * Toggle Left Session Setlists Order Sidebar (Collapsible)
 * Allows musician to collapse or expand the setlists panel anytime
 */
function toggleSetlistSidebar(forceOpen) {
    const container = document.getElementById('stageMainContainer');
    const label = document.getElementById('setlistsToggleBtnText');
    if (!container) return;

    if (forceOpen === undefined) {
        container.classList.toggle('setlists-collapsed');
    } else if (forceOpen) {
        container.classList.remove('setlists-collapsed');
    } else {
        container.classList.add('setlists-collapsed');
    }

    const isCollapsed = container.classList.contains('setlists-collapsed');
    if (label) {
        label.innerText = isCollapsed ? 'SHOW SETLISTS' : 'HIDE SETLISTS';
    }

    // Persist user preference across reloads
    try {
        localStorage.setItem('stage_setlists_collapsed', isCollapsed ? 'true' : 'false');
    } catch (e) {}
}
window.toggleSetlistSidebar = toggleSetlistSidebar;

/**
 * Switch Active Setlist View when clicking a setlist in the Left Sidebar
 * Updates HUD tags, dynamically re-renders Metronome for time signature, filters prompter feed, and centers active line
 */
function switchCurrentSetlistView(setlistId, timeSignature, bpm, setlistName, autoCenter = true, fromUserClick = false, sessionSetlistId = null) {
    const targetSetlistId = parseInt(setlistId, 10);
    const targetSlId = (sessionSetlistId !== null && sessionSetlistId !== undefined && sessionSetlistId !== '') ? parseInt(sessionSetlistId, 10) : null;
    const setlists = teleprompterState.setlists || [];
    let curr = null;
    let next = null;

    if (setlists.length > 0) {
        const targetIdx = setlists.findIndex(s =>
            targetSlId && s.session_setlist_id
                ? Number(s.session_setlist_id) === targetSlId
                : Number(s.setlist_id) === targetSetlistId
        );
        if (targetIdx !== -1) {
            curr = setlists[targetIdx];
            next = (targetIdx + 1 < setlists.length) ? setlists[targetIdx + 1] : null;
        }
    }

    if (!curr) {
        curr = {
            setlist_id: targetSetlistId,
            session_setlist_id: targetSlId,
            setlist_name: setlistName,
            time_signature: timeSignature || '4/4',
            default_bpm: bpm || 95
        };
    }

    teleprompterState.currentSetlist = curr;

    // 1. Update active styling in left sidebar
    const allItems = document.querySelectorAll('.sidebar-setlist-item');
    allItems.forEach(item => {
        item.classList.remove('active-setlist');
    });

    const activeEl = (targetSlId
        ? document.querySelector(`.sidebar-setlist-item[data-session-setlist-id="${targetSlId}"]`)
        : null) || document.getElementById(`sidebarSetlist_${targetSetlistId}`);
    if (activeEl) {
        activeEl.classList.add('active-setlist');
    }

    // 2. Update metronome dots dynamically according to this setlist's Time Signature FIRST!
    const sig = timeSignature || curr.time_signature || '4/4';
    renderMetronomeDots(sig);

    // 3. Update BPM readout
    const targetBpm = bpm || curr.default_bpm || 95;
    updateAbletonBpm(targetBpm);

    // 4. Update HUD tags (Now Playing & Next Playing)
    updateSetlistHudTags(curr, next);

    if (fromUserClick) {
        teleprompterState.suppressAutoSetlistSwitchUntil = Date.now() + 2500;
    }

    // 5. Locate first VALID line for this setlist (strictly excluding STOP lines)
    const lines = teleprompterState.sessionLines || [];
    let firstLineIndex = lines.findIndex(l => {
        const matches = targetSlId && l.session_setlist_id
            ? Number(l.session_setlist_id) === targetSlId
            : Number(l.setlist_id) === targetSetlistId;
        const isStopCue = (l.lyrics_text || '').trim().toUpperCase() === 'STOP';
        return matches && !isStopCue;
    });

    let targetPos = null;
    if (firstLineIndex !== -1 && lines[firstLineIndex]) {
        targetPos = (lines[firstLineIndex].ableton_position || '').trim();
    }

    // 6. Inform server & sync all band members' monitors to this setlist & meter
    if (window.teleprompterSocket && window.teleprompterSocket.readyState === WebSocket.OPEN) {
        window.teleprompterSocket.send(JSON.stringify({
            action: 'SWITCH_ACTIVE_SETLIST',
            setlistId: curr.setlist_id,
            sessionSetlistId: curr.session_setlist_id,
            timeSignature: sig,
            bpm: targetBpm,
            setlistName: setlistName || curr.setlist_name,
            seekPosition: targetPos,
            currentSetlist: curr,
            nextSetlist: next
        }));
    }

    const allLineElements = document.querySelectorAll('.prompter-line-item');
    allLineElements.forEach(item => {
        // Ensure all lines remain visible so entire session sequence is accessible
        item.style.display = '';
        if (firstLineIndex === -1) {
            const itemSlId = parseInt(item.getAttribute('data-session-setlist-id'), 10);
            const itemSetlistId = parseInt(item.getAttribute('data-setlist-id'), 10);
            const idx = parseInt(item.getAttribute('data-idx'), 10);
            const matches = targetSlId && !isNaN(itemSlId) ? (itemSlId === targetSlId) : (itemSetlistId === targetSetlistId);
            if (matches) firstLineIndex = idx;
        }
    });

    const emptyState = document.getElementById('prompterEmptyState');
    if (emptyState) {
        emptyState.style.display = (allLineElements.length === 0) ? 'flex' : 'none';
    }

    // 7. Highlight, vertically center, and move Ableton playhead to first valid line using active meter
    if (firstLineIndex !== -1 && (autoCenter || fromUserClick)) {
        selectPrompterLineByIdx(firstLineIndex, true, fromUserClick, fromUserClick, sig);
    }

    // 8. Notify stage monitor via subtle toast
    if (typeof showToastNotification === 'function') {
        showToastNotification(`Setlist: ${setlistName || curr.setlist_name}`, 'info');
    }
}
window.switchCurrentSetlistView = switchCurrentSetlistView;

/**
 * Primary WebSocket Engine for Live Teleprompter and Ableton Synchronization
 */
function initPlayerWebSocket() {
    const prompterFeed = document.getElementById('teleprompterFeedContainer');
    const stageContainer = document.getElementById('stageMainContainer');
    const dashboardMain = document.querySelector('.player-dashboard-main');
    const badge = document.getElementById('playerStatusText');
    const statusDot = document.getElementById('statusDot');

    // Run on teleprompter stage page or player dashboard (to receive live stage alerts)
    if (!prompterFeed && !stageContainer && !dashboardMain) return;

    if (prompterFeed || stageContainer) {
        // Restore saved left sidebar collapsed state
        try {
            const savedCollapsed = localStorage.getItem('stage_setlists_collapsed');
            if (savedCollapsed === 'true') {
                toggleSetlistSidebar(false);
            }
        } catch (e) {}

        // Load initial session and setlist data from embedded JSON
        try {
            const dataScript = document.getElementById('teleprompterSessionData');
            if (dataScript && dataScript.textContent) {
                const parsedData = JSON.parse(dataScript.textContent);
                teleprompterState.session = parsedData.session;
                teleprompterState.role = parsedData.role || '';
                const roleLower = String(parsedData.role || '').toLowerCase();
                teleprompterState.isKeyboardist = Boolean(parsedData.isKeyboardist || roleLower.includes('keyboard') || roleLower.includes('keys'));
                teleprompterState.isMidiConfigured = Boolean(parsedData.isMidiConfigured);
                if (teleprompterState.isKeyboardist && !teleprompterState.isMidiConfigured) {
                    updateKeyboardistMidiNotification({
                        configured: false,
                        connected: false,
                        warningMessage: parsedData.midiWarningMessage || 'Ableton Live sync & playhead control are offline. Please configure MIDI IN/OUT ports in Admin Settings.'
                    });
                }
                teleprompterState.setlists = parsedData.setlists || [];
                teleprompterState.currentSetlist = parsedData.currentSetlist;
                teleprompterState.nextSetlist = parsedData.nextSetlist;
                teleprompterState.sessionLines = parsedData.sessionLines || [];
                teleprompterState.timeSignature = parsedData.initialTimeSignature || '4/4';
                teleprompterState.bpm = parsedData.initialBpm || 95;

                // Render metronome dots for the setlist's time signature immediately
                renderMetronomeDots(teleprompterState.timeSignature);
                updateAbletonBpm(teleprompterState.bpm);
                updateSetlistHudTags(teleprompterState.currentSetlist, teleprompterState.nextSetlist);

                // Vertically center initial active line on screen
                setTimeout(() => {
                    const activeEl = document.querySelector('.prompter-line-item.active-line');
                    if (activeEl) {
                        scrollToActiveLine(activeEl, false);
                    }
                }, 180);
            }
        } catch (e) {
            console.warn('Error parsing embedded teleprompter session data:', e);
            renderMetronomeDots('4/4');
        }
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    let socket;

    function connect() {
        if (badge) {
            badge.innerText = 'CONNECTING TO ABLETON...';
            badge.style.color = '#38bdf8';
        }

        socket = new WebSocket(wsUrl);
        window.teleprompterSocket = socket;

        socket.onopen = () => {
            console.log('⚡ Connected to Ableton MIDI Bridge WebSocket Server');
            if (badge) {
                badge.innerText = 'SYNCED WITH ABLETON LIVE';
                badge.style.color = '#34d399';
            }
            if (statusDot) {
                statusDot.className = 'stage-badge-dot pulse-emerald';
            }
            // Request fresh Ableton live state
            socket.send(JSON.stringify({ action: 'GET_ABLETON_STATE' }));
        };

        socket.onclose = () => {
            console.log('🔌 Disconnected from Ableton MIDI Bridge. Reconnecting in 2s...');
            if (badge) {
                badge.innerText = 'DISCONNECTED (RECONNECTING...)';
                badge.style.color = '#f87171';
            }
            if (statusDot) {
                statusDot.className = 'stage-badge-dot';
                statusDot.style.background = '#f87171';
            }
            setTimeout(connect, 2000);
        };

        socket.onerror = (err) => {
            console.error('WebSocket Error:', err);
        };

        socket.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);

                // 0. Stage Alert from Director
                if (data.type === 'STAGE_ALERT_MESSAGE') {
                    showStageAlertModal(data);
                    return;
                }

                // 1. Ableton Metronome Beat Pulse (MIDI Clock tick)
                if (data.type === 'ABLETON_BEAT') {
                    if (data.bpm) updateAbletonBpm(data.bpm);
                    if (data.timeSignature && data.timeSignature !== teleprompterState.timeSignature) {
                        renderMetronomeDots(data.timeSignature);
                    }
                    if (data.beat !== undefined) {
                        triggerMetronomeBeat(data.beat, data.bar);
                    }
                    handleIncomingAbletonPosition(data);
                    return;
                }

                // 2. Full Ableton Telemetry Sync (Position, Transport, BPM, Setlists)
                if (data.type === 'ABLETON_SYNC' || data.type === 'ABLETON_INIT_STATE') {
                    if (data.bpm) updateAbletonBpm(data.bpm);
                    
                    if (data.timeSignature && data.timeSignature !== teleprompterState.timeSignature) {
                        renderMetronomeDots(data.timeSignature);
                    }

                    if (data.bar !== undefined && data.beat !== undefined) {
                        triggerMetronomeBeat(data.beat, data.bar);
                    }

                    handleIncomingAbletonPosition(data);

                    if (data.playing !== undefined) {
                        teleprompterState.playing = Boolean(data.playing);
                        updateTransportButtonsUI(teleprompterState.playing);
                    }

                    if (data.metronomeMuted !== undefined) {
                        updateMetronomeMuteUI(data.metronomeMuted);
                    }

                    if (data.metronomeVolume !== undefined) {
                        updateMetronomeVolUI(data.metronomeVolume);
                    }

                    if (data.currentSetlist || data.nextSetlist) {
                        updateSetlistHudTags(data.currentSetlist, data.nextSetlist);
                    }

                    // Direct chord / lyrics overrides if sent
                    if (data.chord && chordBox) {
                        chordBox.innerText = data.chord;
                        chordBox.classList.remove('pulse-chord');
                        void chordBox.offsetWidth;
                        chordBox.classList.add('pulse-chord');
                    }
                    if (data.lyrics && lyricsBox) {
                        lyricsBox.innerText = data.lyrics;
                    }
                    return;
                }

                // 3. MIDI Note On Event
                if (data.type === 'MIDI_NOTE_ON' || data.note !== undefined) {
                    if (data.chord && chordBox) {
                        chordBox.innerText = data.chord;
                        chordBox.classList.remove('pulse-chord');
                        void chordBox.offsetWidth;
                        chordBox.classList.add('pulse-chord');
                    }
                    if (data.lyrics && lyricsBox) {
                        lyricsBox.innerText = data.lyrics;
                    }
                    handleIncomingAbletonPosition(data);
                }

                // 4. MIDI Hardware Configuration Status Update
                if (data.type === 'MIDI_STATUS') {
                    updateKeyboardistMidiNotification(data);
                    return;
                }

                // 5. MIDI Unconfigured Warning Alert
                if (data.type === 'MIDI_STATUS_WARNING') {
                    if (typeof showToastNotification === 'function') {
                        showToastNotification(`⚠️ ${data.message || 'MIDI Ports are not configured!'}`, 'warning');
                    }
                    return;
                }
            } catch (err) {
                console.error('Error handling WebSocket message:', err);
            }
        };
    }

    connect();
}



// ============================================================
// 4. LIVE STAGE ANNOUNCEMENTS & CUES BROADCAST
// ============================================================

/**
 * Broadcast live stage announcement from Admin Console to all band player monitors
 */
async function broadcastLiveStageAlert() {
    const input = document.getElementById('broadcastMessageInput');
    const typeSelect = document.getElementById('broadcastAlertType');
    const feedback = document.getElementById('broadcastStatusFeedback');
    const btn = document.getElementById('btnBroadcastAlert');

    if (!input || !input.value.trim()) {
        if (input) {
            input.focus();
            input.classList.add('input-warning-glow');
            setTimeout(() => input.classList.remove('input-warning-glow'), 1500);
        }
        return;
    }

    const message = input.value.trim();
    const alertType = typeSelect ? typeSelect.value : 'info';

    if (btn) btn.disabled = true;
    if (feedback) {
        feedback.innerHTML = '<span style="color: #38bdf8;"><i class="ri-loader-4-line ri-spin"></i> Broadcasting message to all stage monitors...</span>';
    }

    try {
        const res = await fetch('/api/admin/broadcast-alert', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message, alertType })
        });
        const data = await res.json();
        if (data.success) {
            input.value = '';
            if (feedback) {
                feedback.innerHTML = `<span style="color: #34d399; font-weight: 600;"><i class="ri-checkbox-circle-fill"></i> Broadcasted to ${data.sentCount} active stage monitor(s) at ${data.timestamp}!</span>`;
                setTimeout(() => {
                    if (feedback) feedback.innerHTML = '';
                }, 6000);
            }
        } else {
            throw new Error(data.error || 'Broadcast failed');
        }
    } catch (err) {
        console.error('Broadcast error:', err);
        if (feedback) {
            feedback.innerHTML = `<span style="color: #f87171;"><i class="ri-error-warning-fill"></i> Error: ${err.message}</span>`;
        }
    } finally {
        if (btn) btn.disabled = false;
    }
}

/**
 * Quick preset button helper to populate broadcast announcement input
 * @param {string} presetText 
 * @param {string} alertType 
 */
function setBroadcastPreset(presetText, alertType) {
    const input = document.getElementById('broadcastMessageInput');
    const typeSelect = document.getElementById('broadcastAlertType');
    if (input) {
        input.value = presetText;
        input.focus();
    }
    if (typeSelect && alertType) {
        typeSelect.value = alertType;
    }
}

/**
 * Display live stage alert modal on player teleprompter screen
 * @param {Object} data 
 */
function showStageAlertModal(data) {
    const modal = document.getElementById('stageLiveAlertModal');
    const msgText = document.getElementById('stageAlertMessageText');
    const sender = document.getElementById('stageAlertSenderInfo');
    const time = document.getElementById('stageAlertTimeInfo');
    const badge = document.getElementById('stageAlertBadge');
    const badgeText = document.getElementById('stageAlertBadgeText');
    const titleEl = document.getElementById('stageAlertTitle');
    const iconEl = document.getElementById('stageAlertIcon');
    const card = document.getElementById('stageAlertModalCard');

    if (!modal || !msgText) return;

    msgText.textContent = data.message || 'Live Stage Alert received';

    if (sender) {
        sender.innerHTML = '<i class="ri-user-star-line"></i> ';
        sender.appendChild(document.createTextNode(data.sender || 'Stage Director'));
    }
    if (time) {
        time.innerHTML = '<i class="ri-time-line"></i> ';
        time.appendChild(document.createTextNode(data.timestamp || 'Just now'));
    }

    // Apply color urgency theme (info / warning / urgent)
    if (card) {
        card.classList.remove('alert-type-info', 'alert-type-warning', 'alert-type-urgent');
        const alertType = (data.alertType === 'warning' || data.alertType === 'urgent') ? data.alertType : 'info';
        card.classList.add(`alert-type-${alertType}`);

        const targetBadge = badgeText || badge;
        if (alertType === 'urgent') {
            if (targetBadge) targetBadge.textContent = 'URGENT STAGE ALERT';
            if (titleEl) titleEl.textContent = 'IMMEDIATE ACTION REQUIRED';
            if (iconEl) iconEl.className = 'ri-alarm-warning-fill';
        } else if (alertType === 'warning') {
            if (targetBadge) targetBadge.textContent = 'STAGE NOTICE';
            if (titleEl) titleEl.textContent = 'ATTENTION BAND';
            if (iconEl) iconEl.className = 'ri-error-warning-fill';
        } else {
            if (targetBadge) targetBadge.textContent = 'LIVE STAGE MESSAGE';
            if (titleEl) titleEl.textContent = 'DIRECTOR ANNOUNCEMENT';
            if (iconEl) iconEl.className = 'ri-broadcast-fill';
        }
    }

    // Play subtle synthesized audio notification if audio context is permitted
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.15); // A5
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
    } catch (e) {
        // Audio playback restricted without user interaction
    }

    modal.classList.add('active');
    modal.classList.add('modal-open');
}

/**
 * Dismiss stage alert modal on player screen
 */
function dismissStageAlertModal() {
    const modal = document.getElementById('stageLiveAlertModal');
    if (modal) {
        modal.classList.remove('active');
        modal.classList.remove('modal-open');
    }
}

/**
 * Handle clicking outside the stage alert modal card
 * @param {MouseEvent} e 
 */
function handleStageAlertOverlayClick(e) {
    if (e.target && e.target.id === 'stageLiveAlertModal') {
        dismissStageAlertModal();
    }
}

/**
 * Legacy simulated MIDI cues broadcast (retained for backward compatibility)
 */
async function simulateMidi(note, chord, lyrics) {
    const feedback = document.getElementById('simFeedback');
    try {
        await fetch('/api/admin/simulate-midi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ note, chord, lyrics, velocity: 110, songTitle: 'Neon Vibes Stage Live' })
        });
    } catch (err) {}
}


// ============================================================
// 5. EDIT BAND MEMBER MODAL & SIDEBAR CONTROLS
// ============================================================

/**
 * Open the Edit Band Member modal and populate existing values
 * @param {number|string} id 
 * @param {string} name 
 * @param {string} role 
 */
function openEditPlayerModal(id, name, role) {
    const modal = document.getElementById('editPlayerModal');
    const form = document.getElementById('editPlayerForm');
    const nameInput = document.getElementById('editMemberName');
    const roleInput = document.getElementById('editInstrumentRole');

    if (!modal || !form) return;

    form.action = `/api/admin/members/edit/${id}`;
    if (nameInput) nameInput.value = name || '';
    if (roleInput) roleInput.value = role || '';

    modal.classList.add('active');
    if (nameInput) {
        setTimeout(() => nameInput.focus(), 150);
    }
}

/**
 * Close the Edit Band Member modal
 */
function closeEditPlayerModal() {
    const modal = document.getElementById('editPlayerModal');
    if (modal) {
        modal.classList.remove('active');
    }
}

/**
 * Close edit modal when clicking backdrop
 * @param {MouseEvent} e 
 */
function handleEditModalOverlayClick(e) {
    if (e.target.id === 'editPlayerModal') {
        closeEditPlayerModal();
    }
}

/**
 * Toggle Admin Sidebar on mobile / tablets
 * @param {boolean} show 
 */
function toggleAdminSidebar(show) {
    const sidebar = document.getElementById('adminSidebar');
    if (!sidebar) return;

    if (show) {
        sidebar.classList.add('sidebar-open');
    } else {
        sidebar.classList.remove('sidebar-open');
    }
}

/**
 * Toggle the Logout Confirmation Modal
 * @param {boolean} show 
 */
function toggleLogoutModal(show) {
    const modal = document.getElementById('logoutConfirmModal');
    if (!modal) return;

    if (show) {
        modal.classList.add('active');
    } else {
        modal.classList.remove('active');
    }
}

/**
 * Handle clicking outside the logout modal to dismiss
 * @param {MouseEvent} e 
 */
function handleLogoutModalOverlayClick(e) {
    if (e.target.id === 'logoutConfirmModal') {
        toggleLogoutModal(false);
    }
}

// Global Escape listener to dismiss any active modal or open sidebar
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        toggleAdminModal(false);
        closeEditPlayerModal();
        toggleLogoutModal(false);
        toggleAdminSidebar(false);
        dismissStageAlertModal();
        closeNetworkConnectModal();
        if (typeof toggleEditSongModal === 'function') toggleEditSongModal(false);
        if (typeof toggleBpmWarningModal === 'function') toggleBpmWarningModal(false);
    }
});

// ============================================================
// 5C. WI-FI & DEVICE CONNECTION MODAL CONTROLS
// ============================================================

/**
 * Open the Network & Wi-Fi Connection Modal and refresh live details
 */
function openNetworkConnectModal() {
    const modal = document.getElementById('networkConnectModal');
    if (!modal) return;

    modal.classList.add('active');
    modal.classList.add('modal-open');

    // Fetch fresh network info from server in case IP or Wi-Fi network changed
    fetch('/api/network-info')
        .then(res => res.json())
        .then(data => {
            if (data) {
                const ssidEl = document.getElementById('netModalSsid');
                const urlEl = document.getElementById('netModalUrl');
                const hostUrlEl = document.getElementById('netModalHostUrl');
                const domainEl = document.getElementById('netModalDomainUrl');
                const qrImg = document.getElementById('netModalQrImg');

                if (ssidEl && data.wifiSsid) ssidEl.textContent = data.wifiSsid;
                if (urlEl && data.networkUrl) urlEl.textContent = data.networkUrl;
                if (hostUrlEl && data.hostnameUrl) hostUrlEl.textContent = data.hostnameUrl;
                if (domainEl && data.localDomainUrl) domainEl.textContent = data.localDomainUrl;

                if (qrImg) {
                    if (data.qrDataUrl) {
                        qrImg.src = data.qrDataUrl;
                    } else if (data.networkUrl) {
                        qrImg.src = `/api/qrcode?url=${encodeURIComponent(data.networkUrl)}`;
                    }
                }
            }
        })
        .catch(() => {});
}

/**
 * Close Network Connection modal
 */
function closeNetworkConnectModal() {
    const modal = document.getElementById('networkConnectModal');
    if (modal) {
        modal.classList.remove('active');
        modal.classList.remove('modal-open');
    }
}

/**
 * Handle clicking outside network connect modal card
 * @param {MouseEvent} e 
 */
function handleNetworkModalOverlayClick(e) {
    if (e.target && e.target.id === 'networkConnectModal') {
        closeNetworkConnectModal();
    }
}

/**
 * Copy text or element target to clipboard with visual feedback
 * @param {string} textToCopy 
 * @param {HTMLElement} btnEl 
 */
async function copyNetworkLink(textToCopy, btnEl) {
    if (!textToCopy && btnEl) {
        const targetId = btnEl.getAttribute('data-target');
        const targetEl = document.getElementById(targetId);
        if (targetEl) textToCopy = targetEl.textContent.trim();
    }
    if (!textToCopy) return;

    function showFeedback() {
        if (!btnEl) return;
        const originalHtml = btnEl.innerHTML;
        const originalTitle = btnEl.getAttribute('title') || '';
        const hadText = btnEl.querySelector('span') !== null;

        if (hadText) {
            btnEl.innerHTML = '<i class="ri-check-line" style="color: #34d399;"></i> <span style="color: #34d399;">COPIED!</span>';
        } else {
            btnEl.innerHTML = '<i class="ri-check-line" style="color: #34d399; font-size: 1.25rem;"></i>';
            btnEl.setAttribute('title', 'Copied to clipboard!');
        }
        btnEl.style.borderColor = '#10b981';
        btnEl.style.boxShadow = '0 0 16px rgba(16, 185, 129, 0.4)';

        setTimeout(() => {
            btnEl.innerHTML = originalHtml;
            btnEl.setAttribute('title', originalTitle);
            btnEl.style.borderColor = '';
            btnEl.style.boxShadow = '';
        }, 2000);
    }

    try {
        await navigator.clipboard.writeText(textToCopy);
        showFeedback();
    } catch (err) {
        // Fallback for older browsers
        const temp = document.createElement('textarea');
        temp.value = textToCopy;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
        showFeedback();
    }
}

// ============================================================
// 5B. EDIT SONG DETAILS MODAL CONTROLS
// ============================================================

/**
 * Handle clicking on the edit button for a song card
 * @param {HTMLElement} btn 
 */
function handleEditSongClick(btn) {
    if (!btn) return;
    const songData = {
        id: btn.getAttribute('data-id'),
        title: btn.getAttribute('data-title'),
        artist: btn.getAttribute('data-artist') || '',
        bpm: btn.getAttribute('data-bpm') || 120,
        key: btn.getAttribute('data-key') || 'C',
        time_signature: btn.getAttribute('data-meter') || '4/4'
    };
    openEditSongModal(songData);
}

/**
 * Open the Edit Song Details modal and populate values
 * @param {Object} songData 
 */
function openEditSongModal(songData) {
    if (!songData) return;
    const editIdField = document.getElementById('editSongId');
    const editTitleField = document.getElementById('editSongTitle');
    const editArtistField = document.getElementById('editSongArtist');
    const editBpmField = document.getElementById('editSongBpm');
    const editKeyField = document.getElementById('editSongKey');
    const editMeterField = document.getElementById('editSongMeter');
    const editForm = document.getElementById('editSongForm');

    if (editIdField) editIdField.value = songData.id || '';
    if (editTitleField) editTitleField.value = songData.title || '';
    if (editArtistField) editArtistField.value = songData.artist || '';
    if (editBpmField) editBpmField.value = songData.bpm || 120;
    if (editKeyField) editKeyField.value = songData.key || 'C';
    if (editMeterField) editMeterField.value = songData.time_signature || '4/4';
    if (editForm) editForm.action = '/api/admin/songs/edit/' + songData.id;
    
    const sub = document.getElementById('editModalSubTitle');
    if (sub) {
        sub.innerHTML = `Track ID #${songData.id} &bull; <span style="color: #fff; font-weight: 700;">${songData.title || ''}</span>`;
    }

    if (typeof checkEditBpmWarning === 'function') {
        checkEditBpmWarning();
    }
    toggleEditSongModal(true);
}

/**
 * Show or hide the Edit Song Details modal
 * @param {boolean} show 
 */
function toggleEditSongModal(show) {
    const modal = document.getElementById('editSongModal');
    if (!modal) return;
    if (show) {
        modal.classList.add('active');
        modal.classList.add('modal-open');
        const titleInput = document.getElementById('editSongTitle');
        if (titleInput) {
            setTimeout(() => titleInput.focus(), 120);
        }
    } else {
        modal.classList.remove('active');
        modal.classList.remove('modal-open');
    }
}

/**
 * Handle clicking on backdrop overlay of edit song modal
 * @param {MouseEvent} e 
 */
function handleEditSongModalOverlayClick(e) {
    if (e.target && e.target.id === 'editSongModal') {
        toggleEditSongModal(false);
    }
}


// ============================================================
// 6. FIRST-TIME ADMIN AUTO-POPUP CHECK
// ============================================================

function checkInitialAdminState() {
    const modal = document.getElementById('adminLoginModal');
    if (!modal) return;

    // Check if admin credentials are missing in database
    const hasAdmin = modal.getAttribute('data-has-admin') === 'true';
    const isHomePage = window.location.pathname === '/' || window.location.pathname === '';

    // If no admin credentials exist in DB, automatically popup registration modal
    if (!hasAdmin && isHomePage) {
        setTimeout(() => {
            toggleAdminModal(true);
        }, 600);
    }
}


// ============================================================
// 7. PASSWORD VISIBILITY TOGGLE
// ============================================================

/**
 * Toggle password input field visibility (show / hide text)
 * @param {string} inputId 
 * @param {HTMLElement} btn 
 */
function togglePasswordVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;

    const icon = btn ? btn.querySelector('i') : null;
    if (input.type === 'password') {
        input.type = 'text';
        if (icon) {
            icon.className = 'ri-eye-off-line';
        }
        if (btn) btn.setAttribute('title', 'Hide Password');
    } else {
        input.type = 'password';
        if (icon) {
            icon.className = 'ri-eye-line';
        }
        if (btn) btn.setAttribute('title', 'Show Password');
    }
}
window.togglePasswordVisibility = togglePasswordVisibility;


// ============================================================
// 7.5 GLOBAL CONFIRM DELETE MODAL CONTROLS
// ============================================================

let confirmDeleteCallback = null;

function openConfirmDeleteModal(actionOrCallback, title, encodedMessage, btnText, returnTo) {
    const modal = document.getElementById('confirmDeleteModal');
    const form = document.getElementById('confirmDeleteForm');
    const titleEl = document.getElementById('confirmDeleteTitle');
    const msgEl = document.getElementById('confirmDeleteMessage');
    const btnTextEl = document.getElementById('confirmDeleteBtnText');
    const returnToEl = document.getElementById('confirmDeleteReturnTo');

    confirmDeleteCallback = null;
    if (typeof actionOrCallback === 'function') {
        confirmDeleteCallback = actionOrCallback;
        if (form) form.action = 'javascript:void(0);';
    } else {
        if (form) form.action = actionOrCallback || '';
    }

    if (returnToEl) {
        returnToEl.value = returnTo || '';
    }

    if (titleEl) titleEl.textContent = title || 'CONFIRM DELETE';
    if (msgEl) {
        let raw = '';
        try {
            raw = decodeURIComponent(encodedMessage || 'Are you sure you want to proceed with this deletion?');
        } catch (e) {
            raw = encodedMessage || 'Are you sure you want to proceed with this deletion?';
        }

        // Clean any HTML entities like &quot;, &#34;, &#39;, &apos;
        raw = raw.replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'");

        // Basic escape for security
        let safe = raw
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        // Highlight any quoted item (like "පියමැන්නේ" or “පියමැන්නේ”) with the glowing badge and clean curly quotes
        safe = safe.replace(/(["“])([^"”]+)(["”])/g, function(match, q1, text, q2) {
            return '<span class="confirm-delete-target-badge">“' + text + '”</span>';
        });

        msgEl.innerHTML = safe;
    }
    if (btnTextEl) btnTextEl.textContent = btnText || 'YES, DELETE';

    if (modal) {
        modal.classList.add('active');
        modal.classList.add('modal-open');
    }
}

function closeConfirmDeleteModal() {
    confirmDeleteCallback = null;
    const modal = document.getElementById('confirmDeleteModal');
    if (modal) {
        modal.classList.remove('active');
        modal.classList.remove('modal-open');
    }
}

function handleConfirmDeleteOverlayClick(e) {
    if (e.target && e.target.id === 'confirmDeleteModal') {
        closeConfirmDeleteModal();
    }
}

function handleConfirmDeleteSubmit(e) {
    if (typeof confirmDeleteCallback === 'function') {
        if (e && e.preventDefault) e.preventDefault();
        const cb = confirmDeleteCallback;
        confirmDeleteCallback = null;
        closeConfirmDeleteModal();
        cb();
        return false;
    }
    return true;
}

window.openConfirmDeleteModal = openConfirmDeleteModal;
window.closeConfirmDeleteModal = closeConfirmDeleteModal;
window.handleConfirmDeleteOverlayClick = handleConfirmDeleteOverlayClick;
window.handleConfirmDeleteSubmit = handleConfirmDeleteSubmit;

// ============================================================
// 8. RIGHT-SIDE TOAST & NOTIFICATION POPUP MANAGER (SYSTEM-WIDE)
// ============================================================

/**
 * Smoothly dismiss a floating toast popup to the right and remove it
 * @param {HTMLElement} element 
 */
function dismissToastPopup(element) {
    if (!element || element.dataset.dismissing === 'true') return;
    element.dataset.dismissing = 'true';
    element.classList.add('toast-slide-out');
    setTimeout(() => {
        if (element && element.parentNode) {
            element.parentNode.removeChild(element);
        }
    }, 380);
}
window.dismissToastPopup = dismissToastPopup;

/**
 * Remove emoji characters from notification messages
 * @param {string} str 
 */
function cleanToastMessage(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu, '')
              .replace(/\s{2,}/g, ' ')
              .trim();
}

/**
 * Universal dynamic toast notification floating from the right
 * @param {string} message 
 * @param {'success'|'error'|'info'} type 
 */
function showToastNotification(message, type = 'success') {
    let toast = document.getElementById('stageToastNotification');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'stageToastNotification';
        toast.className = 'stage-toast-notice';
        document.body.appendChild(toast);
    }

    const cleanMsg = cleanToastMessage(message);
    const isError = (type === 'error');
    const iconClass = isError ? 'ri-error-warning-fill' : 'ri-checkbox-circle-fill';
    const iconColor = isError ? '#f87171' : '#34d399';
    const borderColor = isError ? 'rgba(239, 68, 68, 0.65)' : 'rgba(16, 185, 129, 0.65)';
    const borderLeft = isError ? '5px solid #ef4444' : '5px solid #10b981';
    const bg = isError 
        ? 'linear-gradient(135deg, rgba(127, 29, 29, 0.96), rgba(15, 23, 42, 0.98))' 
        : 'linear-gradient(135deg, rgba(6, 78, 59, 0.96), rgba(15, 23, 42, 0.98))';
    const shadow = isError
        ? '0 16px 40px rgba(0, 0, 0, 0.8), 0 0 25px rgba(239, 68, 68, 0.35)'
        : '0 16px 40px rgba(0, 0, 0, 0.8), 0 0 25px rgba(16, 185, 129, 0.35)';

    toast.style.background = bg;
    toast.style.border = `1px solid ${borderColor}`;
    toast.style.borderLeft = borderLeft;
    toast.style.boxShadow = shadow;
    toast.classList.remove('toast-slide-out');

    toast.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px; flex: 1;">
            <i class="${iconClass}" style="color: ${iconColor}; font-size: 1.35rem; flex-shrink: 0; filter: drop-shadow(0 0 8px ${iconColor}88);"></i>
            <span style="font-size: 0.9rem; font-weight: 600; line-height: 1.4; color: #fff;">${cleanMsg}</span>
        </div>
        <button type="button" onclick="window.dismissToastPopup(document.getElementById('stageToastNotification'))" title="Close" aria-label="Close notification" style="background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.12); color: #94a3b8; font-size: 1.15rem; cursor: pointer; border-radius: 8px; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; margin-left: 10px; flex-shrink: 0; transition: all 0.2s ease;">
            <i class="ri-close-line"></i>
        </button>
    `;

    toast.style.display = 'flex';
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(0)';

    if (window.__toastTimeout) clearTimeout(window.__toastTimeout);
    window.__toastTimeout = setTimeout(() => {
        dismissToastPopup(toast);
    }, 4200);
}
window.showToastNotification = showToastNotification;

/**
 * Initialize all page alert banners (.alert-success-banner, #errorBanner) as right-side popups with auto-dismiss
 */
function initFlashPopups() {
    const banners = document.querySelectorAll('.alert-success-banner, #errorBanner, .alert-error-banner, .auth-alert-error#errorBanner');
    banners.forEach((banner, idx) => {
        if (!banner) return;

        // Clean any emojis from banner message text
        const span = banner.querySelector('span');
        if (span) {
            span.textContent = cleanToastMessage(span.textContent);
        }

        // Offset slightly if multiple banners exist
        if (idx > 0) {
            banner.style.top = `${24 + (idx * 78)}px`;
        }

        // Attach dismiss handler to any existing close button, or create one
        let closeBtn = banner.querySelector('button');
        if (!closeBtn) {
            closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.innerHTML = '<i class="ri-close-line"></i>';
            closeBtn.title = 'Dismiss';
            banner.appendChild(closeBtn);
        }
        closeBtn.onclick = (e) => {
            if (e) e.stopPropagation();
            dismissToastPopup(banner);
        };

        // Auto-dismiss smoothly after 4.2 seconds
        setTimeout(() => {
            dismissToastPopup(banner);
        }, 4200);
    });

    // Clean ?success= and ?error= query parameters from address bar so page refresh won't re-trigger banners
    if (window.history && window.history.replaceState) {
        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.has('success') || currentUrl.searchParams.has('error')) {
            currentUrl.searchParams.delete('success');
            currentUrl.searchParams.delete('error');
            const cleanQuery = currentUrl.searchParams.toString();
            const cleanUrl = currentUrl.pathname + (cleanQuery ? ('?' + cleanQuery) : '') + currentUrl.hash;
            window.history.replaceState({}, document.title, cleanUrl);
        }
    }
}

// ============================================================
// 10. MOBILE & STAGE SCREEN WAKE LOCK (KEEP DISPLAY ALWAYS ON)
// ============================================================
let screenWakeLock = null;
let wakeLockVideoFallback = null;

/**
 * Request Screen Wake Lock using HTML5 Screen Wake Lock API
 * or fall back to silent looping inline video for older devices
 */
async function requestScreenWakeLock() {
    // 1. Try Native Screen Wake Lock API (Chrome Android, iOS 16.4+, Edge, Safari)
    if ('wakeLock' in navigator && typeof navigator.wakeLock.request === 'function') {
        try {
            if (!screenWakeLock) {
                screenWakeLock = await navigator.wakeLock.request('screen');
                screenWakeLock.addEventListener('release', () => {
                    console.log('💡 [WakeLock] Screen Wake Lock was released by system.');
                    screenWakeLock = null;
                });
                console.log('💡 [WakeLock] Native Screen Wake Lock acquired. Display will stay ON.');
            }
            return true;
        } catch (err) {
            console.debug('[WakeLock] Native wakeLock request error:', err.message);
        }
    }

    // 2. Fallback for older mobile devices: silent loop video element
    enableVideoWakeLockFallback();
    return false;
}

/**
 * Silent loop video fallback for older mobile browsers without native Wake Lock API
 */
function enableVideoWakeLockFallback() {
    if (wakeLockVideoFallback) return;
    try {
        const vid = document.createElement('video');
        vid.setAttribute('playsinline', '');
        vid.setAttribute('webkit-playsinline', '');
        vid.setAttribute('muted', '');
        vid.setAttribute('loop', '');
        vid.muted = true;
        vid.playsInline = true;
        vid.loop = true;
        vid.style.position = 'fixed';
        vid.style.top = '-9999px';
        vid.style.left = '-9999px';
        vid.style.width = '1px';
        vid.style.height = '1px';
        vid.style.opacity = '0.01';
        vid.style.pointerEvents = 'none';

        // 1-frame blank MP4 video
        vid.src = 'data:video/mp4;base64,AAAAHGZ0eXBtcDQyAAAAAG1wNDJpc29tYXZjMQAAAAhmcmVlAAAAG21kYXQAAAKsBgX//wAB4AABAAAAAAAYaW5pdAAAAAAAAAA=';
        document.body.appendChild(vid);
        vid.play().catch(() => {});
        wakeLockVideoFallback = vid;
        console.log('💡 [WakeLock] Fallback keep-awake loop enabled.');
    } catch (e) {
        // Ignore fallback errors
    }
}

/**
 * Initialize automatic Screen Wake Lock for all mobile & stage users
 */
function initScreenWakeLock() {
    // Attempt immediately on load
    requestScreenWakeLock();

    // Re-acquire wake lock whenever page becomes visible again (e.g. mobile user returns from background)
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            requestScreenWakeLock();
        }
    });

    // Mobile browsers require a user interaction (touch/click) to authorize wakeLock if page load is restricted
    const userEvents = ['touchstart', 'touchend', 'click', 'pointerdown'];
    const handleFirstUserActivation = () => {
        if (!screenWakeLock) {
            requestScreenWakeLock();
        }
    };
    userEvents.forEach(evtName => {
        window.addEventListener(evtName, handleFirstUserActivation, { passive: true });
    });
}

window.requestScreenWakeLock = requestScreenWakeLock;

// ============================================================
// 11. TELEPROMPTER FONT SCALING & VIEW MODE CONTROLS
// ============================================================
let prompterFontScale = 1.0;
let prompterViewMode = 'both'; // 'both' | 'lyrics' | 'chords'

/**
 * Increase or decrease the prompter chords and lyrics font scale
 */
function adjustPrompterFontSize(delta) {
    prompterFontScale = Math.max(0.6, Math.min(1.8, +(prompterFontScale + delta * 0.1).toFixed(1)));
    applyPrompterFontSize();
    try {
        localStorage.setItem('stagePrompterScale', prompterFontScale.toString());
    } catch (e) {}
}

/**
 * Apply CSS variable --prompter-scale to #teleprompterFeedContainer and update badge
 */
function applyPrompterFontSize() {
    const feed = document.getElementById('teleprompterFeedContainer');
    const badge = document.getElementById('prompterFontSizeBadge');
    if (feed) {
        feed.style.setProperty('--prompter-scale', prompterFontScale);
    }
    if (badge) {
        badge.innerText = `${Math.round(prompterFontScale * 100)}%`;
    }
}

/**
 * Toggle Chords & Lyrics on/off (both, lyrics only, chords only)
 */
function setPrompterViewMode(mode) {
    prompterViewMode = mode;
    const feed = document.getElementById('teleprompterFeedContainer');
    if (feed) {
        feed.classList.remove('mode-lyrics-only', 'mode-chords-only');
        if (mode === 'lyrics') {
            feed.classList.add('mode-lyrics-only');
        } else if (mode === 'chords') {
            feed.classList.add('mode-chords-only');
        }
    }

    const buttons = document.querySelectorAll('.btn-prompter-mode');
    buttons.forEach(btn => {
        if (btn.getAttribute('data-mode') === mode) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    try {
        localStorage.setItem('stagePrompterMode', mode);
    } catch (e) {}

    // Re-center active line after mode change
    const activeLine = document.querySelector('.prompter-line-item.active-line');
    if (activeLine && typeof scrollToActiveLine === 'function') {
        scrollToActiveLine(activeLine, true);
    }
}

/**
 * Initialize prompter user preferences
 * Automatically selects 'lyrics' for Singer, Drummer, and Percussionist,
 * and 'both' (chords + lyrics) for all other band members.
 */
function initPrompterSettings() {
    let roleDefaultMode = 'both';
    try {
        const dataScript = document.getElementById('teleprompterSessionData');
        if (dataScript && dataScript.textContent) {
            const parsed = JSON.parse(dataScript.textContent);
            if (parsed.defaultMode) {
                roleDefaultMode = parsed.defaultMode;
            } else if (parsed.role) {
                const r = String(parsed.role).toLowerCase();
                if (r.includes('singer') || r.includes('vocal') || r.includes('drum') || r.includes('percussion')) {
                    roleDefaultMode = 'lyrics';
                }
            }
        }
    } catch (e) {}

    prompterViewMode = roleDefaultMode;

    try {
        const savedScale = parseFloat(localStorage.getItem('stagePrompterScale'));
        if (!isNaN(savedScale) && savedScale >= 0.6 && savedScale <= 1.8) {
            prompterFontScale = savedScale;
        }
    } catch (e) {}

    applyPrompterFontSize();
    setPrompterViewMode(prompterViewMode);
}

window.adjustPrompterFontSize = adjustPrompterFontSize;
window.setPrompterViewMode = setPrompterViewMode;

// ============================================================
// 9. GLOBAL INITIALIZATION ON DOM CONTENT LOADED
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
    initRoleButtons();
    initPlayerWebSocket();
    checkInitialAdminState();
    initFlashPopups();
    initScreenWakeLock();
    initPrompterSettings();
    updateMetronomeVolUI(metronomeVolume);
});





const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const easymidi = require('easymidi');
const { exec } = require('child_process'); // Module to open browser in OS

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const availableInputs = easymidi.getInputs();
const inputName = availableInputs.find(name => name.toLowerCase() === 'system') || 'system';

if (easymidi.getInputs().includes(inputName)) {
    console.log(`Connected to MIDI Input: ${inputName}`);
    const input = new easymidi.Input(inputName);

    let clockTicks = 0;
    let lastTime = Date.now();
    let currentBpm = 120;
    
    let beatsPerBar = 4; 
    let currentBeat = 1;
    let currentBar = 1;

    io.on('connection', (socket) => {
        socket.on('set-time-signature', (data) => {
            if (data.beatsPerBar) {
                beatsPerBar = parseInt(data.beatsPerBar);
                currentBeat = 1;
                console.log(`Time Signature changed to: ${beatsPerBar}/4`);
            }
        });
    });

    input.on('clock', () => {
        clockTicks++;

        if (clockTicks >= 24) {
            clockTicks = 0;

            const currentTime = Date.now();
            const timeDiff = (currentTime - lastTime) / 1000;
            
            if (timeDiff > 0) {
                currentBpm = Math.round(60 / timeDiff);
                lastTime = currentTime;
            }

            const barBeatPosition = `${currentBar}.${currentBeat}`;

            io.emit('metronome-tick', { 
                bpm: currentBpm,
                beat: currentBeat,
                bar: currentBar,
                position: barBeatPosition,
                beatsPerBar: beatsPerBar
            });

            currentBeat++;
            if (currentBeat > beatsPerBar) {
                currentBeat = 1;
                currentBar++;
            }
        }
    });

    input.on('start', () => {
        console.log('Playback Started');
        currentBeat = 1;
        currentBar = 1;
        clockTicks = 23;
        io.emit('status-update', { playing: true });
    });

    input.on('stop', () => {
        console.log('Playback Stopped');
        currentBeat = 1;
        currentBar = 1;
        clockTicks = 0;
        io.emit('status-update', { playing: false });
    });

    input.on('position', (data) => {
        const totalSixteenths = data.value;
        const totalBeats = Math.floor(totalSixteenths / 4);
        
        currentBar = Math.floor(totalBeats / beatsPerBar) + 1;
        currentBeat = (totalBeats % beatsPerBar) + 1;
        
        clockTicks = 0;

        console.log(`Jumped to Bar: ${currentBar}, Beat: ${currentBeat}`);

        io.emit('metronome-tick', { 
            bpm: currentBpm,
            beat: currentBeat,
            bar: currentBar,
            position: `${currentBar}.${currentBeat}`,
            beatsPerBar: beatsPerBar
        });

        currentBeat++;
        if (currentBeat > beatsPerBar) {
            currentBeat = 1;
            currentBar++;
        }
    });

} else {
    console.log('Could not find "system" MIDI Port!');
}

const PORT = 3000;
const URL = `http://localhost:${PORT}/demo.html`;

server.listen(PORT, () => {
    console.log(`Server running on ${URL}`);

    // Automatically open browser when server starts
    let startCommand;
    switch (process.platform) {
        case 'darwin': // macOS
            startCommand = `open "${URL}"`;
            break;
        case 'win32':  // Windows
            startCommand = `start "" "${URL}"`;
            break;
        default:     // Linux
            startCommand = `xdg-open "${URL}"`;
            break;
    }

    exec(startCommand, (err) => {
        if (err) {
            console.log('Could not open browser automatically. Please open the link manually.');
        } else {
            console.log('Web browser opened automatically!');
        }
    });
});
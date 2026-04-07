let ws;
let currentUsername = "";
let currentRoom = "";

const UI = {
    loginModal: document.getElementById('login-modal'),
    app: document.getElementById('app-container'),
    joinBtn: document.getElementById('join-btn'),
    usernameIn: document.getElementById('username'),
    roomnameIn: document.getElementById('roomname'),
    chatFeed: document.getElementById('chat-feed'),
    chatInput: document.getElementById('chat-input'),
    sendBtn: document.getElementById('send-btn'),
    voiceBtn: document.getElementById('voice-btn'),
    aiBtn: document.getElementById('ai-smart-btn'),
    emojiBtn: document.getElementById('emoji-btn'),
    stickerBtn: document.getElementById('sticker-btn'),
    pickersContainer: document.getElementById('pickers-container'),
    emojiPicker: document.getElementById('emoji-picker'),
    stickerPicker: document.getElementById('sticker-picker'),
    startCallBtn: document.getElementById('start-call-btn'),
    videoGrid: document.getElementById('video-grid'),
    localVideo: document.getElementById('local-video'),
    remoteVideo: document.getElementById('remote-video'),
    endCallBtn: document.getElementById('end-call-btn'),
    incCallModal: document.getElementById('incoming-call-modal'),
    callerName: document.getElementById('caller-name'),
    acceptCallBtn: document.getElementById('accept-call'),
    rejectCallBtn: document.getElementById('reject-call')
};

// ======================================
// LOGIN & SOCKET
// ======================================
UI.joinBtn.addEventListener('click', () => {
    currentUsername = UI.usernameIn.value.trim();
    currentRoom = UI.roomnameIn.value.trim() || '#general';
    if (!currentUsername) return;
    document.getElementById('current-room').textContent = currentRoom;
    
    ws = new WebSocket('ws://127.0.0.1:9999');
    ws.onopen = () => {
        UI.loginModal.classList.remove('active');
        UI.app.classList.remove('hidden');
        ws.send(JSON.stringify({ type: 'join', username: currentUsername, room: currentRoom }));
    };
    ws.onmessage = (evt) => handlePayload(JSON.parse(evt.data));
});

function handlePayload(payload) {
    if (['webrtc_offer', 'webrtc_answer', 'webrtc_ice_candidate', 'call_end'].includes(payload.type)) {
        handleSignaling(payload);
        return;
    }
    
    switch(payload.type) {
        case 'userlist': updateUserList(payload.users); break;
        case 'system': appendMessage('system', null, payload.content); break;
        case 'message': appendMessage(payload.sender===currentUsername?'me':'other', payload.sender, payload.content); break;
        case 'pm': appendMessage(payload.sender.startsWith('You')?'me':'other', payload.sender, payload.content, 'pm'); break;
        case 'ai_thinking': appendMessage('system', null, payload.content); break;
        case 'ai_response': appendMessage('other', 'Claude 🤖', payload.content, 'ai'); break;
        case 'ai_suggestion': UI.chatInput.value = payload.content; break;
        case 'voice': appendVoice(payload.sender===currentUsername?'me':'other', payload.sender, payload.voicedata); break;
        case 'sticker': appendSticker(payload.sender===currentUsername?'me':'other', payload.sender, payload.sticker_url); break;
    }
}

// ======================================
// UI RENDERERS
// ======================================
function updateUserList(users) {
    const ul = document.getElementById('user-list');
    ul.innerHTML = '';
    users.forEach(u => {
        const li = document.createElement('li');
        li.innerHTML = `<div class="avatar-mini" style="background:hsl(${u.length*50%360},70%,50%)">${u[0].toUpperCase()}</div> ${u}`;
        ul.appendChild(li);
    });
}

function createWrapper(align, sender) {
    const wrap = document.createElement('div');
    wrap.className = `msg-wrapper ${align}`;
    if(sender && align !== 'system') wrap.innerHTML = `<div class="msg-info">${sender}</div>`;
    return wrap;
}

function appendMessage(align, sender, text, tag='') {
    const wrap = createWrapper(align, sender);
    const bub = document.createElement('div');
    bub.className = `msg-bubble ${tag} ${align==='system'?'system':''}`;
    bub.textContent = text;
    wrap.appendChild(bub);
    UI.chatFeed.appendChild(wrap);
    UI.chatFeed.scrollTop = 9999;
}

function appendVoice(align, sender, b64) {
    const wrap = createWrapper(align, sender);
    const bub = document.createElement('div');
    bub.className = `msg-bubble`;
    bub.innerHTML = `🎤 Voice Note<br><audio controls src="data:audio/webm;base64,${b64}" class="voice-audio"></audio>`;
    wrap.appendChild(bub);
    UI.chatFeed.appendChild(wrap);
    UI.chatFeed.scrollTop = 9999;
}

function appendSticker(align, sender, url) {
    const wrap = createWrapper(align, sender);
    const bub = document.createElement('div');
    bub.className = `msg-bubble`;
    bub.innerHTML = `<img src="${url}" class="sticker-img">`;
    wrap.appendChild(bub);
    UI.chatFeed.appendChild(wrap);
    UI.chatFeed.scrollTop = 9999;
}

// ======================================
// INPUT & PICKERS
// ======================================
UI.chatInput.addEventListener('keypress', e => { if(e.key === 'Enter') UI.sendBtn.click(); });
UI.sendBtn.addEventListener('click', () => {
    let t = UI.chatInput.value.trim();
    if(!t) return;
    if(t.startsWith('/ai ')) { ws.send(JSON.stringify({ type: 'ai_prompt', content: t.substring(4) })); }
    else { ws.send(JSON.stringify({ type: 'chat', content: t })); }
    UI.chatInput.value = '';
});

UI.aiBtn.addEventListener('click', () => {
    ws.send(JSON.stringify({type: 'get_ai_reply'}));
});

// Pickers Toggle
UI.emojiBtn.addEventListener('click', () => {
    if (!UI.emojiPicker.classList.contains('hidden') && !UI.pickersContainer.classList.contains('hidden')) {
        UI.pickersContainer.classList.add('hidden');
    } else {
        UI.pickersContainer.classList.remove('hidden');
        UI.emojiPicker.classList.remove('hidden');
        UI.stickerPicker.classList.add('hidden');
    }
});
UI.stickerBtn.addEventListener('click', () => {
    if (!UI.stickerPicker.classList.contains('hidden') && !UI.pickersContainer.classList.contains('hidden')) {
        UI.pickersContainer.classList.add('hidden');
    } else {
        UI.pickersContainer.classList.remove('hidden');
        UI.stickerPicker.classList.remove('hidden');
        UI.emojiPicker.classList.add('hidden');
    }
});

// Emoji Insert
UI.emojiPicker.addEventListener('emoji-click', e => {
    UI.chatInput.value += e.detail.unicode;
    UI.pickersContainer.classList.add('hidden');
});
// Sticker Insert
document.querySelectorAll('.sticker-option').forEach(img => {
    img.addEventListener('click', (e) => {
        ws.send(JSON.stringify({type: 'sticker', sticker_url: e.target.dataset.url}));
        UI.pickersContainer.classList.add('hidden');
    });
});

// ======================================
// VOICE RECORDING
// ======================================
let mediaRecorder;
let audioChunks = [];
UI.voiceBtn.addEventListener('mousedown', startVoice);
UI.voiceBtn.addEventListener('mouseup', stopVoice);

function startVoice() {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.start();
        UI.voiceBtn.classList.add('recording');
        audioChunks = [];
        mediaRecorder.addEventListener('dataavailable', e => audioChunks.push(e.data));
        mediaRecorder.addEventListener('stop', () => {
            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            stream.getTracks().forEach(t => t.stop());
            
            const reader = new FileReader();
            reader.readAsDataURL(audioBlob);
            reader.onloadend = () => {
                const b64 = reader.result.split(',')[1];
                ws.send(JSON.stringify({type: 'voice', voicedata: b64}));
            };
        });
    });
}
function stopVoice() {
    if(mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        UI.voiceBtn.classList.remove('recording');
    }
}

// ======================================
// WEBRTC VIDEO CALLING
// ======================================
let pc, localStream;
const config = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
let currentCallTarget = null;
let isIncoming = false;

UI.startCallBtn.addEventListener('click', async () => {
    currentCallTarget = prompt("Who do you want to call? (Enter exact username)");
    if(!currentCallTarget) return;
    await setupLocalVideo();
    createPeerConnection();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({type: 'webrtc_offer', target: currentCallTarget, sdp: offer}));
});

async function handleSignaling(msg) {
    if (msg.type === 'webrtc_offer') {
        currentCallTarget = msg.sender;
        UI.callerName.textContent = `${currentCallTarget} is calling...`;
        UI.incCallModal.classList.add('active');
        isIncoming = msg.sdp; 
    } 
    else if (msg.type === 'webrtc_answer' && pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
    } 
    else if (msg.type === 'webrtc_ice_candidate' && pc) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
    }
    else if (msg.type === 'call_end') {
        closeCall();
    }
}

UI.acceptCallBtn.addEventListener('click', async () => {
    UI.incCallModal.classList.remove('active');
    await setupLocalVideo();
    createPeerConnection();
    await pc.setRemoteDescription(new RTCSessionDescription(isIncoming));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    ws.send(JSON.stringify({type: 'webrtc_answer', target: currentCallTarget, sdp: answer}));
});

UI.rejectCallBtn.addEventListener('click', () => {
    UI.incCallModal.classList.remove('active');
    ws.send(JSON.stringify({type: 'call_end', target: currentCallTarget}));
    closeCall();
});

async function setupLocalVideo() {
    UI.videoGrid.classList.remove('hidden');
    localStream = await navigator.mediaDevices.getUserMedia({video: true, audio: true});
    UI.localVideo.srcObject = localStream;
}

function createPeerConnection() {
    pc = new RTCPeerConnection(config);
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    
    pc.onicecandidate = (e) => {
        if(e.candidate) ws.send(JSON.stringify({type: 'webrtc_ice_candidate', target: currentCallTarget, candidate: e.candidate}));
    };
    pc.ontrack = (e) => {
        UI.remoteVideo.srcObject = e.streams[0];
        document.getElementById('remote-label').textContent = currentCallTarget;
    };
}

UI.endCallBtn.addEventListener('click', () => {
    if(currentCallTarget) ws.send(JSON.stringify({type: 'call_end', target: currentCallTarget}));
    closeCall();
});

function closeCall() {
    if(pc) pc.close();
    pc = null;
    if(localStream) localStream.getTracks().forEach(t => t.stop());
    UI.videoGrid.classList.add('hidden');
    UI.incCallModal.classList.remove('active');
    currentCallTarget = null;
}

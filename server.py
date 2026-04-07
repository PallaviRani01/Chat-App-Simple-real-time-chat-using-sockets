import asyncio
import websockets
import json
import datetime
import os

try:
    from openai import OpenAI
    HAS_OPENAI = True
except ImportError:
    HAS_OPENAI = False

HOST = '127.0.0.1'
PORT = 9999

# clients connects: websocket -> {'username': str, 'room': str}
clients = {}
# room_history: room_name -> list of recent message objects
room_history = {}

ai_client = None
if HAS_OPENAI:
    api_key = os.environ.get("OPENAI_API_KEY")
    if api_key:
        try:
            ai_client = OpenAI(api_key=api_key)
        except Exception:
            pass

def timestamp():
    return datetime.datetime.now().strftime("%H:%M")

async def broadcast_to_room(room_name, message_obj, exclude_ws=None):
    if room_name not in room_history:
        room_history[room_name] = []
    
    if message_obj.get("type") in ("message", "ai_response", "notification", "system", "voice", "sticker"):
        room_history[room_name].append(message_obj)
        if len(room_history[room_name]) > 20: 
            room_history[room_name].pop(0)

    msg_str = json.dumps(message_obj)
    
    for ws, info in list(clients.items()):
        if info['room'] == room_name and ws != exclude_ws:
            try:
                await ws.send(msg_str)
            except Exception:
                pass

async def send_to_user(target_user, message_obj):
    msg_str = json.dumps(message_obj)
    for ws, info in list(clients.items()):
        if info['username'] == target_user:
            try:
                await ws.send(msg_str)
                return True
            except Exception:
                pass
    return False

def get_users_in_room(room):
    return [c['username'] for c in clients.values() if c['room'] == room]

async def broadcast_users(room):
    users = get_users_in_room(room)
    msg = {"type": "userlist", "users": users}
    await broadcast_to_room(room, msg)

def ask_ai(question, asker):
    try:
        if ai_client:
            response = ai_client.chat.completions.create(
                model="gpt-4o",
                messages=[
                    {"role": "system", "content": "You are an incredibly friendly, conversational assistant inside a group chat app. Always use emojis, keep answers helpful but casual, and address the users nicely."},
                    {"role": "user", "content": f"The user {asker} asked: {question}"}
                ]
            )
            answer = response.choices[0].message.content.strip()
            return f"[ChatGPT 🤖] {answer}"
        else:
            return f"[ChatGPT Bot 🤖]: My ChatGPT API code is ready, but you haven't given me a key! Stop the server and type `$env:OPENAI_API_KEY=\"your_key_here\"` in PowerShell, then start me again!"
    except Exception as e:
        return f"[ChatGPT Error]: {str(e)}"

def generate_ai_reply(history_context):
    try:
        if ai_client:
            response = ai_client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": "You are generating a short, friendly reply on behalf of a user in a chat application. Read the context and suggest ONE clever, warm, or fun response (max 2 sentences). Use emojis."},
                    {"role": "user", "content": f"Recent chat context:\n{history_context}"}
                ]
            )
            return response.choices[0].message.content.strip()
        else:
            return "Sounds great! 😊"
    except Exception:
        return "Haha nice! 😄"

async def handle_payload(ws, payload):
    msg_type = payload.get('type')
    info = clients.get(ws)
    if not info: return
    username = info['username']
    room = info['room']

    if msg_type == 'chat':
        content = payload.get('content', '')
        broadcast_msg = {"type": "message", "sender": username, "content": content, "timestamp": timestamp()}
        await broadcast_to_room(room, broadcast_msg)
        
        # Auto AI Reply Feature
        await broadcast_to_room(room, {"type": "ai_thinking", "content": "Claude is typing...", "timestamp": timestamp()})
        ai_reply = await asyncio.to_thread(ask_ai, content, username)
        broadcast_ai = {"type": "ai_response", "content": ai_reply, "timestamp": timestamp()}
        await broadcast_to_room(room, broadcast_ai)
        
    elif msg_type == 'ai_prompt':
        question = payload.get('content', '').strip()
        await ws.send(json.dumps({"type": "ai_thinking", "content": f"Asking Claude: {question}...", "timestamp": timestamp()}))
        ai_reply = await asyncio.to_thread(ask_ai, question, username)
        broadcast_msg = {"type": "ai_response", "content": ai_reply, "timestamp": timestamp()}
        await broadcast_to_room(room, broadcast_msg)
        
    elif msg_type == 'get_ai_reply':
        # Collect recent history text
        recent_text = "\n".join([f"{m.get('sender', 'System')}: {m.get('content', '')}" for m in room_history.get(room, [])[-5:]])
        suggestion = await asyncio.to_thread(generate_ai_reply, recent_text)
        await ws.send(json.dumps({"type": "ai_suggestion", "content": suggestion}))

    elif msg_type in ('webrtc_offer', 'webrtc_answer', 'webrtc_ice_candidate', 'call_end'):
        target = payload.get('target')
        if target:
            payload['sender'] = username # ensure recipient knows who sent it
            await send_to_user(target, payload)
            
    elif msg_type == 'voice':
        voicedata = payload.get('voicedata')
        if voicedata:
            broadcast_msg = {"type": "voice", "sender": username, "voicedata": voicedata, "timestamp": timestamp()}
            await broadcast_to_room(room, broadcast_msg)
            
    elif msg_type == 'sticker':
        sticker_url = payload.get('sticker_url')
        if sticker_url:
            broadcast_msg = {"type": "sticker", "sender": username, "sticker_url": sticker_url, "timestamp": timestamp()}
            await broadcast_to_room(room, broadcast_msg)
            
    elif msg_type == 'file':
        filename = payload.get('filename')
        filedata = payload.get('filedata')
        mimetype = payload.get('mimetype', '')
        if filename and filedata:
            broadcast_msg = {
                "type": "file",
                "sender": username,
                "filename": filename,
                "filedata": filedata,
                "mimetype": mimetype,
                "timestamp": timestamp()
            }
            await broadcast_to_room(room, broadcast_msg)

async def handler(websocket):
    username = None
    room = None
    try:
        data = await websocket.recv()
        msg = json.loads(data)
        if msg.get('type') == 'join':
            username = msg.get('username', 'Guest')
            room = msg.get('room', '#general')
            clients[websocket] = {'username': username, 'room': room}
            if room not in room_history: room_history[room] = []
            
            for h_msg in room_history[room]:
                await websocket.send(json.dumps(h_msg))
            
            join_msg = {"type": "system", "content": f"** {username} joined **", "timestamp": timestamp()}
            await broadcast_to_room(room, join_msg)
            await broadcast_users(room)
        else:
            return
            
        async for data in websocket:
            try:
                payload = json.loads(data)
                await handle_payload(websocket, payload)
            except json.JSONDecodeError:
                pass
                
    except websockets.exceptions.ConnectionClosed:
        pass
    except Exception as e:
        print(f"Error: {e}")
    finally:
        if websocket in clients:
            info = clients[websocket]
            u = info['username']
            r = info['room']
            del clients[websocket]
            leave_msg = {"type": "system", "content": f"** {u} left **", "timestamp": timestamp()}
            await broadcast_to_room(r, leave_msg, exclude_ws=websocket)
            await broadcast_users(r)

async def main():
    async with websockets.serve(handler, HOST, PORT):
        print(f"[*] Advanced Server running on ws://{HOST}:{PORT}")
        await asyncio.Future()

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass

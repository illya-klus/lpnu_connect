from fastapi import WebSocket
from typing import Dict, List

class ConnectionManager:
    def __init__(self):
        # Тут ми зберігаємо активні підключення. 
        self.active_connections: Dict[str, WebSocket] = {}

    async def connect(self, websocket: WebSocket, user_uid: str):
        # Коли користувач заходить в чат, сервер "приймає" дзвінок
        await websocket.accept()
        self.active_connections[user_uid] = websocket

    def disconnect(self, user_uid: str):
        # Якщо користувач закрив вкладку або пропав інтернет — видаляємо його зі списку
        if user_uid in self.active_connections:
            del self.active_connections[user_uid]

    async def send_personal_message(self, message: dict, user_uid: str):
        # Надіслати повідомлення конкретній людині (якщо вона онлайн)
        websocket = self.active_connections.get(user_uid)
        if websocket:
            await websocket.send_json(message)

    async def broadcast(self, message: dict):
        # Надіслати повідомлення всім-всім, хто зараз онлайн
        for connection in self.active_connections.values():
            await connection.send_json(message)

# Створюємо один екземпляр менеджера, який буде працювати на весь додаток
manager = ConnectionManager()
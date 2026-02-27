import { beforeEach } from 'vitest';

beforeEach(() => {
	localStorage.clear();
});

// Mock WebSocket
class MockWebSocket {
	static CONNECTING = 0;
	static OPEN = 1;
	static CLOSING = 2;
	static CLOSED = 3;

	readyState = MockWebSocket.CONNECTING;
	onopen: ((ev: Event) => void) | null = null;
	onclose: ((ev: CloseEvent) => void) | null = null;
	onmessage: ((ev: MessageEvent) => void) | null = null;
	onerror: ((ev: Event) => void) | null = null;

	constructor(public url: string) {
		setTimeout(() => {
			this.readyState = MockWebSocket.OPEN;
			this.onopen?.(new Event('open'));
		}, 0);
	}

	send(_data: string) {}

	close() {
		this.readyState = MockWebSocket.CLOSED;
		this.onclose?.(new CloseEvent('close'));
	}
}
Object.assign(MockWebSocket, {
	CONNECTING: 0,
	OPEN: 1,
	CLOSING: 2,
	CLOSED: 3
});
(globalThis as any).WebSocket = MockWebSocket;

// Mock AudioContext
class MockGainNode {
	gain = { value: 1 };
	connect() { return this; }
	disconnect() {}
}

class MockAudioBufferSourceNode {
	buffer: any = null;
	connect() { return this; }
	disconnect() {}
	start() {}
	stop() {}
}

class MockAudioContext {
	state = 'running';
	currentTime = 0;
	destination = {};

	async resume() { this.state = 'running'; }
	async decodeAudioData(_buf: ArrayBuffer) {
		return { duration: 10, length: 44100 * 10, sampleRate: 44100 };
	}
	createGain() { return new MockGainNode(); }
	createBufferSource() { return new MockAudioBufferSourceNode(); }
}
(globalThis as any).AudioContext = MockAudioContext;

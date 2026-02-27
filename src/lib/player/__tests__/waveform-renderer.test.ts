import { describe, it, expect, vi, beforeEach } from 'vitest';
import { drawWaveform } from '../waveform-renderer';

function createMockCanvas() {
	const ctx = {
		clearRect: vi.fn(),
		beginPath: vi.fn(),
		moveTo: vi.fn(),
		lineTo: vi.fn(),
		stroke: vi.fn(),
		scale: vi.fn(),
		strokeStyle: '',
		lineWidth: 0
	};
	const canvas = {
		width: 800,
		height: 200,
		getContext: vi.fn().mockReturnValue(ctx)
	} as unknown as HTMLCanvasElement;
	return { canvas, ctx };
}

describe('drawWaveform', () => {
	beforeEach(() => {
		(globalThis as any).window = { devicePixelRatio: 1 };
	});

	it('no-ops on empty data', () => {
		const { canvas, ctx } = createMockCanvas();
		drawWaveform(canvas, []);
		expect(ctx.beginPath).not.toHaveBeenCalled();
	});

	it('no-ops when getContext returns null', () => {
		const canvas = {
			width: 800,
			height: 200,
			getContext: vi.fn().mockReturnValue(null)
		} as unknown as HTMLCanvasElement;
		// Should not throw
		drawWaveform(canvas, [0, 0.5, -0.5]);
	});

	it('draws path for data', () => {
		const { canvas, ctx } = createMockCanvas();
		drawWaveform(canvas, [0, 0.5, -0.5, 0.3]);

		expect(ctx.beginPath).toHaveBeenCalled();
		expect(ctx.moveTo).toHaveBeenCalledTimes(1);
		expect(ctx.lineTo).toHaveBeenCalledTimes(3);
		expect(ctx.stroke).toHaveBeenCalled();
	});

	it('applies custom color', () => {
		const { canvas, ctx } = createMockCanvas();
		drawWaveform(canvas, [0, 1], '#ff0000');
		expect(ctx.strokeStyle).toBe('#ff0000');
	});

	it('scales for DPR', () => {
		(globalThis as any).window = { devicePixelRatio: 2 };
		const { canvas, ctx } = createMockCanvas();
		drawWaveform(canvas, [0, 1]);
		expect(ctx.scale).toHaveBeenCalledWith(2, 2);
	});
});

/** Shared type definitions for Fluctara API communication. */

export interface HealthResponse {
	status: string;
	version: string;
}

export interface SessionConfig {
	duration_seconds: number;
	target_frequency: number;
	protocol: string;
}

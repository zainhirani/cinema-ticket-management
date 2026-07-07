import type {
  ApiErrorBody,
  AvailabilityDto,
  ReservationDto,
  SeatDto,
  SimulationConfigInput,
  SimulationReport,
} from '@/contracts';
import { API_URL } from './config';

/** Error carrying the structured API error body (e.g. conflicting seat labels). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiErrorBody,
  ) {
    super(body?.message ?? `Request failed (${status})`);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    throw new ApiError(res.status, data as ApiErrorBody);
  }
  return data as T;
}

export function getSeats(): Promise<{ showId: string; seats: SeatDto[] }> {
  return request('/api/seats');
}

export function getAvailability(): Promise<AvailabilityDto> {
  return request('/api/seats/availability');
}

export function reserveSeats(userId: string, seatIds: string[]): Promise<ReservationDto> {
  return request('/api/reservations', {
    method: 'POST',
    body: JSON.stringify({ userId, seatIds }),
  });
}

export function cancelReservation(reservationId: string): Promise<{ reservationId: string }> {
  return request(`/api/reservations/${reservationId}`, { method: 'DELETE' });
}

export function runSimulation(config: SimulationConfigInput): Promise<SimulationReport> {
  return request('/api/simulation/run', {
    method: 'POST',
    body: JSON.stringify(config),
  });
}

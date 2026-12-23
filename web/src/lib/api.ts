import { z } from 'zod';
import { clearDemoPass, getDemoPass, saveDemoPass } from '@/lib/demoPass';
import { env } from '@/lib/env';
import { auth } from '@/lib/firebase';

const meSchema = z.object({
  isAnonymous: z.boolean(),
  uid: z.string(),
});

export type Me = z.infer<typeof meSchema>;

export const vehicleTypeSchema = z.enum(['car', 'motorcycle']);

export type VehicleType = z.infer<typeof vehicleTypeSchema>;

const vehicleSchema = z.object({
  id: z.number(),
  name: z.string(),
  type: vehicleTypeSchema,
  year: z.number().nullable(),
  make: z.string().nullable(),
  model: z.string().nullable(),
  fuelGrade: z.string().nullable(),
  archived: z.boolean(),
});

export type Vehicle = z.infer<typeof vehicleSchema>;

const stationSchema = z.object({
  id: z.number(),
  gasBuddyStationId: z.string().nullable(),
  name: z.string(),
  brand: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  nickname: z.string().nullable(),
  isDesignated: z.boolean(),
});

export type Station = z.infer<typeof stationSchema>;

const fillupSchema = z.object({
  id: z.number(),
  vehicleId: z.number(),
  stationId: z.number().nullable(),
  date: z.iso.date(),
  odometer: z.number(),
  gallons: z.number(),
  pricePerGallon: z.number(),
  totalCost: z.number(),
  currency: z.string(),
  fuelType: z.string().nullable(),
  isFull: z.boolean(),
  missedPrevious: z.boolean(),
  gasBuddyMpg: z.number().nullable(),
  notes: z.string().nullable(),
  mpg: z.number().nullable(),
  milesDriven: z.number().nullable(),
  costPerMile: z.number().nullable(),
  mpgMismatch: z.boolean(),
});

export type Fillup = z.infer<typeof fillupSchema>;

export interface ImportRow {
  file: string | null;
  rowNumber: number;
  date: string;
  vehicle: string;
  location: string;
  stationLink: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  totalCost: number;
  currency: string;
  fuelType: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  odometer: number;
  fuelEconomy: string | null;
  fuelEconomyUnit: string | null;
  isFull: boolean;
  notes: string | null;
}

export interface VehicleMapping {
  name: string;
  vehicleId: number | null;
  type: VehicleType | null;
}

export interface ImportRequest {
  /** Made by the client so it can match the import's progress events; the server makes one if it is missing. */
  importId?: string;
  rows: ImportRow[];
  vehicles: VehicleMapping[];
}

const rowIssueSchema = z.object({
  file: z.string().nullable(),
  rowNumber: z.number(),
  vehicle: z.string(),
  reasons: z.array(z.string()),
});

export type RowIssue = z.infer<typeof rowIssueSchema>;

const importResultSchema = z.object({
  inserted: z.number(),
  duplicates: z.array(rowIssueSchema),
  rejected: z.array(rowIssueSchema),
  vehiclesCreated: z.array(z.string()),
  stationsCreated: z.number(),
});

export type ImportResult = z.infer<typeof importResultSchema>;

const demoSessionSchema = z.object({
  expiresAt: z.iso.datetime({ offset: true }),
  pass: z.string(),
});

/** Matches ImportService.MaxRows in the API. */
export const maxImportRows = 10_000;

const problemSchema = z.object({
  title: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
});

/** A fill-up as entered by hand; matches CreateFillupRequest and UpdateFillupRequest in the API. */
export interface FillupInput {
  stationId: number | null;
  date: string;
  odometer: number;
  gallons: number;
  pricePerGallon: number;
  totalCost: number;
  fuelType: string | null;
  isFull: boolean;
  missedPrevious: boolean;
  notes: string | null;
}

/** A null field is left as it is; an empty nickname clears it. */
export interface StationChanges {
  nickname: string | null;
  isDesignated: boolean | null;
}

export class ApiError extends Error {
  /** Rule failures by camelCase field name, from a 400 ValidationProblem. */
  readonly fieldErrors: Record<string, string[]>;
  readonly status: number;

  constructor(message: string, status: number, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = 'ApiError';
    this.fieldErrors = fieldErrors;
    this.status = status;
  }
}

export async function fetchMe(): Promise<Me> {
  return meSchema.parse(await getJson('/me'));
}

export async function fetchVehicles(): Promise<Vehicle[]> {
  return z.array(vehicleSchema).parse(await getJson('/vehicles'));
}

export async function fetchStations(): Promise<Station[]> {
  return z.array(stationSchema).parse(await getJson('/stations'));
}

export async function fetchFillups(): Promise<Fillup[]> {
  return z.array(fillupSchema).parse(await getJson('/fillups'));
}

export async function postImport(request: ImportRequest): Promise<ImportResult> {
  return importResultSchema.parse(await postJson('/imports', request));
}

export async function createFillup(vehicleId: number, input: FillupInput): Promise<Fillup> {
  return fillupSchema.parse(await postJson('/fillups', { vehicleId, ...input }));
}

export async function updateFillup(id: number, input: FillupInput): Promise<Fillup> {
  return fillupSchema.parse(await putJson(`/fillups/${id}`, input));
}

export async function deleteFillup(id: number): Promise<void> {
  await deleteJson(`/fillups/${id}`);
}

export async function updateStation(id: number, changes: StationChanges): Promise<Station> {
  return stationSchema.parse(await patchJson(`/stations/${id}`, changes));
}

/** Moves a station's fill-ups to another and hides it; returns the station it was merged into. */
export async function mergeStation(id: number, intoStationId: number): Promise<Station> {
  return stationSchema.parse(await postJson(`/stations/${id}/merge`, { intoStationId }));
}

/** Trades a Turnstile token for the pass that lets the current anonymous user read the demo garage. */
export async function startDemoSession(turnstileToken: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in anonymously before starting a demo session');
  }

  saveDemoPass({ ...demoSessionSchema.parse(await postJson('/demo-session', { turnstileToken })), uid });
}

function currentDemoPass(): string | null {
  const user = auth.currentUser;
  return user?.isAnonymous ? getDemoPass(user.uid) : null;
}

/**
 * Posts with the demo pass, since the agent lets demo visitors ask, and returns the response unread so the
 * caller can stream it. `messages` gives the message for a status whose response carries no problem title.
 */
export async function postForStream(
  path: string,
  body: unknown,
  signal: AbortSignal,
  messages: Partial<Record<number, string>> = {},
): Promise<Response> {
  const demoPass = currentDemoPass();
  const response = await fetch(new URL(path, env.VITE_API_BASE_URL), {
    body: JSON.stringify(body),
    headers: {
      ...(await authHeaders()),
      ...(demoPass && { 'X-Demo-Pass': demoPass }),
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
    },
    method: 'POST',
    signal,
  });
  if (!response.ok) {
    if (response.status === 403 && demoPass) {
      clearDemoPass(demoPass);
    }

    const problem = await readProblem(response, `POST ${path}`, messages[response.status]);
    throw new ApiError(problem.message, response.status, problem.fieldErrors);
  }

  return response;
}

export function wakeApi(): void {
  void fetch(new URL('/health', env.VITE_API_BASE_URL)).catch(() => {});
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function getJson(path: string): Promise<unknown> {
  const demoPass = currentDemoPass();
  const response = await fetch(new URL(path, env.VITE_API_BASE_URL), {
    headers: { ...(await authHeaders()), ...(demoPass && { 'X-Demo-Pass': demoPass }) },
  });
  if (!response.ok) {
    if (response.status === 403 && demoPass) {
      clearDemoPass(demoPass);
    }

    throw new Error(`GET ${path} failed with status ${response.status}`);
  }

  return response.json();
}

async function postJson(path: string, body: unknown): Promise<unknown> {
  return sendJson('POST', path, body);
}

async function putJson(path: string, body: unknown): Promise<unknown> {
  return sendJson('PUT', path, body);
}

async function patchJson(path: string, body: unknown): Promise<unknown> {
  return sendJson('PATCH', path, body);
}

async function deleteJson(path: string): Promise<unknown> {
  return sendJson('DELETE', path);
}

/** Writes are never sent with the demo pass, so the API refuses them for demo users. */
async function sendJson(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(new URL(path, env.VITE_API_BASE_URL), {
    method,
    headers: { ...(await authHeaders()), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const problem = await readProblem(response, `${method} ${path}`);
    throw new ApiError(problem.message, response.status, problem.fieldErrors);
  }

  return response.status === 204 ? null : response.json();
}

interface Problem {
  fieldErrors: Record<string, string[]>;
  message: string;
}

async function readProblem(response: Response, request: string, fallbackMessage?: string): Promise<Problem> {
  const fallback = { fieldErrors: {}, message: fallbackMessage ?? `${request} failed with status ${response.status}` };
  try {
    const problem = problemSchema.safeParse(await response.json());
    if (!problem.success) {
      return fallback;
    }

    const fieldErrors = problem.data.errors ?? {};
    const details = Object.values(fieldErrors).flat();
    return {
      fieldErrors,
      message: details.length > 0 ? details.join(' ') : (problem.data.title ?? fallback.message),
    };
  } catch {
    return fallback;
  }
}

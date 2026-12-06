// Prijava agenta prek Supabase Auth in klici obstoječega API AutoCheck.
const required = ['AUTOCHECK_API_URL', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'AGENT_EMAIL', 'AGENT_PASSWORD'];
const env = process.env as Record<string, string>;

// Ob zagonu preveri, ali so nastavljene vse poverilnice.
export function checkEnv() {
  const missing = required.filter(name => !env[name]);
  if (missing.length) throw new Error(`Manjkajo okoljske spremenljivke: ${missing.join(', ')}`);
}

let token = '';
let expiresAt = 0;

// Prijava z e-pošto in geslom; žeton hranimo v pomnilniku do poteka.
async function accessToken(): Promise<string> {
  if (token && Date.now() < expiresAt) return token;
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.AGENT_EMAIL, password: env.AGENT_PASSWORD }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error('Prijava agenta v Supabase ni uspela. Preverite AGENT_EMAIL in AGENT_PASSWORD.');
  token = data.access_token;
  // Žeton osvežimo minuto pred potekom.
  expiresAt = Date.now() + (data.expires_in - 60) * 1000;
  return token;
}

export class ApiError extends Error {}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`${env.AUTOCHECK_API_URL}/api${path}`, {
    method: options.method ?? 'GET',
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(`${response.status}: ${data.error ?? 'Napaka strežnika AutoCheck.'}`);
  return data as T;
}
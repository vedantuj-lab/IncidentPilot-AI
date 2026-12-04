// In-memory Bearer token store (never stored in localStorage or sessionStorage)
let activeBearerToken: string | null = null;

export function setAuthToken(token: string | null) {
  activeBearerToken = token;
}

export function getAuthToken(): string | null {
  return activeBearerToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  assignedRole?: string;

  constructor(message: string, status: number, code?: string, assignedRole?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.assignedRole = assignedRole;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  let body = options.body;
  if (body && typeof body === 'object' && !(body instanceof FormData) && !(body instanceof Blob)) {
    body = JSON.stringify(body);
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
  } else if (!headers.has('Content-Type') && body && typeof body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (activeBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${activeBearerToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
    body,
  });

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    let errorMessage = `Request failed with status ${response.status}`;
    let errorCode: string | undefined;
    let assignedRole: string | undefined;
    if (contentType.includes('application/json')) {
      try {
        const body = (await response.json()) as {
          error?: string;
          code?: string;
          assignedRole?: string;
        };
        if (body.error) errorMessage = body.error;
        errorCode = body.code;
        assignedRole = body.assignedRole;
      } catch {
        // Fallback to HTTP status message
      }
    }
    throw new ApiError(errorMessage, response.status, errorCode, assignedRole);
  }

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return (await response.text()) as unknown as T;
}

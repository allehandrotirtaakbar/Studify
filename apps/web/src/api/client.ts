const rawBaseUrl = import.meta.env.VITE_API_URL?.trim() || ''
const baseUrl = rawBaseUrl.replace(/\/+$/, '')

export interface ApiUser {
  id: string
  email: string
  name: string
  remindDays: number
  createdAt: string
}

export async function parseApiError(res: Response, fallbackMessage: string): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string; details?: Array<{ message?: string }> }
    }
    if (data?.error?.details && data.error.details.length > 0) {
      const detailMessages = data.error.details
        .map((d) => d.message)
        .filter((m): m is string => Boolean(m))
      if (detailMessages.length > 0) {
        return detailMessages.join(', ')
      }
    }
    if (data?.error?.message) {
      return data.error.message
    }
  } catch {
    // Abaikan jika body bukan JSON valid
  }
  return fallbackMessage
}

export function buildUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${baseUrl}${normalizedPath}`
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
    token?: string | null
    body?: unknown
  } = {}
): Promise<{ ok: boolean; status: number; data?: T; errorMessage?: string }> {
  const headers: Record<string, string> = {}

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`
  }

  const res = await fetch(buildUrl(path), {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      errorMessage: await parseApiError(res, 'Terjadi kesalahan pada server'),
    }
  }

  const data = (await res.json()) as T
  return {
    ok: true,
    status: res.status,
    data,
  }
}
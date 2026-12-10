import type { Context } from 'hono'

export interface FieldErrorDetail {
  field: string
  message: string
}

interface ZodIssueLike {
  path?: ReadonlyArray<PropertyKey>
  message: string
}

interface ZodErrorLike {
  issues: ReadonlyArray<ZodIssueLike>
}

export function formatZodErrors(error: ZodErrorLike): FieldErrorDetail[] {
  return error.issues.map((issue) => ({
    field:
      issue.path && issue.path.length > 0
        ? issue.path.map((part) => String(part)).join('.')
        : 'body',
    message: issue.message,
  }))
}

export function jsonError(
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 429 | 500,
  code: string,
  message: string,
  details?: FieldErrorDetail[]
) {
  return c.json(
    {
      error: {
        code,
        message,
        ...(details && details.length > 0 ? { details } : {}),
      },
    },
    status
  )
}
export function affordableTokenLimitFromError(message: string, requested: number): number | null {
  const match = message.match(
    /requested\s+up\s+to\s+([\d,]+)\s+tokens?[,;]?\s+but\s+can\s+only\s+afford\s+([\d,]+)/i,
  )
  if (!match) return null

  const reportedRequested = Number(match[1].replace(/,/g, ''))
  const affordable = Number(match[2].replace(/,/g, ''))
  if (!Number.isFinite(reportedRequested) || !Number.isFinite(affordable) || affordable < 1) {
    return null
  }

  // requested 为 0 表示「不限」（没发 max_tokens），按服务商说的可用额度来
  const current = requested > 0 ? Math.floor(requested) : Number.POSITIVE_INFINITY
  const next = Math.min(current - 1, Math.floor(affordable))
  return next >= 1 ? next : null
}

/** 服务商返回的 HTTP 错误：消息不变，额外带上状态码（缓存标记/参数兼容重试要看） */
export class ProviderHttpError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ProviderHttpError'
    this.status = status
  }
}

export function errorStatus(error: unknown): number | undefined {
  return error instanceof ProviderHttpError ? error.status : undefined
}

export async function fetchWithinAffordableTokenBudget(
  requested: number,
  request: (maxTokens: number) => Promise<Response>,
  readError: (response: Response) => Promise<string>,
): Promise<Response> {
  let response = await request(requested)
  if (response.ok) return response

  const message = await readError(response)
  const affordable = affordableTokenLimitFromError(message, requested)
  if (affordable === null) throw new ProviderHttpError(message, response.status)

  response = await request(affordable)
  if (!response.ok) throw new ProviderHttpError(await readError(response), response.status)
  return response
}

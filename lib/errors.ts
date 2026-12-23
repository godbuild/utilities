export class UserError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'UserError'
    this.status = status
  }
}

export function isUserError(error: unknown): error is UserError {
  return error instanceof UserError
}

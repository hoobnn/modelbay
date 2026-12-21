import type { CliIO } from '../src/commands'

export function fakeIO() {
  const out: string[] = []
  const err: string[] = []
  const io: CliIO = {
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  }
  return { io, out, err }
}

export default function ExceptionToString(e: unknown | Error) {
  return e instanceof Error ? e.message : `Unknown error occured ${e}`;
}
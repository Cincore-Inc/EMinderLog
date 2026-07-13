export type R<T> = {
  code: number;
  msg: string | null;
  data: T;
};

export function ok<T>(data: T, msg: string | null = null): R<T> {
  return { code: 200, msg, data };
}

export function fail(msg = "操作失败", code = 500): R<null> {
  return { code, msg, data: null };
}

export function list<T>(rows: T[], total: number): R<{ rows: T[]; total: number }> {
  return ok({ rows, total });
}

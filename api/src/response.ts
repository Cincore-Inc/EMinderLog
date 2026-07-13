export type ApiResponse<T> = {
  code: number;
  msg: string;
  data: T;
};

export function ok<T>(data: T, msg = "获取成功"): ApiResponse<T> {
  return { code: 200, msg, data };
}

export function fail(msg: string, code = 500): ApiResponse<null> {
  return { code, msg, data: null };
}

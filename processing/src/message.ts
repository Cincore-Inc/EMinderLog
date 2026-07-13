import type { QueryCriteria } from "./types.js";

export type ProcessingMessage = {
  payload: string;
  criteria: QueryCriteria;
};

export function parseKafkaLine(line: string): ProcessingMessage | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const commaIndexes: number[] = [];
  for (let i = 0; i < line.length && commaIndexes.length < 6; i += 1) {
    if (line[i] === ",") commaIndexes.push(i);
  }

  if (commaIndexes.length < 6) {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      return {
        payload: trimmed,
        criteria: {
          project: "default",
          gzip: "0",
          crc: "",
          clientIp: "",
          kafkaDataTime: String(Date.now())
        }
      };
    }
    return null;
  }

  const fields = [
    line.slice(0, commaIndexes[0]),
    line.slice(commaIndexes[0] + 1, commaIndexes[1]),
    line.slice(commaIndexes[1] + 1, commaIndexes[2]),
    line.slice(commaIndexes[2] + 1, commaIndexes[3]),
    line.slice(commaIndexes[3] + 1, commaIndexes[4]),
    line.slice(commaIndexes[4] + 1, commaIndexes[5])
  ];
  const payload = line.slice(commaIndexes[5] + 1);
  if (!payload.trim()) return null;

  return {
    payload,
    criteria: {
      project: fields[1] || "default",
      token: fields[2],
      crc: fields[3],
      gzip: fields[4] || "0",
      clientIp: fields[5],
      kafkaDataTime: fields[0]
    }
  };
}

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

export type ClientProfile = {
  clientId: string;
  contact?: string;
  phone?: string;
  email?: string;
  orgnizationName?: string;
  projectName?: string;
  projectType?: string;
  remark?: string;
  receiveNotification?: boolean;
};

export async function loadProfile(filePath: string): Promise<ClientProfile> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as Partial<ClientProfile>;
    if (parsed.clientId) return parsed as ClientProfile;
  } catch {
    // Create the profile below when the file is missing or invalid.
  }

  const profile: ClientProfile = { clientId: randomUUID() };
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(profile, null, 2));
  return profile;
}

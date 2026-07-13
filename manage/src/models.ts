export type ProjectRow = {
  id: string;
  project_name: string;
  project_display_name: string | null;
  excluded_ip: string | null;
  excluded_ua: string | null;
  excluded_url_params: string | null;
  searchword_key: string | null;
  searchword_category_key: string | null;
  root_urls: string | null;
  status: string | null;
  token: string | null;
  create_time?: Date | string | null;
  update_time?: Date | string | null;
};

export type UserRow = {
  user_id: string;
  user_name: string;
  display_name: string;
  password: string;
  createuser?: string | null;
  createtime?: Date | string | null;
  modifyuser?: string | null;
  modifytime?: Date | string | null;
  lastlogintime?: Date | string | null;
};

export type ApiKeyRow = {
  id: string;
  user_id: string;
  username: string;
  api_key: string;
  display_name: string;
  status: string;
  expires_at?: Date | string | null;
  created_at?: Date | string | null;
  updated_at?: Date | string | null;
};

export function projectDto(row: ProjectRow): Record<string, unknown> {
  return {
    id: row.id,
    projectName: row.project_name,
    projectDisplayName: row.project_display_name,
    excludedIp: row.excluded_ip,
    excludedUa: row.excluded_ua,
    excludedUrlParams: row.excluded_url_params,
    searchwordKey: row.searchword_key,
    searchwordCategoryKey: row.searchword_category_key,
    rootUrls: row.root_urls,
    status: row.status,
    token: row.token
  };
}

export function userDto(row: UserRow): Record<string, unknown> {
  return {
    userId: row.user_id,
    userName: row.user_name,
    displayName: row.display_name,
    createuser: row.createuser,
    createtime: row.createtime,
    modifyuser: row.modifyuser,
    modifytime: row.modifytime,
    lastlogintime: row.lastlogintime
  };
}

export function apiKeyDto(row: ApiKeyRow): Record<string, unknown> {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    apiKey: row.api_key,
    displayName: row.display_name,
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

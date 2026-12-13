export interface ApiConfig {
  authUrl: string;
  documentUrl: string;
  addressbookUrl: string;
  postalcodesUrl: string;
}

export interface AppConfig {
  api: ApiConfig;
}
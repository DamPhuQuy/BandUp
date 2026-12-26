export interface CurrentUser {
  id: string;
  email: string;
  display_name: string;
}

export interface Choice {
  key: string;
  text: string;
}

export interface SourceRef {
  page?: string;
  line?: string;
  excerpt?: string;
}

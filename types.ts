
export type PublishingMode = 'supabase_shared' | 'email_delivery';

export interface Project {
  id: string;
  name: string;
  websiteUrl: string;
  niche: string;
  tone: string;
  location: string;
  categories?: string[]; 
  reviewNotes?: string;
  createdAt: string;
  publishingMode: PublishingMode;
  apiBaseUrl?: string;
  apiKey?: string;
}

export type Tab = 'Projects' | 'ReviewCenter' | 'MonthlyMonitoring' | 'Analytics' | 'Settings' | 'Demo';

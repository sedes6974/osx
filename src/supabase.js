import { createClient } from '@supabase/supabase-js';
import { LEGAL_PLACEHOLDERS_REMAIN } from './legal-docs.js';
import { canUseAccountFeatures, isValidSupabaseProjectUrl } from './domain.js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function hasValidSupabaseConfig(projectUrl, publishableKey) {
  return isValidSupabaseProjectUrl(projectUrl)
    && Boolean(publishableKey)
    && !publishableKey.includes('YOUR_SUPABASE');
}

export const isConfigured = hasValidSupabaseConfig(url, key);
export const isLaunchPreviewEnabled = import.meta.env.VITE_LEGAL_REVIEW_COMPLETE === 'true';
export const isLegalReviewComplete = canUseAccountFeatures(isLaunchPreviewEnabled, !LEGAL_PLACEHOLDERS_REMAIN);
export const supabase = isConfigured
  ? createClient(url, key, {
      auth: {
        autoRefreshToken: isLegalReviewComplete,
        persistSession: isLegalReviewComplete,
        detectSessionInUrl: isLegalReviewComplete,
        flowType: 'pkce',
      },
    })
  : null;

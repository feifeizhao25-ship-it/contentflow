import { notFound } from 'next/navigation';
import { ApiKeySettings } from '@/components/developer/ApiKeySettings';
import { WebhookSettings } from '@/components/developer/WebhookSettings';
import { developerSurfaceEnabled } from '@/lib/developer-surface';

export default function DeveloperSettingsPage() {
  if (!developerSurfaceEnabled()) notFound();
  return (
    <>
      <ApiKeySettings />
      <WebhookSettings />
    </>
  );
}
